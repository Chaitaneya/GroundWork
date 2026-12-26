import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import NamedTuple

import jwt
from pwdlib import PasswordHash

from .config import settings

# argon2id — current best practice for password hashing. Slow on purpose:
# each verification costs real CPU, which is what makes brute-force expensive.
_hasher = PasswordHash.recommended()

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _hasher.verify(password, password_hash)


def password_mark(password_hash: str | None) -> str:
    """A stamp that changes when the password does.

    Every token carries the mark of the password it was issued under. Change
    the password and older tokens stop matching, so an intruder who already
    signed in is signed out too. Keyed with the secret, so the mark says
    nothing about the hash.
    """
    return hmac.new(
        settings.secret_key.encode(), (password_hash or "").encode(), hashlib.sha256
    ).hexdigest()[:16]


class TokenClaims(NamedTuple):
    user_id: int
    password_mark: str


def create_access_token(user_id: int, password_hash: str | None) -> str:
    expires = datetime.now(timezone.utc) + timedelta(
        minutes=settings.access_token_expire_minutes
    )
    # "sub" (subject) = who this token belongs to; "exp" is enforced by decode.
    payload = {"sub": str(user_id), "pw": password_mark(password_hash), "exp": expires}
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_access_token(token: str) -> TokenClaims:
    """Return who a valid token belongs to, and its password mark.

    Raises jwt.InvalidTokenError for anything wrong: bad signature, expired,
    malformed. Callers translate that into HTTP 401.
    """
    payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    return TokenClaims(int(payload["sub"]), payload.get("pw", ""))
