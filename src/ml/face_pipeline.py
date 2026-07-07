"""
Face Recognition Pipeline using dlib.
Provides face embedding extraction and worker identification.
"""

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
# 🔹 CHECK MODEL STATUS
# =========================
def is_face_model_available():
    X_train, _ = _load_worker_embeddings()
    return len(X_train) > 0
