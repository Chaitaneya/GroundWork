"""Transactional email, through Resend or over SMTP.

Missing credentials = the email is logged instead of sent — same pattern as
an unset GEMINI_API_KEY or GOOGLE_CLIENT_ID elsewhere in this app. That
keeps the password-reset flow fully runnable in dev (the link shows up in
the server log) without requiring a real provider until you deploy.

Note this module is app.email; `from email.message import ...` below still
resolves to the standard library, since Python 3 imports are absolute and
this package is only ever reachable as app.email.
"""

import logging
import re
import smtplib
import socket
from email.message import EmailMessage

import httpx

from .config import settings

logger = logging.getLogger(__name__)


class _IPv4SMTP(smtplib.SMTP):
    """SMTP that dials IPv4 only.

    smtp.gmail.com publishes AAAA records, and hosts like Render run
    IPv4-only containers. Python tries IPv6 first, gets ENETUNREACH, and
    socket.create_connection re-raises exceptions[0] — the *first* failure —
    so the IPv6 error surfaces even when IPv4 would have connected. The
    result reads as "Network is unreachable" and looks exactly like the
    provider blocking outbound SMTP.

    Resolving A records ourselves removes the ambiguity. self._host keeps the
    hostname, so STARTTLS still gets the right SNI and certificate check.
    """

    def _get_socket(self, host, port, timeout):
        last: Exception | None = None
        for family, socktype, proto, _canon, addr in socket.getaddrinfo(
            host, port, socket.AF_INET, socket.SOCK_STREAM
        ):
            try:
                sock = socket.socket(family, socktype, proto)
                sock.settimeout(timeout)
                if self.source_address:
                    sock.bind(self.source_address)
                sock.connect(addr)
                return sock
            except OSError as exc:
                last = exc
                try:
                    sock.close()
                except Exception:
                    pass
        raise last if last is not None else OSError(f"no IPv4 address for {host}")


def _first_link(html: str) -> str | None:
    match = re.search(r'href="([^"]+)"', html)
    return match.group(1) if match else None


def _plain_text(html: str) -> str:
    """A readable text/plain alternative.

    Worth the few lines: HTML-only mail scores worse with spam filters, and
    a reset email that lands in spam is the same as one never sent.
    """
    text = re.sub(r"<br\s*/?>|</p>", "\n", html, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _log_instead(to: str, subject: str, html: str, why: str) -> None:
    """Log the email we would have sent, link first.

    warning, not info: this replaces the email entirely, so the developer
    has to actually see it — and WARNING still reaches stderr even when
    nothing has configured logging. The link is pulled out of the markup
    because hunting for an href inside a wall of logged HTML is exactly how
    this went unnoticed before.
    """
    link = _first_link(html)
    logger.warning(
        "%s — no email sent. Would have sent to %s: %r%s",
        why,
        to,
        subject,
        f"\n    link: {link}" if link else "",
    )


def _send_with_resend(to: str, subject: str, html: str) -> None:
    reply = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={"from": settings.mail_from, "to": [to], "subject": subject, "html": html, "text": _plain_text(html)},
        timeout=15,
    )
    if reply.is_error:
        # Their message says what to fix, such as a domain that isn't confirmed.
        raise RuntimeError(f"Resend said {reply.status_code}: {reply.text[:300]}")


def send_email(to: str, subject: str, html: str) -> None:
    if settings.resend_api_key and settings.mail_from:
        return _send_with_resend(to, subject, html)
    if not settings.smtp_user or not settings.smtp_password:
        _log_instead(to, subject, html, "no email service set up")
        return

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{settings.smtp_from_name} <{settings.smtp_user}>"
    message["To"] = to
    message.set_content(_plain_text(html))
    message.add_alternative(html, subtype="html")

    # Google shows App Passwords as four space-separated groups, and that's
    # how they get pasted into .env. The spaces aren't part of the secret,
    # and leaving them in fails auth for a reason nothing in the error
    # message points at.
    password = settings.smtp_password.replace(" ", "")

    with _IPv4SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
        server.starttls()
        server.login(settings.smtp_user, password)
        server.send_message(message)
