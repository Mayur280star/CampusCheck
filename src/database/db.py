from src.database.config import supabase
import bcrypt
import streamlit as st

from datetime import datetime, timezone, timedelta
from dateutil import parser as dateutil_parser
import pytz

IST = pytz.timezone("Asia/Kolkata")


# =========================
# 🕒 TIME HELPERS
# =========================
def _parse_utc(ts: str) -> datetime:
    """Parse a stored ISO timestamp (any offset, any fractional-second
    precision, or legacy naive) into an aware UTC datetime. Postgres/PostgREST
    can return a variable number of fractional-second digits, which trips up
    datetime.fromisoformat() on Python <3.11 — dateutil handles it robustly."""
    dt = dateutil_parser.isoparse(ts)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_ist(ts, fmt="%d-%m-%Y %I:%M:%S %p") -> str:
    """Shared formatter so callers don't reimplement timezone conversion."""
    if not ts:
        return ""
    return _parse_utc(ts).astimezone(IST).strftime(fmt)


def _close_session(record, closed_manually=False) -> float:
    check_in_time = _parse_utc(record["check_in"])
    now = datetime.now(timezone.utc)

    hours = (now - check_in_time).total_seconds() / 3600

    update = {
        "check_out": now.isoformat(),
        "hours_worked": round(hours, 2),
        "is_overtime": hours > 8
    }
    if closed_manually:
        update["closed_manually"] = True

    supabase.table("attendance_logs") \
        .update(update) \
        .eq("id", record["id"]) \
        .execute()

    return round(hours, 2)


# =========================
# 🔐 AUTH (ADMIN)
# =========================
def hash_pass(pwd):
    return bcrypt.hashpw(pwd.encode(), bcrypt.gensalt()).decode()


def check_pass(pwd, hashed):
    return bcrypt.checkpw(pwd.encode(), hashed.encode())


def check_admin_exists(username):
    res = supabase.table("admins") \
        .select("username") \
        .eq("username", username) \
        .execute()

    return len(res.data) > 0


def create_admin(username, password, name):
    from postgrest.exceptions import APIError

    data = {
        "username": username,
        "password": hash_pass(password),
        "name": name
    }

    try:
        res = supabase.table("admins").insert(data).execute()
        return res.data
    except APIError as e:
        if e.code == "23505":  # unique_violation
            return None
        raise


def admin_login(username, password):
    res = supabase.table("admins") \
        .select("*") \
        .eq("username", username) \
        .execute()

    if res.data:
        admin = res.data[0]

        if check_pass(password, admin["password"]):
            return admin

    return None


# =========================
# 🔒 LOGIN THROTTLING
# =========================
MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


def _get_login_attempt(username):
    res = supabase.table("login_attempts") \
        .select("*") \
        .eq("username", username) \
        .execute()

    return res.data[0] if res.data else None


def is_login_locked(username):
    """Returns (locked: bool, retry_after_seconds: int)."""
    attempt = _get_login_attempt(username)

    if not attempt or not attempt.get("locked_until"):
        return False, 0

    locked_until = _parse_utc(attempt["locked_until"])
    remaining = (locked_until - datetime.now(timezone.utc)).total_seconds()

    if remaining <= 0:
        return False, 0

    return True, int(remaining)


def record_failed_login(username):
    attempt = _get_login_attempt(username)
    failed_count = (attempt.get("failed_count", 0) if attempt else 0) + 1

    data = {"username": username, "failed_count": failed_count, "locked_until": None}

    if failed_count >= MAX_LOGIN_ATTEMPTS:
        locked_until = datetime.now(timezone.utc) + timedelta(minutes=LOCKOUT_MINUTES)
        data["failed_count"] = 0
        data["locked_until"] = locked_until.isoformat()

    supabase.table("login_attempts").upsert(data, on_conflict="username").execute()


def reset_login_attempts(username):
    supabase.table("login_attempts") \
        .upsert({"username": username, "failed_count": 0, "locked_until": None}, on_conflict="username") \
        .execute()


# =========================
# 👷 WORKERS
# =========================
@st.cache_data(ttl=30)
def get_all_workers():
    res = supabase.table("workers").select("*").execute()
    return res.data or []


