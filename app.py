import streamlit as st
from src.ui.login_screen import login_screen
from src.ui.worker_screen import worker_screen
from src.ui.admin_screen import admin_screen


def main():
    st.set_page_config(page_title="Attendance System", layout="wide")

    if "user" not in st.session_state:
        st.session_state.user = None

    if not st.session_state.user:
        login_screen()
    else:
        if st.session_state.user["role"] == "worker":
            worker_screen()
        else:
            admin_screen()


if __name__ == "__main__":
    main()
