import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from limits import parse
from sqlalchemy import delete, func, select

from ..config import settings
from ..deps import CurrentUser, DbSession
from ..email import send_email
from ..guard import clean_text
from ..models import PasswordResetToken, User
from ..ratelimit import client_ip, limiter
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


MAX_PASSWORD = 128  # as in the sign-up form
# So nobody can fill someone else's inbox from many networks.
ONE_MAILBOX = parse("5/hour")


@lru_cache
def _nobodys_password() -> str:
    return hash_password(secrets.token_hex())


def find_user(db: DbSession, email: str) -> User | None:
    """Sam@Gmail.com and sam@gmail.com are one mailbox, so they're one account.
    An exact match wins, for accounts made before we compared this way."""
    return db.scalar(
        select(User)
        .where(func.lower(User.email) == email.strip().lower())
        .order_by((User.email == email).desc(), User.id)
        .limit(1)
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("3/hour", key_func=client_ip)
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
    if find_user(db, body.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "This email has an account already. Sign in, or reset its password.")
    user = User(
        email=body.email.lower(),
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    db.commit()
    return user


@router.post("/login", response_model=Token)
@limiter.limit("10/minute", key_func=client_ip)
def login(request: Request, form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
    # OAuth2 password form calls the field "username"; ours is the email.
    user = find_user(db, clean_text(form.username))
    # Same error whether the email is unknown or the password is wrong —
    # never reveal which emails have accounts. The time it takes would tell too:
    # checking a password is slow on purpose. So we check one either way.
    known = user.password_hash if user else None
    right = verify_password(form.password[:MAX_PASSWORD], known or _nobodys_password())
    if user is None or known is None or not right:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That email and password don’t match. Check both, or reset the password.")
    return Token(access_token=create_access_token(user.id, user.password_hash))


def _google_runs_mailbox(info: dict) -> bool:
    """Can Google vouch for the address itself?

    Only for Gmail and Workspace addresses. A Google account can also be built
    on, say, an Outlook address, and that mailbox may have a new owner by now.
    developers.google.com/identity/gsi/web/guides/verify-google-id-token
    """
    return info["email"].lower().endswith("@gmail.com") or bool(info.get("hd"))


@router.post("/google", response_model=Token)
@limiter.limit("10/minute", key_func=client_ip)
def google_login(
    request: Request, body: GoogleLoginRequest, background_tasks: BackgroundTasks, db: DbSession
):
    if not settings.google_client_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Google sign-in isn’t set up here. Use your email and password.",
        )
    from google.auth.transport import requests as g_requests
    from google.oauth2 import id_token

    try:
        info = id_token.verify_oauth2_token(
            body.credential, g_requests.Request(), settings.google_client_id
        )
    except Exception:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google couldn’t confirm that it’s you. Try again, or use your email and password.")

    email = info.get("email")
    if not email or info.get("email_verified") is not True:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google couldn’t confirm that it’s you. Try again, or use your email and password.")

    user = find_user(db, email)
    if user is None:
        user = User(
            email=email.lower(),
            password_hash=None,
            auth_provider="google",
            display_name=(info.get("name") or email.split("@")[0])[:100],
        )
        db.add(user)
        db.commit()
    elif user.password_hash is not None and user.auth_provider != "google":
        # Signing up never proves you own an address. So this password may
        # belong to someone who typed in an address that isn't theirs, hoping
        # its owner would turn up one day and upload files next to them.
        # Google has now told us who the owner is. They keep the account, the
        # old password goes, and so does every session opened with it. If the
        # owner adds a password in Settings after this, it stays.
        if not _google_runs_mailbox(info):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "This address already has an account with a password. Sign in with the password.",
            )
        user.password_hash = None
        user.auth_provider = "google"
        db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
        db.commit()
        background_tasks.add_task(
            _send_or_log,
            user.email,
            "You now sign in to GroundWork with Google",
            "<p>You signed in to GroundWork with Google, so we turned off the old password for this "
            "address. Use the Google button, or add a new password in Settings.</p>"
            "<p>If you never made this account with a password, somebody else signed up with your address. "
            "Look through what’s in it, or delete the account in Settings.</p>",
        )
    return Token(access_token=create_access_token(user.id, user.password_hash))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut)
def update_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession):
    user.display_name = body.display_name
    db.commit()
    return user


@router.post("/change-password", response_model=Token)
@limiter.limit("10/hour")
def change_password(
    request: Request, body: ChangePasswordRequest, user: CurrentUser, background_tasks: BackgroundTasks, db: DbSession
):
    if user.password_hash is None:
        # Only Google sign-in leaves an account without one, so this is the
        # owner of the address. Tell them by email all the same.
        background_tasks.add_task(
            _send_or_log,
            user.email,
            "Your GroundWork account has a password now",
            "<p>Somebody signed in to your GroundWork account and added a password. Google still works too.</p>"
            "<p>If that wasn’t you, sign in with Google and change the password in Settings.</p>",
        )
    elif not verify_password(body.current_password, user.password_hash):
        # 400, not 401: the token is fine, and a 401 tells the app to sign out.
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That’s not your current password.")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    # Every older token just stopped working, on every device. Hand this one a
    # new token so the person who made the change stays signed in.
    return Token(access_token=create_access_token(user.id, user.password_hash))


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
@limiter.limit("3/hour", key_func=client_ip)
def forgot_password(
    request: Request, body: ForgotPasswordRequest, background_tasks: BackgroundTasks, db: DbSession
):
    # Same response either way: whether the address has an account, and how it
    # signs in, is never revealed. The mail goes out after the reply, or the
    # wait would give it away.
    user = find_user(db, body.email)
    if user is None or not limiter.limiter.hit(ONE_MAILBOX, "reset", user.email):
        return
    if user.password_hash is None:
        background_tasks.add_task(
            _send_or_log,
            user.email,
            "Sign in to GroundWork",
            "<p>You sign in to GroundWork with Google, so there’s no password to reset. "
            "Use the Google button on the sign-in page.</p>",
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
    # After the #, so the browser never sends it. A token in the query string
    # would sit in the web host's request logs.
    reset_link = f"{settings.frontend_url}/reset-password#token={raw_token}"
    background_tasks.add_task(
        _send_or_log,
        user.email,
        "Reset your GroundWork password",
        f"<p>Click below to choose a new password. This link expires in "
        f"{RESET_TOKEN_TTL_MINUTES} minutes.</p>"
        f'<p><a href="{reset_link}">{reset_link}</a></p>'
        f"<p>If you didn't request this, you can safely ignore this email.</p>",
    )


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("10/hour", key_func=client_ip)
def reset_password(request: Request, body: ResetPasswordRequest, db: DbSession):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    if row is None or row.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This link was used already, or it’s too old. Ask for a new one.")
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
