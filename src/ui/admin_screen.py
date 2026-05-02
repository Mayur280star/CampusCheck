import streamlit as st
from datetime import datetime
from src.database.db import (
    get_all_workers,
    get_worker_attendance,
    calculate_worker_salary
)

def admin_screen():
    st.title("👨‍💼 Admin Dashboard")

    workers = get_all_workers()

    if not workers:
        st.warning("No workers found")
        return

    for w in workers:
        worker_id = w["worker_id"]

        logs = get_worker_attendance(worker_id)
        stats = calculate_worker_salary(worker_id)

        with st.container():
            st.subheader(f"👷 {w['name']}")

            col1, col2, col3 = st.columns(3)

            col1.metric("⏱ Total Hours", stats["total_hours"])
            col2.metric("🔥 Overtime", stats["overtime_hours"])
            col3.metric("💰 Salary", f"₹{stats['salary']}")

            with st.expander("📜 Attendance Logs"):

                if logs:

                    for log in logs:

                        # ---------------- FORMAT CHECK-IN ----------------
                        check_in = log.get("check_in")
                        if check_in:
                            check_in = datetime.fromisoformat(check_in).strftime(
                                "%d-%m-%Y %I:%M:%S %p"
                            )

                        # ---------------- FORMAT CHECK-OUT ----------------
                        check_out = log.get("check_out")
                        if check_out:
                            check_out = datetime.fromisoformat(check_out).strftime(
                                "%d-%m-%Y %I:%M:%S %p"
                            )
                        else:
                            check_out = "Still Working"

                        hours = round(log.get("hours_worked", 0), 2)

                        st.write(
                            f"🟢 IN: {check_in} | 🔴 OUT: {check_out} | ⏱ Hours: {hours}"
                        )

                else:
                    st.write("No records")

            st.divider()

    if st.button("Logout"):
        st.session_state.user = None
        st.rerun()