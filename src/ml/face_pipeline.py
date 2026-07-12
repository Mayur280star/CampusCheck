"""
Face Recognition Pipeline using dlib.
Provides face embedding extraction and worker identification.
"""

import math

import numpy as np
import dlib
import face_recognition_models
import streamlit as st


# =========================
# 🔹 LOAD DLIB MODELS
# =========================
@st.cache_resource
def load_dlib_models():
    detector = dlib.get_frontal_face_detector()

    sp = dlib.shape_predictor(
        face_recognition_models.pose_predictor_model_location()
    )

    facerec = dlib.face_recognition_model_v1(
        face_recognition_models.face_recognition_model_location()
    )

    return detector, sp, facerec


# =========================
# 🔹 EXTRACT FACE EMBEDDINGS
# =========================
def get_face_embeddings(image_np):
    detector, sp, facerec = load_dlib_models()

    faces = detector(image_np, 1)

    encodings = []

    for face in faces:
        shape = sp(image_np, face)
        face_descriptor = facerec.compute_face_descriptor(image_np, shape, 1)
        encodings.append(np.array(face_descriptor))

    return encodings


# =========================
# 🔹 LOAD REGISTERED WORKER EMBEDDINGS
# =========================
def _load_worker_embeddings():
    from src.database.db import get_all_workers

    X = []
    y = []

    for worker in get_all_workers():
        embedding = worker.get("face_embedding")
        worker_id = worker.get("worker_id")

        if embedding and worker_id:
            X.append(np.array(embedding))
            y.append(worker_id)  # KEEP STRING ID (IMPORTANT)

    return X, y


# =========================
# 🔹 PREDICT WORKER BY FACE (nearest-neighbor distance match)
# =========================
FACE_MATCH_THRESHOLD = 0.6


def predict_worker_by_face(image_np):

    encodings = get_face_embeddings(image_np)

    detected_worker = {}

    X_train, y_train = _load_worker_embeddings()

    all_workers = list(set(y_train))

    if not X_train:
        return detected_worker, all_workers, len(encodings)

    for encoding in encodings:

        distances = [np.linalg.norm(stored - encoding) for stored in X_train]
        best_idx = int(np.argmin(distances))

        if distances[best_idx] <= FACE_MATCH_THRESHOLD:
            detected_worker[y_train[best_idx]] = True

    return detected_worker, all_workers, len(encodings)


# =========================
# 🔹 SINGLE FACE EMBEDDING (FOR REGISTRATION)
# =========================
def get_single_face_embedding(image_np):

    encodings = get_face_embeddings(image_np)

    if not encodings:
        return None

    return encodings[0]


# =========================
# 🔹 LIVENESS (blink detection via Eye-Aspect-Ratio)
# =========================
# dlib 68-point landmark indices for the eyes.
_LEFT_EYE = list(range(36, 42))
_RIGHT_EYE = list(range(42, 48))

# EAR (eyes open) sits ~0.30; a blink drops it below ~0.20. A static photo shows
# an almost constant EAR, so requiring a real open->closed swing rejects photos.
_EAR_CLOSED = 0.21     # eyes considered shut below this
_EAR_SWING = 0.09      # required open->closed EAR change across the burst


def _eye_ear(shape, idx):
    p = [(shape.part(i).x, shape.part(i).y) for i in idx]
    vertical = math.dist(p[1], p[5]) + math.dist(p[2], p[4])
    horizontal = 2.0 * math.dist(p[0], p[3]) + 1e-6
    return vertical / horizontal


def _frame_ear(image_np):
    """(ear, num_faces) for one frame; ear is None unless exactly one face."""
    detector, sp, _ = load_dlib_models()
    faces = detector(image_np, 0)
    if len(faces) != 1:
        return None, len(faces)
    shape = sp(image_np, faces[0])
    ear = (_eye_ear(shape, _LEFT_EYE) + _eye_ear(shape, _RIGHT_EYE)) / 2.0
    return ear, 1


