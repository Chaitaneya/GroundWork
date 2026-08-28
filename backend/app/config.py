from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App configuration, loaded from environment variables / backend/.env.

    pydantic-settings matches env vars to fields case-insensitively:
    DATABASE_URL in .env fills `database_url` here.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""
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

    # Brevo (transactional email — password reset). Empty key = the email is
    # logged instead of sent, same pattern as gemini_api_key above; lets the
    # reset flow work end-to-end in dev without a real provider.
    #
    # Brevo rather than Resend because it verifies a single sender ADDRESS
    # instead of a whole domain — Resend's shared onboarding@resend.dev
    # sender only ever delivers back to the account owner, so reaching real
    # users there would mean buying and verifying a domain first.
    #
    # brevo_from_email has no default on purpose: it must be an address you
    # confirmed under Senders & IP → Senders in Brevo, or every send is
    # rejected. Both values are required before anything is actually sent.
    brevo_api_key: str = ""
    brevo_from_email: str = ""
    brevo_from_name: str = "GroundWork"

    # YouTube transcript fetches from a cloud host's shared IP get blocked by
    # YouTube outright (IpBlocked) — they don't get blocked from a residential
    # IP like a laptop's. Empty = fetch directly (works in local dev); set
    # both to route through Webshare's rotating residential proxies, the
    # youtube-transcript-api maintainer's own documented fix for this exact
    # problem on hosts like Render/Heroku/AWS.
    webshare_proxy_username: str = ""
    webshare_proxy_password: str = ""


settings = Settings()
