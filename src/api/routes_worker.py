import hashlib
import hmac
import os
import random
import time
from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from base64 import b64decode
from io import BytesIO

import numpy as np
from PIL import Image

from src.database.db import (
    get_attendance_areas,
    get_worker_by_id,
    check_in_worker,
    check_out_worker,
    get_worker_today_status,
    get_worker_attendance,
    calculate_worker_salary,
    get_worker_profile,
    update_worker_profile,
    create_message,
    get_messages,
    mark_messages_read,
    count_unread_for_teacher,
    record_audit_event,
    is_worker_approved,
)

_PENDING_MSG = "Your registration is awaiting admin approval. Please try again once approved."
from src.geo import is_within_area
from src.ml.face_pipeline import predict_worker_by_face, analyze_actions

router = APIRouter()

# Signs randomized liveness challenges so the client can't forge the demanded
# action. Per-process secret is fine — challenges are short-lived.
_LIVENESS_SECRET = os.urandom(32)
_CHALLENGE_TTL_S = 120

# Randomized action pool — more variety means a pre-recorded clip is unlikely to
# match the specific action demanded this attempt. Blink is weighted (most reliable).
_ACTION_POOL = ["blink", "blink", "mouth", "turn"]

_INSTRUCTIONS = {
    "blink": lambda p: f"Blink {p} times",
    "mouth": lambda p: "Open your mouth wide",
    "turn": lambda p: "Turn your head to one side, then back",
}

# Detection thresholds — tune here if a genuine action is wrongly rejected/accepted.
_TURN_MIN = 0.18          # nose horizontal travel relative to eye span
_MOUTH_OPEN_MIN = 0.45    # open-lip vertical gap relative to mouth width


def _sign(body):
    return hmac.new(_LIVENESS_SECRET, body.encode(), hashlib.sha256).hexdigest()[:16]


def _make_challenge():
    action = random.choice(_ACTION_POOL)
    param = random.choice([2, 3]) if action == "blink" else 0
    ts = int(time.time())
    body = f"{action}:{param}:{ts}"
    return action, param, f"{body}.{_sign(body)}"


# Randomized MULTI-step sequence for the real-time client-side liveness flow.
# The server picks the actions + order + blink count per attempt and signs them,
# so a pre-recorded clip is unlikely to match what's demanded this time.
_SEQ_POOL = ["blink", "turn", "mouth", "smile"]


def _make_sequence():
    actions = random.sample(_SEQ_POOL, random.choice([2, 3]))
    steps = []
    for a in actions:
        if a == "blink":
            steps.append({"action": "blink", "times": random.choice([2, 3])})
        else:
            steps.append({"action": a})
    ts = int(time.time())
    body = ";".join(f"{s['action']}:{s.get('times', 0)}" for s in steps) + f"|{ts}"
    return steps, f"{body}.{_sign(body)}"


def _valid_liveness_token(token):
    """True if `token` is a fresh, correctly-signed sequence token (or absent)."""
    if not token:
        return True
    try:
        body, sig = token.rsplit(".", 1)
        _, ts_s = body.rsplit("|", 1)
        ts = int(ts_s)
    except Exception:
        return False
    if not hmac.compare_digest(_sign(body), sig):
        return False
    return abs(time.time() - ts) <= _CHALLENGE_TTL_S


# A check-in ticket is proof that THIS worker's face was matched server-side just
# now. The server issues it only after a successful face-verify for the worker,
# and check-in requires it — so attendance can't be marked for someone by simply
# POSTing their worker_id. Short-lived so it can't be stockpiled.
_CHECKIN_TICKET_TTL_S = 180


def _make_checkin_ticket(worker_id):
    ts = int(time.time())
    body = f"checkin:{worker_id}:{ts}"
    return f"{body}.{_sign(body)}"


def _valid_checkin_ticket(ticket, worker_id):
    if not ticket:
        return False
    try:
        body, sig = ticket.rsplit(".", 1)
        tag, wid, ts_s = body.split(":")
        ts = int(ts_s)
    except Exception:
        return False
    if tag != "checkin" or wid != str(worker_id):
        return False
    if not hmac.compare_digest(_sign(body), sig):
        return False
    return abs(time.time() - ts) <= _CHECKIN_TICKET_TTL_S


