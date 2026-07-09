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
)
from src.ml.face_pipeline import predict_worker_by_face

router = APIRouter()


class WorkerLoginByIdIn(BaseModel):
    worker_id: str


class WorkerLoginByFaceIn(BaseModel):
    image_base64: str  # data URL or raw base64


class WorkerCheckInIn(BaseModel):
    worker_id: str
    area_name: str | None = None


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
    return {"ok": True, "worker": worker}


@router.post("/login-by-face")
def worker_login_by_face(payload: WorkerLoginByFaceIn):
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
    worker = get_worker_by_id(matched_worker_id)
    if not worker:
        return {"ok": False, "error": "Matched user missing in database"}

    return {"ok": True, "worker": worker, "faces_detected": n_faces}


@router.get("/today-status")
def worker_today_status(worker_id: str):
    return {"ok": True, "status": get_worker_today_status(worker_id)}


@router.get("/attendance-areas")
def worker_attendance_areas():
    return {"ok": True, "areas": get_attendance_areas()}


@router.post("/check-in")
def worker_check_in(payload: WorkerCheckInIn):
    result = check_in_worker(payload.worker_id, area_name=payload.area_name)
    return result


@router.post("/check-out")
def worker_check_out(payload: WorkerCheckOutIn):
    result = check_out_worker(payload.worker_id)
    return result


