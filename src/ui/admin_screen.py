import csv
import io
from datetime import date, timedelta, time as dt_time

import streamlit as st
import folium
from folium.plugins import Draw
from streamlit_folium import st_folium
from streamlit_js_eval import get_geolocation

from src.database.db import (
    get_all_workers,
    get_worker_attendance,
    calculate_worker_salary,
    format_ist,
    get_open_attendance_sessions,
    force_checkout_worker,
    update_worker_hourly_rate,
    get_attendance_areas,
    create_attendance_area,
    delete_attendance_area,
    get_app_settings,
    update_app_settings,
    get_overview_stats
)
from src.ui.theme import render_stat_tiles

_FALLBACK_MAP_CENTER = [20.5937, 78.9629]  # roughly the center of India


def _area_latlngs(area):
    """Return an area's boundary as a list of [lat, lon] points (polygon or box)."""
    polygon = area.get("polygon")
    if polygon:
        return [[p[0], p[1]] for p in polygon if p and len(p) >= 2]
    if area.get("min_lat") is not None:
        return [
            [area["min_lat"], area["min_lon"]],
            [area["min_lat"], area["max_lon"]],
            [area["max_lat"], area["max_lon"]],
            [area["max_lat"], area["min_lon"]],
        ]
    return []


def _area_centroid(area):
    pts = _area_latlngs(area)
    if not pts:
        return None
    return [sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)]


# =========================
# 🏠 OVERVIEW PAGE
# =========================
def _overview_page():
    st.title("🏠 Overview")

    stats = get_overview_stats()

    render_stat_tiles([
        {"label": "Total Teachers", "value": stats["total"], "icon": "👩‍🏫", "status": "neutral"},
        {"label": "Present Today", "value": stats["present"], "icon": "✅", "status": "good"},
        {"label": "Absent Today", "value": stats["absent"], "icon": "❌", "status": "critical"},
        {"label": "Late Today", "value": stats["late"], "icon": "⏰", "status": "warning"},
        {"label": "Checked In Now", "value": stats["currently_checked_in"], "icon": "🟢", "status": "good"},
    ])

    st.divider()
    _render_open_sessions()


def _render_open_sessions():
    st.subheader("🕒 Open Attendance Sessions")

    open_sessions = get_open_attendance_sessions()

    if not open_sessions:
        st.caption("No open sessions.")
        return

    for log in open_sessions:
        stale = log["hours_open"] > 16
        label = "⚠️ STALE" if stale else "open"
        area = f" @ {log['area_name']}" if log.get("area_name") else ""

        col1, col2, col3 = st.columns([3, 2, 1])
        col1.write(f"**{log['worker_name']}**{area} — in since {format_ist(log['check_in'])} ({label})")
        col2.write(f"{log['hours_open']} hrs open")

        if col3.button("Force Check-Out", key=f"force_{log['id']}", use_container_width=True):
            result = force_checkout_worker(log["id"])
            if result["status"]:
                st.success(result["msg"])
            else:
                st.error(result["msg"])
            st.rerun()


# =========================
# 📅 SHARED DATE RANGE PICKER
# =========================
def _render_date_range_picker(key_prefix):
    st.subheader("📅 Report Range")

    default_start = date.today() - timedelta(days=30)

    picked = st.date_input(
        "Show attendance/salary for",
        value=(default_start, date.today()),
        format="DD-MM-YYYY",
        key=f"{key_prefix}_date_range"
    )

    # st.date_input returns a single date until both range endpoints are picked
    if isinstance(picked, tuple) and len(picked) == 2:
        start_date, end_date = picked
    else:
        st.caption("Pick an end date to apply a custom range — showing last 30 days for now.")
        start_date, end_date = default_start, date.today()

    st.divider()
    return start_date, end_date


# =========================
# 👩‍🏫 WORKERS PAGE
# =========================
def _workers_page():
    st.title("👩‍🏫 Workers")

    start_date, end_date = _render_date_range_picker(key_prefix="workers")

    workers = get_all_workers()

    if not workers:
        st.warning("No workers found")
        return

    for w in workers:
        worker_id = w["worker_id"]
        logs = get_worker_attendance(worker_id, start_date, end_date)
        stats = calculate_worker_salary(w, logs)

        with st.container():
            st.subheader(f"👷 {w['name']}")

            render_stat_tiles([
                {"label": "Total Hours", "value": stats["total_hours"], "icon": "⏱", "status": "neutral"},
                {"label": "Overtime", "value": stats["overtime_hours"], "icon": "🔥", "status": "warning"},
                {"label": "Salary", "value": f"₹{stats['salary']}", "icon": "💰", "status": "good"},
            ])

            with st.expander("✏️ Edit Hourly Rate"):
                rate_col1, rate_col2 = st.columns([3, 1])
                new_rate = rate_col1.number_input(
                    "Hourly Rate (₹)",
                    min_value=0.0,
                    value=float(w.get("hourly_rate") or 0),
                    key=f"rate_{worker_id}"
                )
                if rate_col2.button("Save", key=f"save_rate_{worker_id}", use_container_width=True):
                    update_worker_hourly_rate(worker_id, new_rate)
                    st.success(f"Updated {w['name']}'s hourly rate to ₹{new_rate}")
                    st.rerun()

            st.divider()