def _parse_challenge(token):
    """Returns (action, param) from a valid, fresh token, else None.
    No token => backward-compatible single blink."""
    if not token:
        return ("blink", 1)
    try:
        body, sig = token.rsplit(".", 1)
        action, param_s, ts_s = body.split(":")
        param, ts = int(param_s), int(ts_s)
    except Exception:
        return None
    if not hmac.compare_digest(_sign(body), sig):
        return None
    if abs(time.time() - ts) > _CHALLENGE_TTL_S:
        return None
    return (action, param)


def _check_action(action, param, m):
    """(passed, failure_message) for the demanded action, given analyzed metrics."""
    if action == "blink":
        need = param or 1
        if m["blinks"] >= need:
            return True, None
        return False, f"Liveness check failed — please blink {need} times while the camera scans you."
    if action == "mouth":
        if m["mouth_open_max"] >= _MOUTH_OPEN_MIN:
            return True, None
        return False, "Liveness check failed — open your mouth wide during the scan."
    if action == "turn":
        if m["turn_range"] >= _TURN_MIN:
            return True, None
        return False, "Liveness check failed — turn your head to one side, then back to center."
    return False, "Liveness check failed — please try again."


class WorkerLoginByIdIn(BaseModel):
    worker_id: str


class WorkerLoginByFaceIn(BaseModel):
    image_base64: str  # data URL or raw base64
    worker_id: str | None = None  # if set, the matched face MUST be this teacher
    token: str | None = None      # signed liveness-sequence token (freshness gate)


class WorkerCheckInIn(BaseModel):
    worker_id: str
    area_name: str | None = None
    lat: float | None = None
    lon: float | None = None
    accuracy: float | None = None   # GPS accuracy radius in metres, if known
    ticket: str | None = None       # proof of a just-completed server-side face match


class WorkerCheckOutIn(BaseModel):
    worker_id: str


def _strip_data_url_prefix(s: str) -> str:
    if "," in s and s.strip().lower().startswith("data:"):
        return s.split(",", 1)[1]
    return s


@router.get("/me")
def worker_me(worker_id: str):
    worker = get_worker_by_id(worker_id)
    if not worker:
        return {"ok": False, "error": "worker not found"}
    return {"ok": True, "worker": worker}


@router.post("/login")
def worker_login_by_id(payload: WorkerLoginByIdIn):
    worker = get_worker_by_id(payload.worker_id)
    if not worker:
        return {"ok": False, "error": "worker not found"}
    if not is_worker_approved(worker):
        return {"ok": False, "error": _PENDING_MSG}
    return {"ok": True, "worker": worker}


@router.post("/login-by-face")
def worker_login_by_face(payload: WorkerLoginByFaceIn):
    # Bind check-in re-verification to a fresh, server-issued challenge. Login
    # (no token) is unaffected.
    if not _valid_liveness_token(payload.token):
        return {"ok": False, "error": "Liveness challenge expired — please restart the scan."}

    b64 = _strip_data_url_prefix(payload.image_base64)

    try:
        raw = b64decode(b64)
    except Exception:
        raise HTTPException(status_code=400, detail="image_base64 is not valid base64")

    try:
        img = Image.open(BytesIO(raw)).convert("RGB")
        img_np = np.array(img)
    except Exception:
        raise HTTPException(status_code=400, detail="could not decode image")

    detected_worker_map, all_workers, n_faces = predict_worker_by_face(img_np)

    if not detected_worker_map:
        return {
            "ok": False,
            "error": "User not found" if all_workers else "No registered users available",
            "faces_detected": n_faces,
        }

    # Choose first matched worker_id (nearest-neighbor model may return multiple matches)
    matched_worker_id = next(iter(detected_worker_map.keys()))

    # When re-verifying a signed-in teacher (check-in), the matched face must be
    # that same teacher — not just any registered worker.
    if payload.worker_id and matched_worker_id != payload.worker_id:
        return {"ok": False, "error": "Face doesn't match the signed-in teacher.", "faces_detected": n_faces}

    worker = get_worker_by_id(matched_worker_id)
    if not worker:
        return {"ok": False, "error": "Matched user missing in database"}
    if not is_worker_approved(worker):
        return {"ok": False, "error": _PENDING_MSG, "faces_detected": n_faces}

    out = {"ok": True, "worker": worker, "faces_detected": n_faces}
    if payload.worker_id and matched_worker_id == payload.worker_id:
        # Check-in re-verification: hand back a short-lived ticket proving this
        # worker's face was just matched. Check-in requires it (anti-proxy).
        out["ticket"] = _make_checkin_ticket(matched_worker_id)
    else:
        # An actual login (from the login screen) — surface it to the admin.
        record_audit_event(
            "login",
            worker_id=matched_worker_id,
            worker_name=worker.get("name"),
            detail="Face login",
        )
    return out