def get_worker_by_id(worker_id):
    res = supabase.table("workers") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .execute()

    return res.data[0] if res.data else None


def create_worker(name, hourly_rate=0, face_embedding=None):
    data = {
        "name": name,
        "hourly_rate": hourly_rate,
        "face_embedding": face_embedding
    }

    res = supabase.table("workers").insert(data).execute()
    get_all_workers.clear()
    return res.data


def update_worker_hourly_rate(worker_id, hourly_rate):
    supabase.table("workers") \
        .update({"hourly_rate": hourly_rate}) \
        .eq("worker_id", worker_id) \
        .execute()
    get_all_workers.clear()


# =========================
# ✅ APPROVAL GATING (new signups start pending until an admin approves)
# =========================
def get_pending_workers():
    """Teachers who have registered but aren't approved yet."""
    res = supabase.table("workers") \
        .select("worker_id,name") \
        .eq("approved", False) \
        .execute()
    return res.data or []


def approve_worker(worker_id):
    supabase.table("workers") \
        .update({"approved": True}) \
        .eq("worker_id", worker_id) \
        .execute()
    get_all_workers.clear()
    return get_worker_by_id(worker_id)


def is_worker_approved(worker):
    # Default True so the gate is a no-op until the `approved` column is added
    # (pre-migration behaviour is unchanged).
    return bool(worker.get("approved", True)) if worker else False


def delete_worker(worker_id):
    """Remove a teacher and their dependent rows. attendance_logs has a FK with
    no cascade, so its rows must go first; messages cascade but we clear them
    explicitly to be safe. audit_events keep their historical record."""
    supabase.table("attendance_logs").delete().eq("worker_id", worker_id).execute()
    supabase.table("messages").delete().eq("worker_id", worker_id).execute()
    supabase.table("workers").delete().eq("worker_id", worker_id).execute()
    get_all_workers.clear()


# Editable teacher profile fields. The `workers` table has no dedicated columns
# for these, so they live in the (otherwise unused) `voice_embedding` jsonb column
# as a small JSON blob. Swap to real columns later without touching callers.
_PROFILE_FIELDS = ("email", "phone", "department", "subject")


def _profile_from_row(worker_id, row):
    extra = row.get("voice_embedding")
    if not isinstance(extra, dict):
        extra = {}
    profile = {"worker_id": worker_id, "name": row.get("name") or ""}
    for f in _PROFILE_FIELDS:
        profile[f] = extra.get(f) or ""
    return profile


def get_worker_profile(worker_id):
    res = supabase.table("workers") \
        .select("worker_id,name,voice_embedding") \
        .eq("worker_id", worker_id) \
        .limit(1) \
        .execute()
    if not res.data:
        return None
    return _profile_from_row(worker_id, res.data[0])


def update_worker_profile(worker_id, name=None, **fields):
    res = supabase.table("workers") \
        .select("voice_embedding") \
        .eq("worker_id", worker_id) \
        .limit(1) \
        .execute()
    if not res.data:
        return None

    extra = res.data[0].get("voice_embedding")
    if not isinstance(extra, dict):
        extra = {}

    for f in _PROFILE_FIELDS:
        value = fields.get(f)
        if value is not None:
            extra[f] = value.strip()

    updates = {"voice_embedding": extra}
    if name is not None and name.strip():
        updates["name"] = name.strip()

    supabase.table("workers").update(updates).eq("worker_id", worker_id).execute()
    get_all_workers.clear()
    return get_worker_profile(worker_id)


# =========================
# 🎯 FACE HELPERS
# =========================
def get_all_worker_face_embeddings():
    workers = get_all_workers()

    return {
        w["worker_id"]: w.get("face_embedding")
        for w in workers if w.get("face_embedding")
    }


# =========================
# ⏱️ ATTENDANCE
# =========================
def check_in_worker(worker_id, area_name=None):

    now = datetime.now(timezone.utc).isoformat()

    existing = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .is_("check_out", None) \
        .execute()

    if existing.data:
        return {"status": False, "msg": "Already checked in"}

    supabase.table("attendance_logs").insert({
        "worker_id": worker_id,
        "check_in": now,
        "check_out": None,
        "area_name": area_name
    }).execute()

    return {"status": True, "msg": "Check-in successful"}

