import streamlit as st
import numpy as np
from PIL import Image
import time

from src.database.db import (
    admin_login,
    create_admin,
    check_admin_exists,
    create_worker,
    get_all_workers,
    is_login_locked,
    record_failed_login,
    reset_login_attempts
)

from src.ml.face_pipeline import (
    predict_worker_by_face,
    get_face_embeddings
)


# =========================
# LOGIN SCREEN
# =========================
def login_screen():

    st.title("🔐 Smart Workforce System")
    st.divider()

    teacher_tab, admin_tab = st.tabs(["👩‍🏫 Teacher", "👨‍💼 Admin"])

    with teacher_tab:
        _teacher_flow()

    with admin_tab:
        _admin_flow()


# =========================
# TEACHER: LOGIN + SIGN UP (unified, one camera, no retake)
# =========================
def _teacher_flow():
    st.subheader("👋 Teacher Check-In")
    st.caption("Look at the camera — we'll recognize you automatically.")

    if "force_signup" not in st.session_state:
        st.session_state.force_signup = False

    if st.button("📝 I'm new here — Register instead", use_container_width=True):
        st.session_state.force_signup = True

    photo = st.camera_input("Look at the camera", key="teacher_cam")

    if not photo:
        return

    img = np.array(Image.open(photo))

    # Cache the face-scan result by photo identity so typing in the name
    # field or clicking buttons doesn't re-trigger a fresh scan every rerun.
    if st.session_state.get("last_scanned_photo_id") != photo.file_id:
        with st.spinner("Scanning your face..."):
            detected, all_ids, num_faces = predict_worker_by_face(img)
        st.session_state.last_scanned_photo_id = photo.file_id
        st.session_state.last_scan_result = (detected, all_ids, num_faces)

    detected, all_ids, num_faces = st.session_state.last_scan_result

    # Consume the "register instead" flag immediately (one-shot) — otherwise
    # clicking it once would permanently skip face recognition forever after.
    skip_recognition = st.session_state.force_signup
    st.session_state.force_signup = False

    if not skip_recognition:

        if num_faces == 0:
            st.warning("No face detected — make sure your face is clearly visible and try again.")
            return

        if num_faces > 1:
            st.warning("Multiple faces detected — make sure only one person is in frame.")
            return

        if detected:
            worker_id = list(detected.keys())[0]
            all_workers = get_all_workers()
            worker = next((w for w in all_workers if w["worker_id"] == worker_id), None)

            if worker:
                st.session_state.user = {
                    "role": "worker",
                    "id": worker_id,
                    "data": worker
                }
                st.success(f"Welcome {worker.get('name')}! Taking you to your dashboard...")
                time.sleep(1)
                st.rerun()
            return

        st.info("We don't recognize you yet. Enter your name below to register — using the photo you just took.")

    # ================= INLINE REGISTRATION (reuses the same photo) =================
    st.divider()
    st.subheader("📝 Register as a New Teacher")

    with st.form("teacher_signup_form"):
        name = st.text_input("Your full name", key="new_teacher_name")
        submitted = st.form_submit_button("✅ Register as New Teacher", use_container_width=True)

    if submitted:

        if not name.strip():
            st.warning("Please enter your name.")
            return

        face_emb = get_face_embeddings(img)

        if not face_emb:
            st.error("Couldn't read your face from that photo — please retake it and try again.")
            return

        result = create_worker(
            name=name.strip(),
            hourly_rate=0,
            face_embedding=face_emb[0].tolist()
        )

        if result:
            worker = result[0]
            st.session_state.user = {
                "role": "worker",
                "id": worker["worker_id"],
                "data": worker
            }
            st.success(f"Welcome aboard, {name.strip()}!")
            st.caption("Your admin will set your hourly rate from the dashboard.")
            time.sleep(1)
            st.rerun()
        else:
            st.error("Registration failed — please try again.")


# =========================
# ADMIN: LOGIN / REGISTER
# =========================
def _admin_flow():
    login_tab, register_tab = st.tabs(["🔓 Login", "📝 Register"])

    with login_tab:
        st.subheader("Admin Login")

        with st.form("admin_login_form"):
            username = st.text_input("Username")
            password = st.text_input("Password", type="password")
            login_clicked = st.form_submit_button("Login as Admin", use_container_width=True)

        if login_clicked:

            locked, retry_after = is_login_locked(username) if username else (False, 0)

            if locked:
                minutes = max(1, retry_after // 60)
                st.error(f"Too many failed attempts. Try again in ~{minutes} minute(s).")

            else:
                admin = admin_login(username, password)

                if admin:
                    reset_login_attempts(username)
                    st.session_state.user = {
                        "role": "admin",
                        "data": admin
                    }
                    st.success("Login successful")
                    st.rerun()

                else:
                    record_failed_login(username)
                    st.error("Invalid credentials")

    with register_tab:
        st.subheader("Register New Admin")

        with st.form("admin_register_form"):
            username = st.text_input("Username", key="admin_reg_username")
            password = st.text_input("Password", type="password", key="admin_reg_password")
            name = st.text_input("Full Name", key="admin_reg_name")
            register_clicked = st.form_submit_button("Register Admin", use_container_width=True)

        if register_clicked:

            if username and password and name:

                if check_admin_exists(username):
                    st.error(f"Username '{username}' is already taken — please choose another, or log in from the Login tab if it's yours.")

                else:
                    result = create_admin(username, password, name)

                    if result:
                        st.success("Admin registered! Switch to the Login tab to sign in.")
                        time.sleep(1.5)
                        st.rerun()
                    else:
                        st.error(f"Username '{username}' is already taken — please choose another.")

            else:
                st.warning("Fill all fields")
