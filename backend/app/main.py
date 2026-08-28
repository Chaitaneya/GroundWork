import logging
import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text

from .config import settings
from .db import get_engine, warm_pool
from .ratelimit import limiter
from .routers import (
    analytics,
    auth,
    documents,
    flashcards,
    generate,
    notes,
    quizzes,
    subjects,
    topics,
)

# uvicorn configures only its own loggers (uvicorn/uvicorn.access), and it
# doesn't touch the root logger — so without this, every logger.info() in
# this app is silently dropped (Python's last-resort handler starts at
# WARNING). That's how the dev password-reset link, which is *only* written
# to the log when RESEND_API_KEY is unset, managed to go nowhere at all.
logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s:     %(name)s - %(message)s",
)

# docs_url/redoc_url/openapi_url all have to go: leaving openapi.json up
# still hands out the whole API surface even with the UI pages disabled.
app = FastAPI(
    title="Groundwork API",
    docs_url="/docs" if settings.enable_docs else None,
    redoc_url="/redoc" if settings.enable_docs else None,
    openapi_url="/openapi.json" if settings.enable_docs else None,
)

app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)


@app.exception_handler(RateLimitExceeded)
def _rate_limit_exceeded(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    # {"detail": ...} matches every other error response in this app, so
    # the frontend's existing ApiError parsing surfaces this with no
    # special-casing.
    return JSONResponse(status_code=429, content={"detail": f"Too many requests ({exc.detail}) — try again shortly."})

app.include_router(auth.router)
app.include_router(subjects.router)
app.include_router(topics.router)
app.include_router(documents.router)
app.include_router(notes.router)
app.include_router(flashcards.router)
app.include_router(quizzes.router)
app.include_router(generate.router)
app.include_router(analytics.router)

# The browser blocks JS on localhost:5173 from calling localhost:8000 unless
# this API explicitly allows that origin — that's CORS.
#
# In local dev, allow localhost on ANY port. Vite walks forward to 5174,
# 5175, ... whenever something still holds the port, and a rejected preflight
# surfaces in the UI as the thoroughly unhelpful "Could not reach the server"
# — which reads as "the backend is down" and sends you debugging the wrong
# thing entirely. Pinning exact ports here just turns that into whack-a-mole.
#
# Production is unaffected: setting CORS_ORIGINS (as Render does) is treated
# as "origins are configured deliberately", and the localhost wildcard is
# dropped.
_dev_localhost_origins = (
    None if os.getenv("CORS_ORIGINS") else r"http://(localhost|127\.0\.0\.1):\d+"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=_dev_localhost_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _warm_db_pool() -> None:
    # Pay the cost of establishing connections to Neon once, at boot —
    # not on whichever user's request happens to be first.
    if not settings.database_url:
        return
    try:
        warm_pool()
    except Exception as exc:
        logging.getLogger(__name__).warning("Could not warm the DB pool at startup: %s", exc)


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "groundwork"}


@app.get("/api/db-check")
def db_check():
    if not settings.database_url:
        return {
            "connected": False,
            "detail": "DATABASE_URL is not set. Copy backend/.env.example to backend/.env and paste your Neon connection string.",
        }
    try:
        with get_engine().connect() as conn:
            version, now = conn.execute(text("SELECT version(), now()")).one()
    except Exception as exc:  # surface the real error to the UI during dev
        return {"connected": False, "detail": str(exc)}
    return {"connected": True, "postgres_version": version, "server_time": str(now)}
