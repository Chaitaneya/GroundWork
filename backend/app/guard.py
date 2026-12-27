"""Turns away input that makes no sense, and says why in words.

Each of these used to crash the server: an id with thirty digits, a zero byte in
a name, half an emoji, a null where a name belongs, a name you already have. A
crash gives nothing away, but the person only read that something went wrong.
"""

import logging

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, model_validator
from sqlalchemy.exc import DataError, IntegrityError
from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger(__name__)

BIGGEST_ID = 2**31 - 1  # where Postgres stops counting
MB = 1024 * 1024
MAX_UPLOAD_BYTES = 25 * MB


def clean_text(text: str) -> str:
    """Postgres can't store a zero byte, and half a character isn't text. Both turn
    up in PDFs and in what people copy out of them."""
    return text.replace("\x00", "").encode("utf-8", "ignore").decode("utf-8")


def _clean(value):
    if isinstance(value, str):
        return clean_text(value)
    if isinstance(value, list):
        return [_clean(v) for v in value]
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    return value


class Body(BaseModel):
    """What a visitor sends us. Every request model builds on this one."""

    @model_validator(mode="before")
    @classmethod
    def _clean_first(cls, data):
        return _clean(data)


def sane_ids(request: Request) -> None:
    """Every {id} in our addresses is a number from the database."""
    for value in request.path_params.values():
        if str(value).isdigit() and int(value) > BIGGEST_ID:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "That doesn’t exist.")


# What the pages call these fields.
NAMES = {
    "display_name": "name", "new_password": "password", "content_md": "note", "front": "question", "back": "answer",
    "prompt": "question", "answer_text": "answer", "given_answer": "answer", "option_text": "option", "url": "link",
}


def in_words(exc: RequestValidationError) -> str:
    """The first problem as a sentence, because the pages show it as it is."""
    error = exc.errors()[0]
    field = next((x for x in reversed(error["loc"]) if isinstance(x, str) and x != "body"), "")
    name, kind, limits = NAMES.get(field, field.replace("_", " ")), error["type"], error.get("ctx") or {}
    if kind == "json_invalid" or not field:
        return "That request didn’t arrive in one piece. Try again."
    if kind == "missing" or limits.get("min_length") == 1 or error.get("input", "") is None:
        return f"Fill in the {name}."
    if field == "email":
        return "That doesn’t look like an email address."
    if kind == "string_too_short":
        return f"The {name} needs {limits['min_length']} characters or more."
    if kind == "string_too_long":
        return f"The {name} can have up to {limits['max_length']:,} characters."
    return f"Something is wrong with the {name}."


class Limits:
    """Stops a request that is too big before it fills the memory. Render's free
    machine has 512 MB for everybody. Also keeps private answers out of caches."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        upload = scope["path"].endswith("/documents")
        most = MAX_UPLOAD_BYTES + MB if upload else 2 * MB
        why = "This file is larger than 25 MB." if upload else "That’s more text than we can take at once."
        got = 0

        async def counted() -> Message:
            nonlocal got
            message = await receive()
            got += len(message.get("body", b""))
            if got > most:  # somebody left out the length, or lied about it
                raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, why)
            return message

        async def private(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("Cache-Control", "no-store")
                headers.setdefault("X-Content-Type-Options", "nosniff")
            await send(message)

        length = dict(scope["headers"]).get(b"content-length", b"0")
        if length.isdigit() and int(length) > most:
            return await JSONResponse({"detail": why}, status.HTTP_413_CONTENT_TOO_LARGE)(scope, receive, private)
        await self.app(scope, counted, private)


def install(app: FastAPI) -> None:
    def answer(code: int, detail: str) -> JSONResponse:
        return JSONResponse({"detail": detail}, code)

    @app.exception_handler(RequestValidationError)
    async def _invalid(_: Request, exc: RequestValidationError):
        return answer(status.HTTP_422_UNPROCESSABLE_CONTENT, in_words(exc))

    @app.exception_handler(IntegrityError)
    async def _clash(request: Request, exc: IntegrityError):
        # Two clicks at the same moment can both pass our own check.
        logger.warning("%s %s: %s", request.method, request.url.path, type(exc.orig).__name__)
        return answer(status.HTTP_409_CONFLICT, "You already have one with that name, or it’s gone. Reload the page and look again.")

    @app.exception_handler(DataError)
    @app.exception_handler(RecursionError)
    async def _nonsense(request: Request, exc: Exception):
        logger.warning("%s %s: %s", request.method, request.url.path, type(exc).__name__)
        return answer(status.HTTP_400_BAD_REQUEST, "We can’t read that request.")