def count_blinks(frames):
    """Count discrete blinks across a burst (open->closed->open transitions).
    Used for randomized 'blink N times' challenges that also defeat a video replay
    of a single blink. Returns blink count + the clearest frame for matching."""
    seq = []            # (index, ear)
    multi_face = False

    for i, frame in enumerate(frames):
        ear, n = _frame_ear(frame)
        if n > 1:
            multi_face = True
        if ear is not None:
            seq.append((i, ear))

    if multi_face:
        return {"faces_ok": False, "reason": "multiple_faces"}
    if len(seq) < 3:
        return {"faces_ok": False, "reason": "face_not_visible"}

    open_t, closed_t = 0.25, 0.20
    blinks = 0
    state = "open"
    for _, ear in seq:
        if state == "open" and ear < closed_t:
            state = "closed"
        elif state == "closed" and ear > open_t:
            state = "open"
            blinks += 1

    values = [e for _, e in seq]
    best_idx = max(seq, key=lambda t: t[1])[0]
    return {
        "faces_ok": True,
        "blinks": blinks,
        "best_idx": best_idx,
        "ear_min": round(min(values), 3),
        "ear_max": round(max(values), 3),
    }


def _frame_metrics_full(image_np):
    """Per-frame liveness metrics (blink, head-turn, mouth-open) or (None, n_faces)."""
    detector, sp, _ = load_dlib_models()
    faces = detector(image_np, 0)
    if len(faces) != 1:
        return None, len(faces)

    shape = sp(image_np, faces[0])
    p = [(shape.part(i).x, shape.part(i).y) for i in range(68)]

    ear = (_eye_ear(shape, _LEFT_EYE) + _eye_ear(shape, _RIGHT_EYE)) / 2.0

    # Head yaw proxy: nose tip (30) horizontal offset relative to the eye span.
    eye_span = math.dist(p[36], p[45]) + 1e-6
    eye_center_x = (p[36][0] + p[45][0]) / 2.0
    nose_offset = (p[30][0] - eye_center_x) / eye_span

    # Mouth openness: outer-lip vertical gap (51-57) over mouth width (48-54).
    mouth_open = math.dist(p[51], p[57]) / (math.dist(p[48], p[54]) + 1e-6)

    return {"ear": ear, "nose_offset": nose_offset, "mouth_open": mouth_open}, 1


def analyze_actions(frames):
    """Analyze a burst for every supported challenge action at once: blink count,
    head-turn range, and max mouth-openness — plus the clearest frame to match on."""
    seq = []            # (orig_index, metrics)
    multi_face = False
    for i, frame in enumerate(frames):
        m, n = _frame_metrics_full(frame)
        if n > 1:
            multi_face = True
        if m is not None:
            seq.append((i, m))

    if multi_face:
        return {"faces_ok": False, "reason": "multiple_faces"}
    if len(seq) < 3:
        return {"faces_ok": False, "reason": "face_not_visible"}

    ears = [m["ear"] for _, m in seq]
    offsets = [m["nose_offset"] for _, m in seq]
    mouths = [m["mouth_open"] for _, m in seq]

    open_t, closed_t = 0.25, 0.20
    blinks, state = 0, "open"
    for e in ears:
        if state == "open" and e < closed_t:
            state = "closed"
        elif state == "closed" and e > open_t:
            state = "open"
            blinks += 1

    best_idx = max(seq, key=lambda t: t[1]["ear"])[0]
    return {
        "faces_ok": True,
        "blinks": blinks,
        "turn_range": round(max(offsets) - min(offsets), 3),
        "mouth_open_max": round(max(mouths), 3),
        "best_idx": best_idx,
    }


def analyze_liveness(frames):
    """Detect a blink across a burst of frames. Returns a dict with `live` plus
    the index of the clearest (eyes-open) frame for identity matching."""
    ears = []            # (index, ear)
    multi_face = False

    for i, frame in enumerate(frames):
        ear, n = _frame_ear(frame)
        if n > 1:
            multi_face = True
        if ear is not None:
            ears.append((i, ear))

    if multi_face:
        return {"live": False, "reason": "multiple_faces"}
    if len(ears) < 3:
        return {"live": False, "reason": "face_not_visible"}

    values = [e for _, e in ears]
    ear_min, ear_max = min(values), max(values)
    best_idx = max(ears, key=lambda t: t[1])[0]   # eyes most open = clearest frame
    blinked = (ear_max - ear_min) >= _EAR_SWING and ear_min <= _EAR_CLOSED

    return {
        "live": bool(blinked),
        "reason": None if blinked else "no_blink",
        "best_idx": best_idx,
        "ear_min": round(ear_min, 3),
        "ear_max": round(ear_max, 3),
        "valid_frames": len(ears),
    }


# =========================
# 🔹 CHECK MODEL STATUS
# =========================
def is_face_model_available():
    X_train, _ = _load_worker_embeddings()
    return len(X_train) > 0
