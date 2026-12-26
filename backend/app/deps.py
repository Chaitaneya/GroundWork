import hmac
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .security import decode_access_token, password_mark

# tokenUrl tells the interactive /docs page where to POST credentials,
# which is what makes its "Authorize" button work.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)], db: DbSession
) -> User:
    """Dependency: turn the Authorization: Bearer header into a User row.

    Any endpoint that depends on this is automatically login-only.
    """
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        claims = decode_access_token(token)
    except jwt.InvalidTokenError:
        raise credentials_error
    user = db.get(User, claims.user_id)
    if user is None:
        raise credentials_error
    # Issued under an older password? Then it's over. See password_mark().
    if not hmac.compare_digest(claims.password_mark, password_mark(user.password_hash)):
        raise credentials_error
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
