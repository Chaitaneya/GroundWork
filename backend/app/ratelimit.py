"""Rate limiting via slowapi.

In-memory storage: fine for this app's single-instance deployment. It would
need a shared backend (Redis) if this ever ran multiple worker processes,
since each process would keep its own counters.

Signed-in requests count against the person, so a limit on AI generation or
chat follows them across devices. Sign-in, sign-up and password routes count
against the network instead, and say so with key_func=client_ip. Otherwise
anyone could dodge the login limit by attaching a token from a spare account.
"""

import ipaddress
import os

import jwt
from fastapi import HTTPException, Request, status
from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address

from .security import decode_access_token


def client_ip(request: Request) -> str:
    """The caller's address, from a place the caller can't write to.

    On Render, uvicorn believes the first entry of X-Forwarded-For. Cloudflare,
    in front of it, adds to that header and keeps whatever the caller sent. So
    a made-up address in every request used to mean no limit at all.
    CF-Connecting-IP is safe there: Cloudflare sets it and turns away requests
    that bring their own (render.com/articles/host-pocketbase-on-render).
    Anywhere else nobody guards that header, so it only counts on Render,
    which sets RENDER=true.
    """
    address = None
    if os.getenv("RENDER") == "true":
        address = request.headers.get("cf-connecting-ip")
    address = address or get_remote_address(request)
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    # Some servers write an IPv4 address the IPv6 way, as ::ffff:203.0.113.9.
    ip = getattr(ip, "ipv4_mapped", None) or ip
    # One home gets a whole /64 of IPv6 addresses, so count them as one.
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 else str(ip)


def rate_limit_key(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        try:
            return f"user:{decode_access_token(auth[7:]).user_id}"
        except jwt.InvalidTokenError:
            pass
    return client_ip(request)


# key_style="endpoint": count calls to a function. The default counts calls to
# a URL, and /topics/1, /topics/01 and /topics/001 are three URLs for one
# topic, each with a fresh allowance.
limiter = Limiter(key_func=rate_limit_key, key_style="endpoint")

_EVERYTHING = parse("200/minute")


def overall_limit(request: Request) -> None:
    """The safety net for every route, generous enough that no normal use
    ever meets it. A dependency on the whole app, because slowapi's own
    default limits don't see routes that come from an included router."""
    if not limiter.limiter.hit(_EVERYTHING, "everything", rate_limit_key(request)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "That’s a lot of requests in a minute. Wait a moment and try again.")
