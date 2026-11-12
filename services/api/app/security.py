"""Authentication primitives and bounded per-process abuse protection.

For multi-worker/production deployments, use a shared Redis-backed limiter. The
in-process limiter is deliberately bounded so arbitrary client IPs cannot grow
memory without limit.
"""
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import HTTPException, Request

from .config import get_settings

ALGO = "HS256"
TOKEN_ISSUER = "violet-api"
TOKEN_AUDIENCE = "violet-web"


def hash_password(pw: str) -> str:
    # bcrypt's default cost is 12; keep the byte limit enforced by the request schema.
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(pw: str, hashed: str | None) -> bool:
    if hashed is None:  # burn comparable time for unknown users
        bcrypt.checkpw(b"x", bcrypt.hashpw(b"y", bcrypt.gensalt(rounds=12)))
        return False
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("ascii"))
    except (ValueError, TypeError, UnicodeError):
        return False


def create_token(user_id: str, minutes: int | None = None, token_version: int = 0) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=s.access_token_minutes if minutes is None else minutes)
    return jwt.encode(
        {"sub": user_id, "ver": token_version, "iat": now, "exp": exp, "iss": TOKEN_ISSUER, "aud": TOKEN_AUDIENCE},
        s.secret_key,
        algorithm=ALGO,
    )


def decode_token(token: str) -> tuple[str, int]:
    try:
        payload = jwt.decode(
            token,
            get_settings().secret_key,
            algorithms=[ALGO],
            issuer=TOKEN_ISSUER,
            audience=TOKEN_AUDIENCE,
            options={"require": ["sub", "ver", "iat", "exp", "iss", "aud"]},
        )
        subject = payload["sub"]
        version = payload["ver"]
        if not isinstance(subject, str) or not subject or not isinstance(version, int) or version < 0:
            raise ValueError("invalid session claims")
        return subject, version
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        raise HTTPException(401, "Invalid or expired session")


# In-memory sliding window is a single-process fallback only. Use Redis for
# multiple workers/replicas. Locking keeps concurrent requests from racing.
_hits: dict[str, deque[float]] = defaultdict(deque)
_hits_lock = threading.Lock()
_MAX_RATE_KEYS = 10_000


def rate_limit(request: Request) -> None:
    limit = get_settings().rate_limit_per_minute
    host = request.client.host if request.client else "unknown"
    key = f"{request.url.path}:{host}"
    now = time.monotonic()
    with _hits_lock:
        # Periodically prune idle clients and cap key cardinality.
        if key not in _hits and len(_hits) >= _MAX_RATE_KEYS:
            cutoff = now - 60
            stale = [k for k, q in _hits.items() if not q or q[-1] <= cutoff]
            for stale_key in stale:
                _hits.pop(stale_key, None)
            if len(_hits) >= _MAX_RATE_KEYS:
                # Evict the oldest buckets rather than allowing unbounded key growth.
                oldest = sorted(_hits, key=lambda k: _hits[k][-1] if _hits[k] else 0)
                for stale_key in oldest[: max(1, _MAX_RATE_KEYS // 10)]:
                    _hits.pop(stale_key, None)
        q = _hits[key]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, "Too many requests; slow down")
        q.append(now)
