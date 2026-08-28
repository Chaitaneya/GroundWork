"""Transactional email via Resend's HTTP API.

Empty RESEND_API_KEY = the email is logged instead of sent — same pattern
as an unset GEMINI_API_KEY or GOOGLE_CLIENT_ID elsewhere in this app. That
keeps the password-reset flow fully runnable in dev (the link shows up in
the server log) without requiring a real provider until you deploy.
"""

import logging
import re

import httpx

from .config import settings

logger = logging.getLogger(__name__)


def send_email(to: str, subject: str, html: str) -> None:
    if not settings.resend_api_key:
        # warning, not info: this is the dev fallback the developer has to
        # actually see (it replaces the email entirely), and WARNING reaches
        # stderr even if nothing has configured logging. The link is pulled
        # out of the markup because hunting for an href inside a wall of
        # logged HTML is exactly why this went unnoticed before.
        link = re.search(r'href="([^"]+)"', html)
        logger.warning(
            "RESEND_API_KEY is unset — no email sent. Would have sent to %s: %r%s",
            to,
            subject,
            f"\n    link: {link.group(1)}" if link else "",
        )
        return
    response = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={"from": settings.resend_from_email, "to": [to], "subject": subject, "html": html},
        timeout=10,
    )
    response.raise_for_status()
