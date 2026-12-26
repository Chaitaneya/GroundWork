"""How emails leave. Nothing here sends one."""

import logging

import httpx
import pytest

from app import email
from app.config import settings

LINK = '<p>Click below.</p><p><a href="https://example.com/reset-password#token=abc">link</a></p>'


@pytest.fixture
def posts(monkeypatch):
    calls = []

    def post(url, **kwargs):
        calls.append((url, kwargs))
        return httpx.Response(calls_status[0], text='{"message": "The example.com domain is not verified"}')

    calls_status = [200]
    monkeypatch.setattr(email.httpx, "post", post)
    monkeypatch.setattr(settings, "resend_api_key", "re_pretend")
    monkeypatch.setattr(settings, "mail_from", "GroundWork <hello@example.com>")
    monkeypatch.setattr(settings, "smtp_user", "")
    return calls, calls_status


def test_resend_gets_the_whole_email_with_a_plain_text_copy(posts):
    calls, _ = posts
    email.send_email("sam@example.org", "Reset your password", LINK)
    [(url, request)] = calls
    assert url == "https://api.resend.com/emails"
    assert request["headers"] == {"Authorization": "Bearer re_pretend"}
    assert request["json"]["from"] == "GroundWork <hello@example.com>"
    assert request["json"]["to"] == ["sam@example.org"]
    assert "#token=abc" in request["json"]["html"]
    assert "<" not in request["json"]["text"]


def test_a_refusal_says_why(posts):
    posts[1][0] = 403
    with pytest.raises(RuntimeError, match="domain is not verified"):
        email.send_email("sam@example.org", "Reset your password", LINK)


def test_without_a_sender_address_it_does_not_try(posts, monkeypatch, caplog):
    monkeypatch.setattr(settings, "mail_from", "")
    with caplog.at_level(logging.WARNING):
        email.send_email("sam@example.org", "Reset your password", LINK)
    assert posts[0] == []
    assert "#token=abc" in caplog.text
