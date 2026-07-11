from fastapi import APIRouter

router = APIRouter(tags=["root"])


@router.get("/", summary="API root")
def root():
    return {
        "ok": True,
        "name": "CampusCheck API",
        "message": "Service is running. Use /api/... endpoints.",
    }


@router.get("/health", summary="Health check")
def health():
    return {"ok": True}

