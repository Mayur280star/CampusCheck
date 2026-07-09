from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from src.database.db import get_app_settings, update_app_settings

router = APIRouter()


class AppSettingsIn(BaseModel):
    expected_start_time: str


@router.get("")
def read_settings():
    return {"ok": True, "settings": get_app_settings()}


@router.put("")
def write_settings(payload: AppSettingsIn):
    settings = update_app_settings(payload.expected_start_time)
    return {"ok": True, "settings": settings}

