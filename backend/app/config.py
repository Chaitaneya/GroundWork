from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App configuration, loaded from environment variables / backend/.env.

    pydantic-settings matches env vars to fields case-insensitively:
    DATABASE_URL in .env fills `database_url` here.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""
    cors_origins: list[str] = ["http://localhost:5173"]

    # Signs JWTs — anyone holding this key can mint valid logins.
    secret_key: str = "dev-only-insecure-secret"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # Gemini (Phase 4). Empty key = AI features cleanly disabled.
    gemini_api_key: str = ""
    # Optional second key: used automatically when the primary hits
    # rate limits / quota (429, 503, RESOURCE_EXHAUSTED).
    gemini_api_key_fallback: str = ""
    # "-latest" alias: tracks the current flash model so retired model names
    # (like gemini-2.5-flash, which broke us once) can't strand the app.
    gemini_model: str = "gemini-flash-latest"
    embedding_model: str = "gemini-embedding-001"
    embedding_dim: int = 768  # changing this means re-embedding every chunk

    # Google "Continue with Google" sign-in. Empty = the feature is cleanly
    # disabled server-side (same pattern as gemini_api_key above).
    google_client_id: str = ""

    # Where password-reset links point. The deployed frontend origin in
    # production; Vite's dev server locally.
    frontend_url: str = "http://localhost:5173"

    # Resend (transactional email — password reset). Empty key = the email
    # is logged instead of sent, same pattern as gemini_api_key above; lets
    # the reset flow work end-to-end in dev without a real provider.
    resend_api_key: str = ""
    resend_from_email: str = "onboarding@resend.dev"

    # YouTube transcript fetches from a cloud host's shared IP get blocked by
    # YouTube outright (IpBlocked) — they don't get blocked from a residential
    # IP like a laptop's. Empty = fetch directly (works in local dev); set
    # both to route through Webshare's rotating residential proxies, the
    # youtube-transcript-api maintainer's own documented fix for this exact
    # problem on hosts like Render/Heroku/AWS.
    webshare_proxy_username: str = ""
    webshare_proxy_password: str = ""


settings = Settings()
