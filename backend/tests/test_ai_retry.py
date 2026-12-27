"""Google is slow, busy, out of quota or has dropped a model. Who answers then?

These go through Google's real library and talk to a small server on this
computer, so they also notice when that library changes."""

import http.server
import json
import threading
import time

import pytest
from google.genai import errors

from app import ai
from app.config import settings

FIRST, BACKUP = "first-model", "backup-model"
ANSWER = {"answer": "Four credits.", "source_chunk_ids": [1]}


@pytest.fixture
def google(monkeypatch):
    """`google.does[model]` or `google.does[model, key]` says what happens to a
    request: a status, "slow" or "broken". Everything else gets the answer."""

    class Google:
        does: dict = {}
        calls: list = []
        requests: list = []

    state = Google()
    state.does, state.calls, state.requests = {}, [], []

    class Stand(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            model, key = self.path.split("/models/")[1].split(":")[0], self.headers["x-goog-api-key"]
            state.calls.append((model, key))
            state.requests.append((self.path, dict(self.headers), body))
            what = state.does.get((model, key), state.does.get(model, "answers"))
            if what == "slow":
                time.sleep(0.6)
            text = json.dumps(ANSWER)[:20] if what == "broken" else json.dumps(ANSWER)
            reply = {"candidates": [{"content": {"role": "model", "parts": [{"text": text}]}}]}
            if isinstance(what, tuple):
                reply = {"error": {"code": what[0], "message": what[1], "status": "NO"}}
            data = json.dumps(reply).encode()
            try:
                self.send_response(what[0] if isinstance(what, tuple) else 200)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except OSError:
                pass  # they stopped waiting

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Stand)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setattr(settings, "gemini_api_key", "key-1")
    monkeypatch.setattr(settings, "gemini_api_key_fallback", "key-2")
    monkeypatch.setattr(settings, "gemini_model", FIRST)
    monkeypatch.setattr(settings, "gemini_model_backup", BACKUP)
    monkeypatch.setattr(ai, "_clients", {})
    monkeypatch.setattr(ai, "PAUSES", (0.0, 0.0, 0.0))
    monkeypatch.setattr(ai, "QUICK", (0.3, 3_000))
    yield state
    server.shutdown()


def ask():
    return ai.generate_structured("How many credits?", ai.ChatReply, quick=True).answer


def test_a_good_day_takes_one_request(google):
    assert ask() == "Four credits."
    [(path, headers, body)] = google.requests
    assert path == f"/v1beta/models/{FIRST}:generateContent"
    config = body["generationConfig"]
    assert list(config["thinkingConfig"].values()) == ["MINIMAL"]
    assert config["maxOutputTokens"] == 3_000
    assert "temperature" not in config
    assert headers["X-Server-Timeout"] == "1"


@pytest.mark.parametrize("what", ["slow", "broken", (503, "overloaded"), (504, "deadline"), (404, "gone"), (400, "Thinking level is not supported")])
def test_the_backup_model_steps_in(google, what):
    google.does = {FIRST: what}
    assert ask() == "Four credits."
    # The other key would have met the same trouble.
    assert google.calls == [(FIRST, "key-1"), (BACKUP, "key-1")]


def test_a_quota_belongs_to_a_key(google):
    google.does = {(FIRST, "key-1"): (429, "quota")}
    assert ask() == "Four credits."
    assert google.calls == [(FIRST, "key-1"), (FIRST, "key-2")]


def test_a_busy_google_gets_three_rounds(google):
    google.does = {FIRST: (503, "overloaded"), BACKUP: (503, "overloaded")}
    with pytest.raises(ai.AIOverloadedError):
        ask()
    assert len(google.calls) == 6


@pytest.mark.parametrize("what", ["slow", (429, "quota")])
def test_nobody_waits_twice_for_nothing(google, what):
    google.does = {FIRST: what, BACKUP: what}
    started = time.monotonic()
    with pytest.raises(ai.AIOverloadedError):
        ask()
    assert time.monotonic() - started < 1.5
    assert len(google.calls) == (2 if what == "slow" else 4)


def test_our_own_mistake_is_not_repeated(google):
    google.does = {FIRST: (400, "bad request")}
    with pytest.raises(errors.ClientError):
        ask()
    assert len(google.calls) == 1


def test_without_a_key_it_says_so(google, monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key_fallback", "")
    with pytest.raises(ai.AIConfigError):
        ask()
