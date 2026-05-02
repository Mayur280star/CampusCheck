"""
Face Recognition Pipeline using dlib.
Provides face embedding extraction and worker identification.
"""

import numpy as np
import dlib
import face_recognition_models
from sklearn.svm import SVC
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
# 🔹 TRAIN SVM MODEL
# =========================
@st.cache_resource
def get_trained_model():

    from src.database.db import get_all_workers

    X = []
    y = []

    workers = get_all_workers()

    if not workers:
        return None

    for worker in workers:
        embedding = worker.get("face_embedding")
        worker_id = worker.get("worker_id")

        if embedding and worker_id:
            X.append(np.array(embedding))
            y.append(worker_id)   # KEEP STRING ID (IMPORTANT)

    if len(X) < 2:
        return None  # SVM needs at least 2 classes

    clf = SVC(kernel="linear", probability=True, class_weight="balanced")

    try:
        clf.fit(X, y)
    except Exception as e:
        st.warning(f"Model training failed: {e}")
        return None

    return {
        "clf": clf,
        "X": X,
        "y": y
    }


# =========================
# 🔹 TRAIN REFRESH
# =========================
def train_classifier():
    get_trained_model.clear()
    model_data = get_trained_model()
    return model_data is not None


# =========================
# 🔹 PREDICT WORKER BY FACE
# =========================
def predict_worker_by_face(image_np):

    encodings = get_face_embeddings(image_np)

    detected_worker = {}

    model_data = get_trained_model()

    if not model_data:
        return detected_worker, [], len(encodings)

    clf = model_data["clf"]
    X_train = model_data["X"]
    y_train = model_data["y"]

    all_workers = list(set(y_train))

    threshold = 0.6

    for encoding in encodings:

        # ---------------- PREDICT ----------------
        predicted_id = clf.predict([encoding])[0]  # STRING ID

        # ---------------- GET STORED EMBEDDING ----------------
        try:
            idx = y_train.index(predicted_id)
        except ValueError:
            continue

        stored_embedding = X_train[idx]

        # ---------------- DISTANCE CHECK ----------------
        distance = np.linalg.norm(stored_embedding - encoding)

        if distance <= threshold:
            detected_worker[predicted_id] = True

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
    return get_trained_model() is not None