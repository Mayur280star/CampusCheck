import streamlit as st
from src.database.db import check_in_worker, check_out_worker, get_worker_by_id


def worker_screen():
    user = st.session_state.user
    worker_id = user["id"]

    worker = get_worker_by_id(worker_id)

    st.title(f"👷 Welcome {worker['name']}")

    col1, col2 = st.columns(2)

    if col1.button("🟢 Check IN"):
        result = check_in_worker(worker_id)
        if result["status"]:
            st.success(result["msg"])
        else:
            st.warning(result["msg"])

    if col2.button("🔴 Check OUT"):
        result = check_out_worker(worker_id)
        if result["status"]:
            st.success(result["msg"])
        else:
            st.warning(result["msg"])

    st.divider()

    if st.button("Logout"):
        st.session_state.user = None
        st.rerun()
