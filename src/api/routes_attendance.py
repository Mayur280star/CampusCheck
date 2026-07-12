from datetime import date

from fastapi import APIRouter, Query
from pydantic import BaseModel

from src.database.db import (
    calculate_worker_salary,
    create_attendance_area,
    delete_attendance_area,
    get_all_workers,
    get_attendance_areas,
    get_attendance_logs_for_range,
    get_open_attendance_sessions,
    get_today_roster,
    get_overview_stats,
    force_checkout_worker,
)

router = APIRouter()


class CreateAreaIn(BaseModel):
    name: str
    polygon: list[list[float]]  # [[lat, lon], ...] boundary vertices


@router.get("/overview")
def overview_stats(target_date: date | None = None):
    return {"ok": True, "stats": get_overview_stats(target_date=target_date)}


@router.get("/open-sessions")
def open_sessions():
    return {"ok": True, "sessions": get_open_attendance_sessions()}


@router.get("/today-roster")
def today_roster(target_date: date | None = None):
    """Who is present vs absent today — powers the admin 'Today' dashboard."""
    return {"ok": True, "roster": get_today_roster(target_date=target_date)}


@router.post("/open-sessions/{log_id}/force-checkout")
def force_checkout(log_id: int):
    return force_checkout_worker(log_id)


@router.get("/records")
def attendance_records(
    start_date: date,
    end_date: date,
):
    # Return per-worker summary + detailed logs.
    workers = get_all_workers()

    # One range query for every worker's logs, then group in Python — avoids a
    # per-worker query (an N+1 that scaled with the number of teachers).
    logs_by_worker = {}
    for log in get_attendance_logs_for_range(start_date, end_date):
        logs_by_worker.setdefault(log["worker_id"], []).append(log)

    summary = []
    detailed = []

    for w in workers:
        worker_id = w["worker_id"]
        logs = logs_by_worker.get(worker_id, [])
        stats = calculate_worker_salary(w, logs) or {}

        summary.append(
            {
                "worker_id": worker_id,
                "name": w.get("name"),
                "total_hours": stats.get("total_hours"),
                "overtime_hours": stats.get("overtime_hours"),
                "salary": stats.get("salary"),
            }
        )

        for log in logs:
            detailed.append(
                {
                    "worker_id": worker_id,
                    "name": w.get("name"),
                    "check_in": log.get("check_in"),
                    "check_out": log.get("check_out"),
                    "hours_worked": log.get("hours_worked"),
                    "area_name": log.get("area_name"),
                }
            )

    return {"ok": True, "summary": summary, "detailed": detailed}


@router.get("/areas")
def attendance_areas():
    return {"ok": True, "areas": get_attendance_areas()}


@router.post("/areas")
def create_area(payload: CreateAreaIn):
    name = (payload.name or "").strip()
    if not name:
        return {"ok": False, "error": "Area name is required"}

    # A polygon needs at least 3 distinct vertices to enclose any space.
    if not payload.polygon or len(payload.polygon) < 3:
        return {"ok": False, "error": "Draw an area with at least 3 points"}

    rows = create_attendance_area(name, payload.polygon)
    return {"ok": True, "areas": rows}


@router.delete("/areas/{area_id}")
def delete_area(area_id: str):
    delete_attendance_area(area_id)
    return {"ok": True}

