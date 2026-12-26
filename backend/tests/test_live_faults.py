"""Two faults that only showed on the live site, on 27 December 2026."""

import http.server
import json
import threading

import pytest
from fastapi.testclient import TestClient

from app import ai
from app.config import settings
from app.main import app


@pytest.fixture
def google(monkeypatch):
    """A small server in Google's place. It notes the address of each call."""
    calls: list[str] = []

    class Stand(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            calls.append(self.path)
            self.rfile.read(int(self.headers.get("content-length", 0)))
            text = json.dumps({"answer": "Four credits.", "source_chunk_ids": [1]})
            body = json.dumps({"candidates": [{"content": {"role": "model", "parts": [{"text": text}]}}]}).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Stand)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setattr(settings, "gemini_api_key", "pretend")
    monkeypatch.setattr(ai, "_client", None)
    yield calls
    server.shutdown()


def test_asks_google_where_our_model_name_exists(google):
    """The other AI tests replace the whole client, so they can't see a wrong
    address. This one goes through Google's library, whatever version is installed."""
    reply = ai.generate_structured("How many credits?", ai.ChatReply)
    assert reply.answer == "Four credits."
    assert google == [f"/v1beta/models/{settings.gemini_model}:generateContent"]


def test_a_crash_reaches_the_page_as_an_error():
    def boom():
        raise RuntimeError("secret detail")

    app.add_api_route("/api/test-boom", boom)
    try:
        origin = settings.cors_origins[0]
        res = TestClient(app, raise_server_exceptions=False).get("/api/test-boom", headers={"Origin": origin})
    finally:
        app.router.routes.pop()
    assert res.status_code == 500
    assert res.headers["access-control-allow-origin"] == origin
    assert res.json() == {"detail": "Something went wrong on our side. Try again in a minute."}
