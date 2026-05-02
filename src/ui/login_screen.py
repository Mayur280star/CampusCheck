import streamlit as st
import numpy as np
from PIL import Image
import time

from src.database.db import (
    admin_login,
    create_admin,
    create_worker,
    get_all_workers
)

from src.ml.face_pipeline import (
    predict_worker_by_face,
    get_face_embeddings
)

from src.ml.voice_pipeline import (
    get_voice_embedding
)


# =========================
# LOGIN SCREEN
# =========================
def login_screen():

    c1, c2 = st.columns(2, vertical_alignment='center', gap="large")

    with c1:
        st.title("🔐 Smart Workforce System")

    with c2:
        if st.button("Go Back", type="secondary"):
            st.session_state.clear()
            st.rerun()

    st.divider()

    mode = st.radio("Select Mode", ["Login", "Register"])
    role = st.radio("Select Role", ["Admin", "Worker"])

    # =========================================================
    # LOGIN FLOW
    # =========================================================
    if mode == "Login":

        # ================= ADMIN LOGIN =================
        if role == "Admin":

            st.subheader("Admin Login")

            username = st.text_input("Username")
            password = st.text_input("Password", type="password")

            if st.button("Login as Admin"):

                admin = admin_login(username, password)

                if admin:
                    st.session_state.user = {
                        "role": "admin",
                        "data": admin
                    }
                    st.success("Login successful")
                    st.rerun()

                else:
                    st.error("Invalid credentials")

        # ================= WORKER LOGIN =================
        else:

            st.subheader("Worker Login (Face OR Voice)")

            login_mode = st.radio("Choose Login Method", ["Face Login", "Voice Login"])

            worker_id = None
            show_register = False

            img = None
            audio_bytes = None

            # =================================================
            # FACE LOGIN
            # =================================================
            if login_mode == "Face Login":

                photo = st.camera_input("Position your face")

                if photo:
                    img = np.array(Image.open(photo))

                    with st.spinner("Scanning face..."):

                        detected, all_ids, num_faces = predict_worker_by_face(img)

                        if num_faces == 0:
                            st.warning("No face detected")
                        elif num_faces > 1:
                            st.warning("Multiple faces detected")
                        else:

                            if detected:

                                worker_id = list(detected.keys())[0]

                                all_workers = get_all_workers()
                                worker = next(
                                    (w for w in all_workers if w["worker_id"] == worker_id),
                                    None)

                                if worker:
                                    st.session_state.user = {
                                        "role": "worker",
                                        "id": worker_id,
                                        "data": worker
                                    }

                                    st.success(f"Welcome {worker.get('name')}!")
                                    time.sleep(1)
                                    st.rerun()

                            else:
                                st.info("Face not recognized")
                                show_register = True

            # =================================================
            # VOICE LOGIN
            # =================================================
            else:

                st.info("Record your voice")

                audio_data = st.audio_input("Voice Capture")

                if audio_data:

                    audio_bytes = audio_data.read()

                    with st.spinner("Analyzing voice..."):

                        voice_embedding = get_voice_embedding(audio_bytes)

                        if voice_embedding is None:
                            st.error("Could not process voice")

                        else:

                            workers = get_all_workers()

                            best_match = None
                            best_score = float("inf")

                            for w in workers:

                                if w.get("voice_embedding"):

                                    stored = np.array(w["voice_embedding"])

                                    distance = np.linalg.norm(stored - voice_embedding)

                                    if distance < best_score:
                                        best_score = distance
                                        best_match = w

                            if best_match and best_score < 0.6:

                                st.session_state.user = {
                                    "role": "worker",
                                    "id": best_match["worker_id"],
                                    "data": best_match
                                }

                                st.success(f"Welcome {best_match.get('name')}!")
                                time.sleep(1)
                                st.rerun()

                            else:
                                st.info("Voice not recognized")
                                show_register = True

            # ================= REGISTER FALLBACK =================
            if show_register:

                st.divider()
                st.subheader("Register New Worker")

                name = st.text_input("Enter Name")
                hourly_rate = st.number_input("Hourly Rate", min_value=0)

                if st.button("Create Worker Profile"):

                    if not name:
                        st.warning("Enter name")
                        st.stop()

                    if img is None:
                        st.warning("Face not captured")
                        st.stop()

                    face_emb = get_face_embeddings(img)

                    if not face_emb:
                        st.error("Face embedding failed")
                        st.stop()

                    voice_emb = None
                    if audio_bytes:
                        voice_emb = get_voice_embedding(audio_bytes)
                        if voice_emb is not None:
                            voice_emb = voice_emb.tolist()

                    result = create_worker(
                        name=name,
                        hourly_rate=hourly_rate,
                        face_embedding=face_emb[0].tolist(),
                        voice_embedding=voice_emb
                    )

                    if result:
                        st.success("Worker registered successfully")
                        time.sleep(1)
                        st.rerun()
                    else:
                        st.error("Registration failed")

    # =========================================================
    # REGISTER FLOW (ADMIN + WORKER)
    # =========================================================
    else:

        st.subheader("Register")

        # ================= ADMIN REGISTER =================
        if role == "Admin":

            username = st.text_input("Username")
            password = st.text_input("Password", type="password")
            name = st.text_input("Full Name")

            if st.button("Register Admin"):

                if username and password and name:

                    create_admin(username, password, name)
                    st.success("Admin registered")
                    st.rerun()

                else:
                    st.warning("Fill all fields")

        # ================= WORKER REGISTER =================
        else:

            st.subheader("Register Worker")

            name = st.text_input("Worker Name")
            hourly_rate = st.number_input("Hourly Rate", min_value=0)

            photo = st.camera_input("Capture Face")
            audio_data = st.audio_input("Voice Capture")

            if st.button("Register Worker"):

                if not name or photo is None:
                    st.warning("Required fields missing")
                    st.stop()

                img = np.array(Image.open(photo))

                face_emb = get_face_embeddings(img)

                if not face_emb:
                    st.error("Face not detected")
                    st.stop()

                voice_emb = None

                if audio_data:
                    audio_bytes = audio_data.read()
                    voice_emb = get_voice_embedding(audio_bytes)

                    if voice_emb is not None:
                        voice_emb = voice_emb.tolist()

                create_worker(
                    name=name,
                    hourly_rate=hourly_rate,
                    face_embedding=face_emb[0].tolist(),
                    voice_embedding=voice_emb
                )

                st.success("Worker registered successfully")
                time.sleep(1)
                st.rerun()