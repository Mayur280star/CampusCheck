from fastapi import APIRouter

from src.database.db import get_all_workers

router = APIRouter(tags=["teachers"])


@router.get("/teachers")
def list_teachers():
    # In this codebase, teachers are mapped to the existing `workers` table.
    teachers = get_all_workers() or []
    return {"ok": True, "teachers": teachers}

