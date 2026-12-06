import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .db import Base, engine
from .routers import agents, analytics, approvals, auth, automations, business, calendar, calls, commands, conversations, memory, tasks, trust, voice, workspaces

logging.basicConfig(level=logging.INFO, format='{"t":"%(asctime)s","lvl":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}')
log = logging.getLogger("violet")


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    s.validate_for_runtime()
    if s.auto_create_tables:
        if s.app_env == "production":
            raise RuntimeError("Automatic table creation is disabled in production; run Alembic migrations")
        Base.metadata.create_all(engine)
    log.info("VIOLET API starting env=%s ai=%s", s.app_env, "live" if s.openai_api_key else "demo")
    yield


MAX_BODY = 12 * 1024 * 1024  # audio uploads are separately capped at max_audio_bytes
settings = get_settings()
production = settings.app_env == "production"

app = FastAPI(
    title="VIOLET API",
    version="0.2.0",
    lifespan=lifespan,
    # Interactive API docs expose the endpoint surface; keep them off in production.
    docs_url=None if production else "/docs",
    redoc_url=None if production else "/redoc",
    openapi_url=None if production else "/openapi.json",
)


@app.middleware("http")
async def harden(request: Request, call_next):
    """Reject oversized declared bodies and add defensive headers to every response."""
    try:
        raw_length = request.headers.get("content-length")
        if raw_length is not None and int(raw_length) > MAX_BODY:
            return JSONResponse({"detail": "Request too large"}, status_code=413)
    except ValueError:
        return JSONResponse({"detail": "Bad Content-Length"}, status_code=400)
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("Cache-Control", "no-store")
    resp.headers.setdefault("Permissions-Policy", "camera=(), geolocation=(), payment=()")
    resp.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
    if settings.cookie_secure:
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return resp


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Workspace-Id", "Accept"],
)

for r in (auth.router, workspaces.router, conversations.router, tasks.router, analytics.router, memory.router, voice.router,
          approvals.router, business.router, trust.router, commands.router, calendar.router, automations.router, agents.router, calls.router):
    app.include_router(r, prefix="/api/v1")


@app.get("/health")
def health():
    return {"status": "ok", "service": "violet-api"}


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error path=%s", request.url.path)  # never log bodies, cookies, or authorization headers
    return JSONResponse({"detail": "Internal server error"}, status_code=500)
