from base64 import b64decode
from io import BytesIO
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from PIL import Image
import numpy as np

from src.ml.face_pipeline import get_single_face_embedding, predict_worker_by_face
from src.database.db import create_worker, record_audit_event

router = APIRouter(tags=["signup"])


class WorkerSignupIn(BaseModel):
    name: str
    image_base64: str  # data URL or raw base64
    hourly_rate: Optional[float] = 0


def _strip_data_url_prefix(s: str) -> str:
    # Accept either:
    #  - "data:image/jpeg;base64,<b64>"
    #  - "<b64>"
    if "," in s and s.strip().lower().startswith("data:"):
        return s.split(",", 1)[1]
    return s


@router.post("/worker/signup")
def worker_signup(payload: WorkerSignupIn):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="name is required")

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

    emb = get_single_face_embedding(img_np)
    if emb is None:
        raise HTTPException(status_code=400, detail="No face detected in the provided image")

    # Anti-impersonation: refuse to register a face that already belongs to a
    # teacher. Blocks duplicate accounts and registering a colleague's face.
    detected, _all, _n = predict_worker_by_face(img_np)
    if detected:
        raise HTTPException(
            status_code=409,
            detail="This face is already registered to a teacher. Contact your admin if this is a mistake.",
        )

    res = create_worker(
        name=payload.name.strip(),
        hourly_rate=float(payload.hourly_rate or 0),
        face_embedding=emb.tolist(),
    )

    if not res:
        raise HTTPException(status_code=400, detail="Registration failed")

    worker = res[0]
    # Surface the new member to the admin dashboard.
    record_audit_event(
        "signup",
        worker_id=worker.get("worker_id"),
        worker_name=worker.get("name"),
        detail="New teacher registered via face signup",
    )
    return {"ok": True, "worker": worker}