def check_out_worker(worker_id):

    res = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .is_("check_out", None) \
        .limit(1) \
        .execute()

    if not res.data:
        return {"status": False, "msg": "No active session"}

    hours = _close_session(res.data[0])

    return {
        "status": True,
        "msg": f"Worked {hours} hrs",
        "hours": hours
    }


# =========================
# 🕒 STALE SESSION ADMIN TOOLS
# =========================
def get_open_attendance_sessions():
    res = supabase.table("attendance_logs") \
        .select("*") \
        .is_("check_out", None) \
        .execute()

    logs = res.data or []
    names = {w["worker_id"]: w["name"] for w in get_all_workers()}

    for log in logs:
        log["worker_name"] = names.get(log["worker_id"], "Unknown")
        log["hours_open"] = round(
            (datetime.now(timezone.utc) - _parse_utc(log["check_in"])).total_seconds() / 3600,
            2
        )

    return logs


def force_checkout_worker(log_id):
    res = supabase.table("attendance_logs").select("*").eq("id", log_id).execute()

    if not res.data:
        return {"status": False, "msg": "Session not found"}

    record = res.data[0]

    if record.get("check_out"):
        return {"status": False, "msg": "Session already closed"}

    hours = _close_session(record, closed_manually=True)

    return {"status": True, "msg": f"Force-closed. Worked {hours} hrs", "hours": hours}


def get_worker_attendance(worker_id, start_date=None, end_date=None):
    """start_date/end_date are date objects (inclusive), interpreted as IST
    calendar days since that's the timezone the school/admin operate in."""
    query = supabase.table("attendance_logs") \
        .select("*") \
        .eq("worker_id", worker_id)

    if start_date:
        start_dt = IST.localize(datetime.combine(start_date, datetime.min.time()))
        query = query.gte("check_in", start_dt.astimezone(timezone.utc).isoformat())
    if end_date:
        end_dt = IST.localize(datetime.combine(end_date, datetime.max.time()))
        query = query.lte("check_in", end_dt.astimezone(timezone.utc).isoformat())

    res = query.execute()
    return res.data or []


def get_worker_today_status(worker_id):
    """Returns a summary of the worker's attendance for the current IST day."""
    today = datetime.now(timezone.utc).astimezone(IST).date()
    logs = get_worker_attendance(worker_id, today, today)

    open_log = next((log for log in logs if not log.get("check_out")), None)

    if open_log:
        return {
            "checked_in": True,
            "since": format_ist(open_log["check_in"], "%I:%M %p")
        }

    completed_today = [log for log in logs if log.get("check_out")]
    hours_today = sum((log.get("hours_worked") or 0) for log in completed_today)

    return {
        "checked_in": False,
        "sessions_today": len(completed_today),
        "hours_today": round(hours_today, 2)
    }


# =========================
# 💰 PAYROLL
# =========================
def calculate_worker_salary(worker, logs):
    """Pure computation over already-fetched worker/logs — callers that
    already have this data (e.g. admin_screen's per-worker loop) shouldn't
    re-fetch it from the DB just to compute salary stats."""
    if not worker:
        return None

    total_hours = sum((log.get("hours_worked") or 0) for log in logs)

    overtime_hours = sum(
        max(0, (log.get("hours_worked") or 0) - 8) for log in logs
    )

    rate = worker.get("hourly_rate", 0)

    salary = total_hours * rate

    return {
        "total_hours": round(total_hours, 2),
        "overtime_hours": round(overtime_hours, 2),
        "salary": round(salary, 2)
    }


# =========================
# 📍 ATTENDANCE AREAS (admin-drawn map boxes, one per building/campus)
# =========================
def get_attendance_areas():
    res = supabase.table("attendance_areas").select("*").order("name").execute()
    return res.data or []


def create_attendance_area(name, polygon):
    """`polygon` is a list of [lat, lon] vertices describing the geofence boundary."""
    data = {
        "name": name,
        "polygon": polygon,
    }
    res = supabase.table("attendance_areas").insert(data).execute()
    return res.data


