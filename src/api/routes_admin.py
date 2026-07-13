from fastapi import APIRouter
from pydantic import BaseModel

from src.database.db import (
    admin_login,
    check_admin_exists,
    create_admin,
    approve_worker,
    check_in_worker,
    create_message,
    delete_worker,
    get_message_threads,
    get_messages,
    get_pending_workers,
    get_recent_audit_events,
    get_worker_by_id,
    is_login_locked,
    mark_messages_read,
    record_audit_event,
    record_failed_login,
    reset_login_attempts,
)

router = APIRouter()


class AdminLoginIn(BaseModel):
    username: str
    password: str


class AdminRegisterIn(BaseModel):
    username: str
    password: str
    name: str


@router.post("/login")
def admin_login_endpoint(payload: AdminLoginIn):
    username = payload.username.strip()

    if not username:
        return {"ok": False, "error": "username required"}

    locked, retry_after = is_login_locked(username)
    if locked:
        minutes = max(1, retry_after // 60)
        return {
            "ok": False,
            "error": f"Too many failed attempts. Try again in ~{minutes} minute(s).",
        }

    admin = admin_login(username, payload.password)
    if not admin:
        record_failed_login(username)
        return {"ok": False, "error": "Invalid credentials"}

    reset_login_attempts(username)
    # In the current DB layer, admin row has password hash; we return the row minus it.
    admin_out = dict(admin)
    admin_out.pop("password", None)
    return {"ok": True, "admin": admin_out}


@router.post("/register")
def admin_register_endpoint(payload: AdminRegisterIn):
    username = payload.username.strip()
    if not username:
        return {"ok": False, "error": "username required"}

    if check_admin_exists(username):
        return {"ok": False, "error": f"Username '{username}' is already taken"}

    res = create_admin(username, payload.password, payload.name)
    if not res:
        return {"ok": False, "error": "Registration failed"}

    admin_out = dict(res[0])
    admin_out.pop("password", None)
    return {"ok": True, "admin": admin_out}


# =========================
# 💬 MESSAGING (admin/principal ⇄ teacher)
# =========================
class AdminMessageIn(BaseModel):
    body: str


@router.get("/audit-events")
def admin_audit_events(limit: int = 20):
    """Recent identity events (new signups + face logins) for the dashboard."""
    return {"ok": True, "events": get_recent_audit_events(limit=limit)}


@router.get("/pending-teachers")
def admin_pending_teachers():
    """Teachers who registered but need admin approval before they can sign in."""
    return {"ok": True, "pending": get_pending_workers()}


@router.post("/teachers/{worker_id}/approve")
def admin_approve_teacher(worker_id: str):
    worker = get_worker_by_id(worker_id)
    if not worker:
        return {"ok": False, "error": "teacher not found"}
    approve_worker(worker_id)
    record_audit_event("approve", worker_id=worker_id, worker_name=worker.get("name"),
                        detail="Approved by admin")
    return {"ok": True}


@router.delete("/teachers/{worker_id}")
def admin_remove_teacher(worker_id: str):
    """Reject a pending signup / remove a teacher, plus their attendance + messages."""
    worker = get_worker_by_id(worker_id)
    if not worker:
        return {"ok": False, "error": "teacher not found"}
    delete_worker(worker_id)
    record_audit_event("remove", worker_id=worker_id, worker_name=worker.get("name"),
                        detail="Removed by admin")
    return {"ok": True}


class ManualCheckInIn(BaseModel):
    worker_id: str


@router.post("/attendance/manual-checkin")
def admin_manual_checkin(payload: ManualCheckInIn):
    """Admin fallback: mark a teacher present when their device can't (phone /
    GPS / camera failure). Creates a normal attendance session, tagged as manual."""
    worker = get_worker_by_id(payload.worker_id)
    if not worker:
        return {"status": False, "msg": "teacher not found"}
    result = check_in_worker(payload.worker_id, area_name="Manual (admin)")
    if result.get("status"):
        record_audit_event("manual_checkin", worker_id=payload.worker_id,
                            worker_name=worker.get("name"), detail="Marked present by admin")
    return result


@router.get("/messages/threads")
def admin_message_threads():
    """All teachers with a message thread + how many replies are unread."""
    return {"ok": True, "threads": get_message_threads()}


@router.get("/messages/{worker_id}")
def admin_get_thread(worker_id: str):
    """Full thread with one teacher. Opening it marks their replies as read."""
    worker = get_worker_by_id(worker_id)
    if not worker:
        return {"ok": False, "error": "teacher not found"}
    mark_messages_read(worker_id, reader="admin")
    return {"ok": True, "worker": {"worker_id": worker_id, "name": worker.get("name")}, "messages": get_messages(worker_id)}


@router.post("/messages/{worker_id}")
def admin_send_message(worker_id: str, payload: AdminMessageIn):
    body = (payload.body or "").strip()
    if not body:
        return {"ok": False, "error": "Message cannot be empty."}
    if not get_worker_by_id(worker_id):
        return {"ok": False, "error": "teacher not found"}
    create_message(worker_id, sender="admin", body=body)
    return {"ok": True, "messages": get_messages(worker_id)}

