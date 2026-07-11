from datetime import date

from fastapi import APIRouter, Query
from pydantic import BaseModel

from src.database.db import (
    calculate_worker_salary,
    create_attendance_area,
    delete_attendance_area,
    get_all_workers,
    get_attendance_areas,
    get_open_attendance_sessions,
    get_worker_attendance,
    get_overview_stats,
    force_checkout_worker,
)

router = APIRouter()


class CreateAreaIn(BaseModel):
    name: str
    min_lat: float
    max_lat: float
    min_lon: float
    max_lon: float


@router.get("/overview")
def overview_stats(target_date: date | None = None):
    return {"ok": True, "stats": get_overview_stats(target_date=target_date)}


@router.get("/open-sessions")
def open_sessions():
    return {"ok": True, "sessions": get_open_attendance_sessions()}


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

    summary = []
    detailed = []

    for w in workers:
        worker_id = w["worker_id"]
        logs = get_worker_attendance(worker_id, start_date, end_date)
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
    rows = create_attendance_area(
        payload.name,
        payload.min_lat,
        payload.max_lat,
        payload.min_lon,
        payload.max_lon,
    )
    return {"ok": True, "areas": rows}


@router.delete("/areas/{area_id}")
def delete_area(area_id: int):
    delete_attendance_area(area_id)
    return {"ok": True}

