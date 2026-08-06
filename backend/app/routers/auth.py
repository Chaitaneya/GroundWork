from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from ..config import settings
from ..deps import CurrentUser, DbSession
from ..models import User
from ..schemas import (
    ChangePasswordRequest,
    GoogleLoginRequest,
    ProfileUpdate,
    RegisterRequest,
    Token,
    UserOut,
)
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: DbSession):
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
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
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
def google_login(body: GoogleLoginRequest, db: DbSession):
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


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(user: CurrentUser, db: DbSession):
    # Every child table's FK is ondelete="CASCADE" (subjects -> ... -> everything
    # the user owns), so one delete here removes the whole tree at the DB level.
    db.delete(user)
    db.commit()
