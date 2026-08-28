"""Transactional email via Brevo's HTTP API.

Missing credentials = the email is logged instead of sent — same pattern as
an unset GEMINI_API_KEY or GOOGLE_CLIENT_ID elsewhere in this app. That
keeps the password-reset flow fully runnable in dev (the link shows up in
the server log) without requiring a real provider until you deploy.
"""

import logging
import re

import httpx

from .config import settings

logger = logging.getLogger(__name__)

BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email"


def _log_instead(to: str, subject: str, html: str, why: str) -> None:
    """Log the email we would have sent, link first.

    warning, not info: this replaces the email entirely, so the developer
    has to actually see it — and WARNING still reaches stderr even when
    nothing has configured logging. The link is pulled out of the markup
    because hunting for an href inside a wall of logged HTML is exactly how
    this went unnoticed before.
    """
    link = re.search(r'href="([^"]+)"', html)
    logger.warning(
        "%s — no email sent. Would have sent to %s: %r%s",
        why,
        to,
        subject,
        f"\n    link: {link.group(1)}" if link else "",
    )


def send_email(to: str, subject: str, html: str) -> None:
    if not settings.brevo_api_key:
        _log_instead(to, subject, html, "BREVO_API_KEY is unset")
        return
    if not settings.brevo_from_email:
        # A key without a sender is a misconfiguration, not a dev default —
        # Brevo rejects any send whose sender isn't a verified address, so
        # say so plainly rather than letting it fail per-request.
        _log_instead(to, subject, html, "BREVO_FROM_EMAIL is unset")
        return
    response = httpx.post(
        BREVO_ENDPOINT,
        headers={"api-key": settings.brevo_api_key, "content-type": "application/json"},
        json={
            "sender": {"name": settings.brevo_from_name, "email": settings.brevo_from_email},
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": html,
        },
        timeout=10,
    )
    response.raise_for_status()
