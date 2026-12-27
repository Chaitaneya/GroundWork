import os

from pydantic_settings import BaseSettings, SettingsConfigDict

# Fine on your own computer. Anywhere else it's a public key, because this file
# is public: anyone could sign themselves in as anyone.
DEV_SECRET = "dev-only-insecure-secret"


class Settings(BaseSettings):
    """App configuration, loaded from environment variables / backend/.env.

    pydantic-settings matches env vars to fields case-insensitively:
    DATABASE_URL in .env fills `database_url` here.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""

    # Serves /docs, /redoc and /openapi.json. Off by default so a deploy that
    # simply doesn't set it can't expose the full interactive API surface —
    # every endpoint, schema and example — to anyone who guesses the URL.
    # Local dev turns it on via .env; see .env.example.
    enable_docs: bool = False
    # Vite claims 5173, but falls forward to 5174/5175 when an earlier dev
    # server (or a suspended one) still holds the port — and the browser then
    # calls from an origin the API doesn't allow, so the CORS preflight is
    # rejected with a 400 and the UI just says "could not reach the server".
    # Allowing the fallback ports costs nothing: production overrides this
    # entirely via the CORS_ORIGINS env var.
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5173",
    ]

    # Signs JWTs. Anyone holding this key can mint valid logins.
    secret_key: str = DEV_SECRET
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # Gemini (Phase 4). Empty key = AI features cleanly disabled.
    gemini_api_key: str = ""
    # Optional second key: used automatically when the primary hits
    # rate limits / quota (429, 503, RESOURCE_EXHAUSTED).
    gemini_api_key_fallback: str = ""
    # Exact names. "gemini-flash-latest" moves to a newer model by itself, and in
    # December 2026 that was one that thinks first: questions hung for minutes.
    # The backup steps in when the first is slow, busy or gone. Both are free. On
    # 27 December, 10 cards took them 4 and 2 seconds, and gemini-3.6-flash 62.
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_model_backup: str = "gemini-3.1-flash-lite"
    embedding_model: str = "gemini-embedding-001"
    embedding_dim: int = 768  # changing this means re-embedding every chunk

    # Google "Continue with Google" sign-in. Empty = the feature is cleanly
    # disabled server-side (same pattern as gemini_api_key above).
    google_client_id: str = ""

    # How much one account can upload in total. The files sit in the database,
    # and Neon's free plan holds 1 GB.
    account_storage_mb: int = 250

    # Where password-reset links point. The deployed frontend origin in
    # production; Vite's dev server locally.
    frontend_url: str = "http://localhost:5173"

    # Emails (password reset). With neither of the two ways below, the email is
    # logged instead of sent, so the reset flow still works in development.
    #
    # 1. Resend, over HTTPS. Works everywhere, also on Render, whose free plan
    #    blocks SMTP. Needs a domain of your own, confirmed at resend.com, and an
    #    address on it: MAIL_FROM="GroundWork <hello@example.com>"
    resend_api_key: str = ""
    mail_from: str = ""

    # 2. SMTP, for example your own Gmail. No domain needed. Services like Resend
    #    can't send as @gmail.com, because Gmail's rules (DMARC) reject that.
    #
    # smtp_password must be a Google App Password (needs 2-Step Verification
    # on the account), never the account password itself.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_name: str = "GroundWork"

    # YouTube transcript fetches from a cloud host's shared IP get blocked by
    # YouTube outright (IpBlocked) — they don't get blocked from a residential
    # IP like a laptop's. Empty = fetch directly (works in local dev); set
    # both to route through Webshare's rotating residential proxies, the
    # youtube-transcript-api maintainer's own documented fix for this exact
    # problem on hosts like Render/Heroku/AWS.
    webshare_proxy_username: str = ""
    webshare_proxy_password: str = ""


def check_secret(s: Settings) -> None:
    """Refuse to go live on the key everyone can read. Render sets RENDER=true,
    and any other live copy has to set CORS_ORIGINS to work at all."""
    live = os.getenv("RENDER") == "true" or os.getenv("CORS_ORIGINS")
    if live and s.secret_key in ("", DEV_SECRET):
        raise RuntimeError("Set SECRET_KEY to a random value first: python3 -c 'import secrets; print(secrets.token_hex(32))'")


settings = Settings()
check_secret(settings)
