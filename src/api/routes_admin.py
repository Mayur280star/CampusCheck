from fastapi import APIRouter
from pydantic import BaseModel

from src.database.db import (
    admin_login,
    check_admin_exists,
    create_admin,
    is_login_locked,
    record_failed_login,
    reset_login_attempts,
)

router = APIRouter()


class AdminLoginIn(BaseModel):
    username: str
    password: str


class AdminRegisterIn(BaseModel):
    username: str
    password: str
    name: str


@router.post("/login")
def admin_login_endpoint(payload: AdminLoginIn):
    username = payload.username.strip()

    if not username:
        return {"ok": False, "error": "username required"}

    locked, retry_after = is_login_locked(username)
    if locked:
        minutes = max(1, retry_after // 60)
        return {
            "ok": False,
            "error": f"Too many failed attempts. Try again in ~{minutes} minute(s).",
        }

    admin = admin_login(username, payload.password)
    if not admin:
        record_failed_login(username)
        return {"ok": False, "error": "Invalid credentials"}

    reset_login_attempts(username)
    # In the current DB layer, admin row has password hash; we return the row minus it.
    admin_out = dict(admin)
    admin_out.pop("password", None)
    return {"ok": True, "admin": admin_out}


@router.post("/register")
def admin_register_endpoint(payload: AdminRegisterIn):
    username = payload.username.strip()
    if not username:
        return {"ok": False, "error": "username required"}

    if check_admin_exists(username):
        return {"ok": False, "error": f"Username '{username}' is already taken"}

    res = create_admin(username, payload.password, payload.name)
    if not res:
        return {"ok": False, "error": "Registration failed"}

    admin_out = dict(res[0])
    admin_out.pop("password", None)
    return {"ok": True, "admin": admin_out}

