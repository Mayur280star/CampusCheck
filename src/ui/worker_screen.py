import streamlit as st
import time
from datetime import datetime

from streamlit_js_eval import get_geolocation

from src.database.db import (
    check_in_worker,
    check_out_worker,
    get_worker_by_id,
    get_attendance_areas,
    get_worker_today_status
)
from src.geo import is_within_box


def _render_status_banner(worker_id):
    status = get_worker_today_status(worker_id)

    if status["checked_in"]:
        st.success(f"🟢 You're checked in — since {status['since']}.")
    elif status["sessions_today"] > 0:
        st.info(f"⚪ Not checked in right now. You've worked {status['hours_today']} hrs today.")
    else:
        st.info("⚪ You haven't checked in yet today.")


def _render_location_gate(areas):
    """Drives browser geolocation capture and returns (can_act, block_reason, area_name)."""

    if "geo_status" not in st.session_state:
        st.session_state.geo_status = "idle"       # idle | pending | granted | denied
    if "geo_location" not in st.session_state:
        st.session_state.geo_location = None
    if "geo_key_version" not in st.session_state:
        st.session_state.geo_key_version = 0

    st.subheader("📍 Checking your location")

    if st.session_state.geo_status == "idle":
        st.session_state.geo_status = "pending"

    if st.session_state.geo_status == "pending":
        key = f"worker_geo_v{st.session_state.geo_key_version}"
        loc = get_geolocation(component_key=key)

        if loc is None:
            st.info("Just a moment — checking where you are. If your browser asks for location access, please tap Allow.")
            return False, "Waiting to confirm your location before you can check in/out.", None

        elif loc.get("coords"):
            st.session_state.geo_location = {
                "lat": loc["coords"]["latitude"],
                "lon": loc["coords"]["longitude"],
                "fetched_at": datetime.utcnow()
            }
            st.session_state.geo_status = "granted"
            st.rerun()

        else:
            st.session_state.geo_status = "denied"
            st.session_state.geo_error = loc.get("error", {}).get("message", "Location unavailable")
            st.rerun()

    if st.session_state.geo_status == "denied":
        st.error("We couldn't get your location.")
        st.caption("Please turn on Location for this site in your phone's browser settings, then tap Retry below.")
        with st.expander("Technical details"):
            st.caption(st.session_state.get("geo_error"))

        if st.button("🔄 Retry Location Permission", use_container_width=True):
            st.session_state.geo_key_version += 1
            st.session_state.geo_status = "idle"
            st.rerun()

        return False, "Location access is required to check in/out.", None

    if st.session_state.geo_status == "granted":
        st.success("📍 Got your location")

        if st.button("🔄 Refresh My Location", use_container_width=True):
            st.session_state.geo_key_version += 1
            st.session_state.geo_status = "idle"
            st.rerun()

        loc = st.session_state.geo_location

        matched_area = next(
            (
                area for area in areas
                if is_within_box(
                    loc["lat"], loc["lon"],
                    area["min_lat"], area["max_lat"], area["min_lon"], area["max_lon"]
                )
            ),
            None
        )

        if not matched_area:
            return False, (
                "You're outside all school attendance areas. "
                "Please move inside one of them and try again."
            ), None

        st.caption(f"📍 You're within **{matched_area['name']}**")
        return True, None, matched_area["name"]

    return False, "Waiting to confirm your location before you can check in/out.", None


def worker_screen():
    user = st.session_state.user
    worker_id = user["id"]

    worker = get_worker_by_id(worker_id)

    st.title(f"👷 Welcome {worker['name']}")

    _render_status_banner(worker_id)
    st.divider()

    areas = get_attendance_areas()

    can_act = True
    block_reason = None
    matched_area_name = None

    if areas:
        can_act, block_reason, matched_area_name = _render_location_gate(areas)
    else:
        st.caption("Location check is not yet enabled by the admin.")

    if block_reason:
        st.warning(block_reason)

    col1, col2 = st.columns(2)

    if col1.button("🟢 Check IN", disabled=not can_act, use_container_width=True):
        result = check_in_worker(worker_id, area_name=matched_area_name)
        if result["status"]:
            st.toast(result["msg"], icon="✅")
            time.sleep(0.6)
            st.rerun()
        else:
            st.warning(result["msg"])

    if col2.button("🔴 Check OUT", disabled=not can_act, use_container_width=True):
        result = check_out_worker(worker_id)
        if result["status"]:
            st.toast(result["msg"], icon="✅")
            time.sleep(0.6)
            st.rerun()
        else:
            st.warning(result["msg"])

    st.divider()

    if st.button("Logout", use_container_width=True):
        st.session_state.user = None
        st.session_state.pop("geo_status", None)
        st.session_state.pop("geo_location", None)
        st.session_state.pop("geo_key_version", None)
        st.rerun()