# =========================
# 📋 ATTENDANCE RECORDS PAGE
# =========================
def _build_summary_csv(rows):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Worker Name", "Total Hours", "Overtime Hours", "Salary"])
    for row in rows:
        writer.writerow([row["name"], row["total_hours"], row["overtime_hours"], row["salary"]])
    return buf.getvalue()


def _build_detailed_csv(rows):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Worker Name", "Check In", "Check Out", "Hours Worked", "Area"])
    for row in rows:
        writer.writerow([row["name"], row["check_in"], row["check_out"], row["hours"], row.get("area", "")])
    return buf.getvalue()


def _records_page():
    st.title("📋 Attendance Records")

    start_date, end_date = _render_date_range_picker(key_prefix="records")

    workers = get_all_workers()

    if not workers:
        st.warning("No workers found")
        return

    summary_rows = []
    detailed_rows = []

    for w in workers:
        worker_id = w["worker_id"]
        logs = get_worker_attendance(worker_id, start_date, end_date)
        stats = calculate_worker_salary(w, logs)

        summary_rows.append({
            "name": w["name"],
            "total_hours": stats["total_hours"],
            "overtime_hours": stats["overtime_hours"],
            "salary": stats["salary"]
        })

        with st.expander(f"📜 {w['name']} — Attendance Logs"):

            if logs:
                for log in logs:
                    check_in = format_ist(log.get("check_in")) or None
                    check_out = format_ist(log.get("check_out")) or "Still Working"
                    hours = round(log.get("hours_worked") or 0, 2)
                    area = log.get("area_name") or ""

                    detailed_rows.append({
                        "name": w["name"],
                        "check_in": check_in,
                        "check_out": check_out,
                        "hours": hours,
                        "area": area
                    })

                    area_txt = f" | 📍 {area}" if area else ""
                    st.write(f"🟢 IN: {check_in} | 🔴 OUT: {check_out} | ⏱ Hours: {hours}{area_txt}")

            else:
                st.write("No records")

    st.divider()
    st.subheader("📤 Export Reports")
    col1, col2 = st.columns(2)

    col1.download_button(
        "⬇️ Download Summary Report (CSV)",
        data=_build_summary_csv(summary_rows),
        file_name=f"attendance_summary_{start_date}_{end_date}.csv",
        mime="text/csv",
        use_container_width=True
    )

    col2.download_button(
        "⬇️ Download Detailed Logs (CSV)",
        data=_build_detailed_csv(detailed_rows),
        file_name=f"attendance_detailed_{start_date}_{end_date}.csv",
        mime="text/csv",
        use_container_width=True
    )


