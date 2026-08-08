"""Rate limiting via slowapi.

In-memory storage — fine for this app's single-instance deployment; would
need a shared backend (Redis) if this ever ran multiple worker processes,
since each process would keep its own counters.

Keys by the authenticated user's id when there's a valid bearer token, so
per-user limits (AI generation, chat) track a person across devices/IPs
rather than a network. Falls back to IP for logged-out endpoints (login,
register, forgot-password), where there's no user yet to key by.
"""

import jwt
from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from .security import decode_access_token


def rate_limit_key(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        try:
            return f"user:{decode_access_token(auth[7:])}"
        except jwt.InvalidTokenError:
            pass
    return get_remote_address(request)


# default_limits is the safety net for every route, including ones below
# that never get an explicit @limiter.limit(...) — generous enough that no
# normal usage pattern should ever hit it.
limiter = Limiter(key_func=rate_limit_key, default_limits=["200/minute"])
