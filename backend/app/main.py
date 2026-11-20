import logging

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from app.config import settings
from app.database import engine, Base
import app.models  # Ensures all models are registered on Base.metadata
from app.routes import (
    auth_router,
    users_router,
    wellness_router,
    food_router,
    voice_router,
    activity_router,
    sleep_router,
    ai_router,
    dashboard_router,
    reports_router
)

logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger("healthsnap")

# Initialize database schema tables on startup
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="HealthSnap API",
    description="Backend REST API for HealthSnap — AI-Powered Wellness Awareness Companion. Provides user authentication, wellness tracking, food recognition abstraction, voice processing, and multimodal pattern synthesis.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json"
)

# CORS is only needed when the website is hosted on a different origin than the
# API (e.g. Vercel + Render). When this service serves the website itself the
# browser never makes a cross-origin call.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    # Camera / microphone are used by the Snap and Speak features (same origin only).
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
    return response

# Global custom exception handler to avoid leaking raw Python tracebacks
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected server error occurred. Please try again later."}
    )

# Include all API Routers under /api
app.include_router(auth_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(wellness_router, prefix="/api")
app.include_router(food_router, prefix="/api")
app.include_router(voice_router, prefix="/api")
app.include_router(activity_router, prefix="/api")
app.include_router(sleep_router, prefix="/api")
app.include_router(ai_router, prefix="/api")
app.include_router(dashboard_router, prefix="/api")
app.include_router(reports_router, prefix="/api")

@app.get("/api/health", tags=["Health"])
def health_check():
    return {"status": "healthy", "service": "healthsnap-backend"}


# ------------------------------------------------------------------------------
# Website (built frontend). Registered last so it never shadows an API route.
# ------------------------------------------------------------------------------
DIST_DIR = settings.FRONTEND_DIST.resolve()
INDEX_FILE = DIST_DIR / "index.html"

if INDEX_FILE.is_file():
    logger.info("Serving the website from %s", DIST_DIR)

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def serve_website(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})

        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and DIST_DIR in candidate.parents:
            # Vite fingerprints everything under /assets, so it can be cached forever.
            headers = {"Cache-Control": "public, max-age=31536000, immutable"} if full_path.startswith("assets/") else {}
            return FileResponse(candidate, headers=headers)

        # Single-page app: any other path gets index.html (never cached, so a new
        # deploy is picked up immediately).
        return FileResponse(INDEX_FILE, headers={"Cache-Control": "no-cache"})
else:
    logger.info("No built frontend at %s - running as API only.", DIST_DIR)

    @app.get("/", tags=["Health"])
    def root():
        return {
            "name": "HealthSnap API",
            "version": "1.0.0",
            "status": "online",
            "docs": "/docs",
            "disclaimer": "HealthSnap is a wellness-awareness application and does not provide medical diagnosis."
        }