# =========================
# ⚙️ SETTINGS PAGE
# =========================
def _render_attendance_areas_map():
    st.subheader("🏫 Attendance Areas")

    areas = get_attendance_areas()

    if not areas:
        st.warning(
            "⚠️ No attendance areas configured yet — check-in currently has NO location "
            "restriction. Draw a box over a school building below to add one."
        )
    else:
        st.caption(f"{len(areas)} area(s) configured: " + ", ".join(a["name"] for a in areas))

    st.caption(
        "Use the rectangle tool (top-right of the map) to draw a box over a school "
        "building, name it, and save. Add as many buildings/campuses as you need — "
        "check-in/out is allowed inside any of them."
    )

    if areas:
        centroids = [c for c in (_area_centroid(a) for a in areas) if c]
        center = [
            sum(c[0] for c in centroids) / len(centroids),
            sum(c[1] for c in centroids) / len(centroids),
        ] if centroids else _FALLBACK_MAP_CENTER
        zoom = 17
    else:
        if "admin_map_center" not in st.session_state:
            st.session_state.admin_map_center = None
        if "admin_map_center_pending" not in st.session_state:
            st.session_state.admin_map_center_pending = False
        if "admin_map_geo_key" not in st.session_state:
            st.session_state.admin_map_geo_key = 0
        if "admin_geo_denied" not in st.session_state:
            st.session_state.admin_geo_denied = False

        if st.session_state.admin_geo_denied:
            st.caption(
                "📍 Location access wasn't granted — no problem, just pan and zoom the "
                "map below to find your school manually."
            )
        else:
            if st.button("📍 Center Map on My Location", use_container_width=True):
                st.session_state.admin_map_geo_key += 1
                st.session_state.admin_map_center_pending = True
                st.rerun()

            if st.session_state.admin_map_center_pending:
                loc = get_geolocation(component_key=f"admin_map_geo_v{st.session_state.admin_map_geo_key}")

                if loc is None:
                    st.info("Getting your location... allow access in your browser.")
                elif loc.get("coords"):
                    st.session_state.admin_map_center = [loc["coords"]["latitude"], loc["coords"]["longitude"]]
                    st.session_state.admin_map_center_pending = False
                    st.rerun()
                else:
                    st.session_state.admin_map_center_pending = False
                    st.session_state.admin_geo_denied = True
                    st.info(
                        "Couldn't get your location — that's fine, you can pan and zoom "
                        "the map below manually instead."
                    )
                    st.rerun()

        center = st.session_state.admin_map_center or _FALLBACK_MAP_CENTER
        zoom = 18 if st.session_state.admin_map_center else 5

    m = folium.Map(location=center, zoom_start=zoom)

    Draw(
        draw_options={
            "polyline": False,
            "polygon": True,
            "circle": False,
            "marker": False,
            "circlemarker": False,
            "rectangle": True
        },
        edit_options={"edit": True}
    ).add_to(m)

    for area in areas:
        pts = _area_latlngs(area)
        if len(pts) >= 3:
            folium.Polygon(
                locations=pts,
                color="blue",
                fill=True,
                fill_opacity=0.1,
                tooltip=area["name"]
            ).add_to(m)

    map_data = st_folium(
        m,
        use_container_width=True,
        height=450,
        key="attendance_areas_map",
        returned_objects=["last_active_drawing"]
    )

    drawing = (map_data or {}).get("last_active_drawing")
    coords = (drawing or {}).get("geometry", {}).get("coordinates")

    if coords:
        # GeoJSON rings are [lon, lat]; store the geofence as [lat, lon] points.
        ring = coords[0]
        polygon = [[pt[1], pt[0]] for pt in ring]

        st.info(f"New area drawn — {len(polygon)} boundary points.")

        area_name = st.text_input("Name this area (e.g. 'Primary Wing')", key="new_area_name")

        if st.button("💾 Save This Area", use_container_width=True):
            if not area_name.strip():
                st.warning("Please name this area before saving.")
            elif len(polygon) < 3:
                st.warning("Draw an area with at least 3 points.")
            else:
                create_attendance_area(area_name.strip(), polygon)
                st.success(f"'{area_name.strip()}' saved. Geofencing now includes this area.")
                st.rerun()
    else:
        st.caption("No new area drawn yet — use the rectangle or polygon tool on the map above.")

    if areas:
        st.divider()
        st.caption("Existing areas:")

        for area in areas:
            centroid = _area_centroid(area)
            centroid_txt = f"{centroid[0]:.5f}, {centroid[1]:.5f}" if centroid else "—"

            col1, col2 = st.columns([4, 1])
            col1.write(f"**{area['name']}** — center {centroid_txt} ({len(_area_latlngs(area))} pts)")
            if col2.button("🗑️ Delete", key=f"delete_area_{area['id']}", use_container_width=True):
                delete_attendance_area(area["id"])
                st.rerun()

    st.divider()


def _render_late_cutoff_setting():
    st.subheader("⏰ Late Check-In Cutoff")
    st.caption("Teachers checking in after this time are counted as 'Late' on the Overview page.")

    settings = get_app_settings()
    current = settings.get("expected_start_time") or "08:00:00"
    h, m, s = (current.split(":") + ["0", "0"])[:3]

    new_time = st.time_input("Expected start time", value=dt_time(int(h), int(m)))

    if st.button("💾 Save Cutoff Time", use_container_width=True):
        update_app_settings(new_time.strftime("%H:%M:%S"))
        st.success("Cutoff time updated.")
        st.rerun()


def _settings_page():
    st.title("⚙️ Settings")
    _render_attendance_areas_map()
    _render_late_cutoff_setting()


# =========================
# ENTRY POINT
# =========================
def admin_screen():
    with st.sidebar:
        st.title("👨‍💼 Admin")
        if st.button("Logout", use_container_width=True):
            st.session_state.user = None
            st.rerun()

    pages = st.navigation([
        st.Page(_overview_page, title="Overview", icon="🏠", default=True),
        st.Page(_workers_page, title="Workers", icon="👩‍🏫"),
        st.Page(_records_page, title="Attendance Records", icon="📋"),
        st.Page(_settings_page, title="Settings", icon="⚙️"),
    ])
    pages.run()
