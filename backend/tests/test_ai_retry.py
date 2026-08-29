"""Gemini failure handling: a busy model and an exhausted key need
different responses, and neither should reach the user as a 500."""

import pytest

from app import ai


@pytest.fixture(autouse=True)
def _fast_retries(monkeypatch):
    monkeypatch.setattr(ai, "RETRY_BACKOFF_SECONDS", (0.0, 0.0))


def test_429_is_quota_not_overload():
    exc = Exception("429 RESOURCE_EXHAUSTED quota exceeded")
    assert ai._is_out_of_quota(exc)
    assert not ai._is_model_overloaded(exc)


def test_503_is_overload_not_quota():
    # The distinction that matters: a second API key cannot help here,
    # because every key queues for the same model.
    exc = Exception("503 UNAVAILABLE model overloaded")
    assert ai._is_model_overloaded(exc)
    assert not ai._is_out_of_quota(exc)


def test_unrelated_error_is_neither():
    exc = Exception("400 INVALID_ARGUMENT")
    assert not ai._is_out_of_quota(exc)
    assert not ai._is_model_overloaded(exc)


def test_persistent_503_retries_then_raises_overloaded():
    attempts = []

    def always_busy(_client):
        attempts.append(1)
        raise Exception("503 UNAVAILABLE model overloaded")

    with pytest.raises(ai.AIOverloadedError):
        ai.with_fallback(always_busy)
    assert len(attempts) == ai.SERVER_RETRIES + 1


def test_transient_503_succeeds_on_retry():
    attempts = []

    def busy_once(_client):
        attempts.append(1)
        if len(attempts) == 1:
            raise Exception("503 UNAVAILABLE")
        return "answer"

    assert ai.with_fallback(busy_once) == "answer"
    assert len(attempts) == 2


def test_non_retryable_error_is_not_retried():
    attempts = []

    def bad_request(_client):
        attempts.append(1)
        raise ValueError("400 INVALID_ARGUMENT")

    with pytest.raises(ValueError):
        ai.with_fallback(bad_request)
    assert len(attempts) == 1