class FaceVerifyIn(BaseModel):
    frames: list[str]            # burst of base64 / data-URL frames
    worker_id: str | None = None  # if set, the match MUST equal this worker
    token: str | None = None      # signed challenge token (required blink count)


_LIVENESS_MSG = {
    "multiple_faces": "More than one face detected — make sure only you are in frame.",
    "face_not_visible": "Keep your face clearly in view of the camera and try again.",
}


@router.get("/liveness-sequence")
def liveness_sequence():
    """Server-chosen, signed, randomized action sequence for the live face check.
    The client guides the user through these in real time, then submits one clear
    frame + this token to /login-by-face."""
    steps, token = _make_sequence()
    return {"ok": True, "steps": steps, "token": token}


@router.get("/liveness-challenge")
def liveness_challenge():
    """Issue a randomized action challenge so a replayed clip can't be reused."""
    action, param, token = _make_challenge()
    return {
        "ok": True,
        "action": action,
        "times": param,
        "instruction": _INSTRUCTIONS[action](param),
        "token": token,
    }


@router.post("/face-verify")
def face_verify(payload: FaceVerifyIn):
    """Randomized blink-liveness + identity. Used for face login and check-in
    re-verification. A still photo can't blink; a replayed video can't match a
    freshly randomized blink count."""
    frames = payload.frames or []
    if len(frames) < 3:
        return {"ok": False, "error": "Not enough frames captured — try again."}

    parsed = _parse_challenge(payload.token)
    if parsed is None:
        return {"ok": False, "error": "Liveness challenge expired — please try again."}
    action, action_param = parsed

    imgs = []
    for s in frames:
        b64 = _strip_data_url_prefix(s)
        try:
            raw = b64decode(b64)
            img = Image.open(BytesIO(raw)).convert("RGB")
            imgs.append(np.array(img))
        except Exception:
            continue

    if len(imgs) < 3:
        return {"ok": False, "error": "Could not read the captured frames — try again."}

    metrics = analyze_actions(imgs)
    if not metrics.get("faces_ok"):
        return {
            "ok": False,
            "live": False,
            "error": _LIVENESS_MSG.get(metrics.get("reason"), "Liveness check failed — try again."),
        }

    passed, fail_msg = _check_action(action, action_param, metrics)
    if not passed:
        return {"ok": False, "live": False, "error": fail_msg}

    best = imgs[metrics["best_idx"]]
    detected, all_workers, _ = predict_worker_by_face(best)
    if not detected:
        return {
            "ok": False,
            "live": True,
            "error": "Face not recognized." if all_workers else "No registered users available.",
        }

    matched_id = next(iter(detected.keys()))
    worker = get_worker_by_id(matched_id)
    if not worker:
        return {"ok": False, "error": "Matched user missing in database."}

    if payload.worker_id and matched_id != payload.worker_id:
        return {"ok": False, "live": True, "error": "Face doesn't match the signed-in teacher."}

    return {"ok": True, "live": True, "worker": worker}


@router.get("/today-status")
def worker_today_status(worker_id: str):
    return {"ok": True, "status": get_worker_today_status(worker_id)}


@router.get("/history")
def worker_history(worker_id: str, start_date: date, end_date: date):
    """A single teacher's own attendance over a date range: summary + logs."""
    worker = get_worker_by_id(worker_id)
    if not worker:
        return {"ok": False, "error": "worker not found"}

    logs = get_worker_attendance(worker_id, start_date, end_date)
    stats = calculate_worker_salary(worker, logs) or {}

    completed = [l for l in logs if l.get("check_out")]
    days_present = len({(l.get("check_in") or "")[:10] for l in logs if l.get("check_in")})

    logs_sorted = sorted(logs, key=lambda l: l.get("check_in") or "", reverse=True)

    return {
        "ok": True,
        "worker": {"worker_id": worker_id, "name": worker.get("name")},
        "summary": {
            "total_hours": stats.get("total_hours", 0),
            "overtime_hours": stats.get("overtime_hours", 0),
            "sessions": len(logs),
            "completed_sessions": len(completed),
            "days_present": days_present,
        },
        "logs": [
            {
                "check_in": l.get("check_in"),
                "check_out": l.get("check_out"),
                "hours_worked": l.get("hours_worked"),
                "area_name": l.get("area_name"),
            }
            for l in logs_sorted
        ],
    }


