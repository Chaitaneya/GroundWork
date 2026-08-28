import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import delete, select

from ..config import settings
from ..deps import CurrentUser, DbSession
from ..email import send_email
from ..models import PasswordResetToken, User
from ..ratelimit import limiter
from ..schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    GoogleLoginRequest,
    ProfileUpdate,
    RegisterRequest,
    ResetPasswordRequest,
    Token,
    UserOut,
)
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

logger = logging.getLogger(__name__)

RESET_TOKEN_TTL_MINUTES = 30


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("3/hour")
def register(request: Request, body: RegisterRequest, db: DbSession):
    # This 409 does tell a caller that an address is registered, unlike login
    # and forgot-password, which are deliberately vague. That's a deliberate
    # trade: hiding it means the signup form can't say "that email is taken",
    # which costs every honest user far more than it costs an attacker.
    #
    # So the leak is rate-limited rather than removed — 3/hour per IP makes
    # enumerating a user list impractically slow. Eliminating it properly
    # needs verified signup (identical response either way, and the real
    # answer sent by email), which is a feature, not a patch. Worth doing if
    # this ever stores anything sensitive.
    exists = db.scalar(select(User).where(User.email == body.email))
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email is already registered")
    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    db.commit()
    return user


@router.post("/login", response_model=Token)
@limiter.limit("10/minute")
def login(request: Request, form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
    # OAuth2 password form calls the field "username"; ours is the email.
    user = db.scalar(select(User).where(User.email == form.username))
    # Same error whether the email is unknown or the password is wrong —
    # never reveal which emails have accounts.
    if user is None or user.password_hash is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    if not verify_password(form.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    return Token(access_token=create_access_token(user.id))


@router.post("/google", response_model=Token)
@limiter.limit("10/minute")
def google_login(request: Request, body: GoogleLoginRequest, db: DbSession):
    if not settings.google_client_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Google sign-in isn't configured yet — use email and password.",
        )
    from google.auth.transport import requests as g_requests
    from google.oauth2 import id_token

    try:
        info = id_token.verify_oauth2_token(
            body.credential, g_requests.Request(), settings.google_client_id
        )
    except Exception:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google sign-in failed")

    email = info.get("email")
    if not email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google sign-in failed")

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email,
            password_hash=None,
            auth_provider="google",
            display_name=(info.get("name") or email.split("@")[0])[:100],
        )
        db.add(user)
        db.commit()
    return Token(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut)
def update_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession):
    user.display_name = body.display_name
    db.commit()
    return user


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(body: ChangePasswordRequest, user: CurrentUser, db: DbSession):
    if user.password_hash is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This account uses Google sign-in — there's no password to change."
        )
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Current password is incorrect")
    user.password_hash = hash_password(body.new_password)
    db.commit()


def _send_or_log(to: str, subject: str, html: str) -> None:
    """Send, but never let a provider outage fail the request.

    This endpoint must answer 204 no matter what — it deliberately reveals
    nothing about whether an account exists, and an exception escaping here
    would 500. Worse, Starlette drops CORS headers on an unhandled
    exception, so the browser reports that 500 as a CORS error and sends
    you chasing the wrong bug entirely.
    """
    try:
        send_email(to, subject, html)
    except Exception:
        logger.exception("Password-reset email to %s failed to send", to)


@router.post("/forgot-password", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("3/hour")
def forgot_password(request: Request, body: ForgotPasswordRequest, db: DbSession):
    # Same response either way — whether the email exists, and if it does,
    # which auth method it uses, is never revealed to the caller.
    user = db.scalar(select(User).where(User.email == body.email))
    if user is None:
        return
    if user.password_hash is None:
        _send_or_log(
            user.email,
            "Sign in to GroundWork",
            "<p>This account uses Google sign-in, so there's no password to reset — "
            'use the "Continue with Google" button on the sign-in page instead.</p>',
        )
        return
    # Any earlier outstanding link becomes invalid the moment a new one is
    # requested — only the most recent reset attempt should ever work.
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    raw_token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_TTL_MINUTES),
        )
    )
    db.commit()
    reset_link = f"{settings.frontend_url}/reset-password?token={raw_token}"
    _send_or_log(
        user.email,
        "Reset your GroundWork password",
        f"<p>Click below to choose a new password. This link expires in "
        f"{RESET_TOKEN_TTL_MINUTES} minutes.</p>"
        f'<p><a href="{reset_link}">{reset_link}</a></p>'
        f"<p>If you didn't request this, you can safely ignore this email.</p>",
    )


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("10/hour")
def reset_password(request: Request, body: ResetPasswordRequest, db: DbSession):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    if row is None or row.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired.")
    user = db.get(User, row.user_id)
    user.password_hash = hash_password(body.new_password)
    # Invalidate every outstanding token for this user, not just the one
    # used — a leaked older link shouldn't still work after a reset.
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    db.commit()


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(user: CurrentUser, db: DbSession):
    # Every child table's FK is ondelete="CASCADE" (subjects -> ... -> everything
    # the user owns), so one delete here removes the whole tree at the DB level.
    db.delete(user)
    db.commit()
