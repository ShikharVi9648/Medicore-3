from __future__ import annotations

import uuid
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.analytics import router as analytics_router


def create_app() -> FastAPI:
    app = FastAPI(
        title="MediCore Clinical Analytics Service",
        version="1.0.0",
        description="Bounded FastAPI service for synthetic hospital utilization, wait-time, lab turnaround, and population reporting. Non-diagnostic.",
    )

    @app.middleware("http")
    async def attach_request_id(request: Request, call_next):
        req_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        request.state.request_id = req_id
        response = await call_next(request)
        response.headers["X-Request-Id"] = req_id
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = {}
        for err in exc.errors():
            key = ".".join(str(p) for p in err.get("loc", [])) or "body"
            details.setdefault(key, []).append(err.get("msg", "Invalid input"))
        return JSONResponse(
            status_code=422,
            content={
                "success": False,
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Input validation failed",
                    "details": details,
                },
                "meta": {"requestId": getattr(request.state, "request_id", "unknown")},
            },
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(
        request: Request, exc: HTTPException
    ) -> JSONResponse:
        code = "UNAUTHORIZED" if exc.status_code == 401 else "HTTP_ERROR"
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "success": False,
                "error": {"code": code, "message": str(exc.detail)},
                "meta": {"requestId": getattr(request.state, "request_id", "unknown")},
            },
        )

    @app.exception_handler(Exception)
    async def generic_exception_handler(
        request: Request, _exc: Exception
    ) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected internal error occurred",
                },
                "meta": {"requestId": getattr(request.state, "request_id", "unknown")},
            },
        )

    @app.get("/health")
    def health(request: Request) -> dict:
        return {
            "success": True,
            "data": {"service": "medicore-analytics", "status": "ok"},
            "meta": {"requestId": getattr(request.state, "request_id", "unknown")},
        }

    @app.get("/ready")
    def ready(request: Request) -> dict:
        return {
            "success": True,
            "data": {"service": "medicore-analytics", "ready": True},
            "meta": {"requestId": getattr(request.state, "request_id", "unknown")},
        }

    app.include_router(analytics_router)
    return app


app = create_app()