class WorkerProfileIn(BaseModel):
    worker_id: str
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    department: str | None = None
    subject: str | None = None


@router.get("/profile")
def read_worker_profile(worker_id: str):
    profile = get_worker_profile(worker_id)
    if not profile:
        return {"ok": False, "error": "worker not found"}
    return {"ok": True, "profile": profile}


@router.put("/profile")
def write_worker_profile(payload: WorkerProfileIn):
    profile = update_worker_profile(
        payload.worker_id,
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        department=payload.department,
        subject=payload.subject,
    )
    if not profile:
        return {"ok": False, "error": "worker not found"}
    return {"ok": True, "profile": profile}


@router.get("/attendance-areas")
def worker_attendance_areas():
    return {"ok": True, "areas": get_attendance_areas()}


# =========================
# 💬 MESSAGES (teacher side of the admin ⇄ teacher thread)
# =========================
class WorkerMessageIn(BaseModel):
    worker_id: str
    body: str


@router.get("/messages")
def worker_messages(worker_id: str):
    """The teacher's own thread. Opening it marks admin messages as read."""
    if not get_worker_by_id(worker_id):
        return {"ok": False, "error": "worker not found"}
    mark_messages_read(worker_id, reader="teacher")
    return {"ok": True, "messages": get_messages(worker_id)}


@router.get("/messages/unread-count")
def worker_unread_count(worker_id: str):
    return {"ok": True, "unread": count_unread_for_teacher(worker_id)}


@router.post("/messages")
def worker_send_message(payload: WorkerMessageIn):
    body = (payload.body or "").strip()
    if not body:
        return {"ok": False, "error": "Message cannot be empty."}
    if not get_worker_by_id(payload.worker_id):
        return {"ok": False, "error": "worker not found"}
    create_message(payload.worker_id, sender="teacher", body=body)
    return {"ok": True, "messages": get_messages(payload.worker_id)}


# Reject fixes less precise than this — a coarse WiFi/IP location (common on
# laptops) can't prove you're actually inside the geofence.
_MAX_LOCATION_ACCURACY_M = 100


def _resolve_geofence(lat, lon, accuracy=None):
    """Server-side geofence check. Returns (allowed, reason, area_name).

    The geofence itself is a strict point-in-polygon test (no buffer). The real
    slack is GPS accuracy, so a low-confidence fix is rejected: if the admin has
    drawn any areas, the check-in point MUST fall inside one AND be accurate
    enough to trust. If no areas are configured, location is not enforced."""
    areas = get_attendance_areas()

    if not areas:
        return True, None, None

    if lat is None or lon is None:
        return False, "Location is required to check in — enable location access and try again.", None

    if accuracy is not None and accuracy > _MAX_LOCATION_ACCURACY_M:
        return False, (
            f"Your location is only accurate to ~{round(accuracy)} m — too imprecise to confirm "
            "you're on campus. Use a phone with GPS/location turned on and try again."
        ), None

    for area in areas:
        if is_within_area(lat, lon, area):
            return True, None, area["name"]

    return False, "You're outside all approved attendance areas. Move inside one and try again.", None


@router.post("/check-in")
def worker_check_in(payload: WorkerCheckInIn):
    # Identity gate: check-in must carry a fresh ticket proving THIS worker's face
    # was matched server-side moments ago. Stops marking attendance for someone
    # else by posting their worker_id directly.
    if not _valid_checkin_ticket(payload.ticket, payload.worker_id):
        return {"status": False, "msg": "Face verification required — scan your face to check in."}

    allowed, reason, matched_area = _resolve_geofence(payload.lat, payload.lon, payload.accuracy)

    if not allowed:
        return {"status": False, "msg": reason}

    # Trust the server-resolved area over any client-supplied name.
    result = check_in_worker(payload.worker_id, area_name=matched_area or payload.area_name)
    return result


@router.post("/check-out")
def worker_check_out(payload: WorkerCheckOutIn):
    result = check_out_worker(payload.worker_id)
    return result


