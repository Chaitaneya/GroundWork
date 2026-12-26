"""A normal answer for an unexpected crash.

Starlette answers a crash outside the CORS layer. The browser then hides the
answer from the page, and the page can only say that the server didn't answer.
This sits inside the CORS layer, so people see that it's our fault, not theirs."""

import logging

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class CrashReply:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        started = False

        async def watch(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, watch)
        except Exception:
            if started:
                raise  # half an answer is out already
            logging.getLogger(__name__).exception("%s %s crashed", scope["method"], scope["path"])
            reply = JSONResponse({"detail": "Something went wrong on our side. Try again in a minute."}, status_code=500)
            await reply(scope, receive, send)