def delete_attendance_area(area_id):
    supabase.table("attendance_areas").delete().eq("id", area_id).execute()


def find_matching_area(lat, lon):
    """Returns the first configured area containing (lat, lon), else None."""
    from src.geo import is_within_area

    for area in get_attendance_areas():
        if is_within_area(lat, lon, area):
            return area

    return None


# =========================
# ⚙️ APP SETTINGS
# =========================
_DEFAULT_EXPECTED_START = "08:00:00"


def get_app_settings():
    res = supabase.table("app_settings").select("*").eq("id", 1).execute()

    if res.data:
        return res.data[0]

    default = {"id": 1, "expected_start_time": _DEFAULT_EXPECTED_START}
    supabase.table("app_settings").insert(default).execute()
    return default


def update_app_settings(expected_start_time):
    supabase.table("app_settings") \
        .update({"expected_start_time": expected_start_time}) \
        .eq("id", 1) \
        .execute()
    return get_app_settings()


# =========================
# 📊 OVERVIEW DASHBOARD STATS
# =========================
def get_attendance_logs_for_date(target_date):
    """All workers' attendance rows for a single IST calendar day, in one query."""
    return get_attendance_logs_for_range(target_date, target_date)


def get_attendance_logs_for_range(start_date, end_date):
    """All workers' attendance rows across an inclusive IST date range, in ONE
    query. Uses the same IST-day boundaries as get_worker_attendance so grouping
    the result per worker yields identical rows — this lets callers avoid a
    per-worker query (an N+1) when they need every worker's logs for a period."""
    start_dt = IST.localize(datetime.combine(start_date, datetime.min.time()))
    end_dt = IST.localize(datetime.combine(end_date, datetime.max.time()))

    res = supabase.table("attendance_logs") \
        .select("*") \
        .gte("check_in", start_dt.astimezone(timezone.utc).isoformat()) \
        .lte("check_in", end_dt.astimezone(timezone.utc).isoformat()) \
        .execute()

    return res.data or []


def get_overview_stats(target_date=None):
    from datetime import time as dt_time

    target_date = target_date or datetime.now(timezone.utc).astimezone(IST).date()

    workers = [w for w in get_all_workers() if is_worker_approved(w)]
    logs_today = get_attendance_logs_for_date(target_date)
    settings = get_app_settings()

    expected_start_time = None
    expected_start_str = settings.get("expected_start_time")
    if expected_start_str:
        h, m, s = (expected_start_str.split(":") + ["0", "0"])[:3]
        expected_start_time = dt_time(int(h), int(m), int(s))

    logs_by_worker = {}
    for log in logs_today:
        logs_by_worker.setdefault(log["worker_id"], []).append(log)

    late = 0
    currently_checked_in = 0

    for logs in logs_by_worker.values():
        earliest = min(logs, key=lambda log: log["check_in"])
        check_in_ist = _parse_utc(earliest["check_in"]).astimezone(IST).time()

        if expected_start_time and check_in_ist > expected_start_time:
            late += 1

        if any(not log.get("check_out") for log in logs):
            currently_checked_in += 1

    present = len(logs_by_worker)

    return {
        "total": len(workers),
        "present": present,
        "absent": len(workers) - present,
        "late": late,
        "currently_checked_in": currently_checked_in
    }


