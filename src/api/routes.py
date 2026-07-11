from fastapi import APIRouter

from src.api.routes_admin import router as admin_router
from src.api.routes_worker import router as worker_router
from src.api.routes_attendance import router as attendance_router
from src.api.routes_settings import router as settings_router
from src.api.routes_signup import router as signup_router
from src.api.routes_teachers import router as teachers_router

router = APIRouter()

router.include_router(admin_router, prefix="/admin", tags=["admin"])
router.include_router(worker_router, prefix="/worker", tags=["worker"])
router.include_router(signup_router, tags=["signup"])
router.include_router(attendance_router, prefix="/attendance", tags=["attendance"])
router.include_router(settings_router, prefix="/settings", tags=["settings"])
router.include_router(teachers_router, prefix="/admin", tags=["teachers"])