# =========================
# 📋 TODAY'S ROSTER (present vs absent, for the admin dashboard)
# =========================
def get_today_roster(target_date=None):
    """Split all workers into present / absent for the given IST day, with the
    detail the admin needs to act (check-in time, whether still in, contact)."""
    target_date = target_date or datetime.now(timezone.utc).astimezone(IST).date()

    # Only approved teachers count toward the roster (pending signups excluded).
    workers = [w for w in get_all_workers() if is_worker_approved(w)]
    logs_today = get_attendance_logs_for_date(target_date)

    logs_by_worker = {}
    for log in logs_today:
        logs_by_worker.setdefault(log["worker_id"], []).append(log)

    present, absent = [], []
    for w in workers:
        wid = w["worker_id"]
        profile = _profile_from_row(wid, w)
        wlogs = logs_by_worker.get(wid)
        if wlogs:
            earliest = min(wlogs, key=lambda log: log["check_in"])
            open_now = any(not log.get("check_out") for log in wlogs)
            hours = sum((log.get("hours_worked") or 0) for log in wlogs)
            present.append({
                "worker_id": wid,
                "name": w.get("name"),
                "check_in": earliest["check_in"],
                "check_in_ist": format_ist(earliest["check_in"], "%I:%M %p"),
                "area_name": earliest.get("area_name"),
                "checked_in_now": open_now,
                "hours_today": round(hours, 2),
            })
        else:
            absent.append({
                "worker_id": wid,
                "name": w.get("name"),
                "department": profile.get("department") or "",
                "phone": profile.get("phone") or "",
            })

    present.sort(key=lambda x: x["check_in"])
    absent.sort(key=lambda x: (x["name"] or "").lower())

    return {
        "date": target_date.isoformat(),
        "total": len(workers),
        "present_count": len(present),
        "absent_count": len(absent),
        "present": present,
        "absent": absent,
    }


# =========================
# 💬 MESSAGES (admin ⇄ teacher, one thread per teacher)
# =========================
def create_message(worker_id, sender, body):
    """sender is 'admin' or 'teacher'. Returns the inserted row."""
    data = {"worker_id": worker_id, "sender": sender, "body": body}
    res = supabase.table("messages").insert(data).execute()
    return res.data[0] if res.data else None


def get_messages(worker_id):
    res = supabase.table("messages") \
        .select("*") \
        .eq("worker_id", worker_id) \
        .order("created_at") \
        .execute()

    logs = res.data or []
    for m in logs:
        m["created_at_ist"] = format_ist(m.get("created_at"), "%d %b, %I:%M %p")
    return logs


def mark_messages_read(worker_id, reader):
    """Mark messages addressed TO `reader` as read. reader is 'admin' or 'teacher'."""
    other = "teacher" if reader == "admin" else "admin"
    supabase.table("messages") \
        .update({"read_by_recipient": True}) \
        .eq("worker_id", worker_id) \
        .eq("sender", other) \
        .eq("read_by_recipient", False) \
        .execute()


def count_unread_for_teacher(worker_id):
    """Number of admin messages this teacher hasn't read yet."""
    res = supabase.table("messages") \
        .select("id") \
        .eq("worker_id", worker_id) \
        .eq("sender", "admin") \
        .eq("read_by_recipient", False) \
        .execute()
    return len(res.data or [])


def get_message_threads():
    """One row per teacher who has any messages: last message + count of unread
    teacher replies (so the admin sees who has responded)."""
    res = supabase.table("messages").select("*").order("created_at", desc=True).execute()
    rows = res.data or []
    names = {w["worker_id"]: w["name"] for w in get_all_workers()}

    threads = {}
    for m in rows:
        wid = m["worker_id"]
        if wid not in threads:
            threads[wid] = {
                "worker_id": wid,
                "name": names.get(wid, "Unknown"),
                "last_body": m["body"],
                "last_sender": m["sender"],
                "last_at": m["created_at"],
                "last_at_ist": format_ist(m.get("created_at"), "%d %b, %I:%M %p"),
                "unread_from_teacher": 0,
            }
        if m["sender"] == "teacher" and not m.get("read_by_recipient"):
            threads[wid]["unread_from_teacher"] += 1

    return list(threads.values())


# =========================
# 🛡️ AUDIT EVENTS (identity trail: signups + face logins)
# =========================
def record_audit_event(event_type, worker_id=None, worker_name=None, detail=None):
    """Best-effort audit log — must never block the action it records."""
    try:
        supabase.table("audit_events").insert({
            "type": event_type,
            "worker_id": worker_id,
            "worker_name": worker_name,
            "detail": detail,
        }).execute()
    except Exception:
        pass


def get_recent_audit_events(limit=20):
    res = supabase.table("audit_events") \
        .select("*") \
        .order("created_at", desc=True) \
        .limit(limit) \
        .execute()
    rows = res.data or []
    for r in rows:
        r["created_at_ist"] = format_ist(r.get("created_at"), "%d %b, %I:%M %p")
    return rows
