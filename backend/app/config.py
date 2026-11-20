"""Runtime configuration.

Everything comes from environment variables. For local development a
``backend/.env`` file is also read (see ``.env.example``); real environment
variables always win over the file.
"""
import json
import logging
import os
import secrets
from pathlib import Path
from typing import List, Optional

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:  # python-dotenv is optional at runtime
    pass

logger = logging.getLogger("healthsnap.config")

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent

# Values that used to be shipped as defaults / examples. If one of these shows
# up as SECRET_KEY it is public knowledge and must never be used to sign tokens.
_KNOWN_PUBLIC_SECRETS = {
    "healthsnap_super_secret_jwt_key_for_development_replace_in_production_32bytes",
    "change-me",
    "changeme",
    "replace-me",
}

LOCAL_DEV_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(*names: str) -> List[str]:
    """Read a list from the first set variable: JSON array or comma-separated."""
    for name in names:
        raw = os.getenv(name, "").strip()
        if not raw:
            continue
        if raw.startswith("["):
            try:
                return [str(o).strip() for o in json.loads(raw) if str(o).strip()]
            except ValueError:
                logger.warning("%s is not valid JSON; ignoring it.", name)
                return []
        return [o.strip() for o in raw.split(",") if o.strip()]
    return []


class Settings:
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "HealthSnap")

    # "production" tightens defaults (e.g. no localhost CORS origins).
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development").strip().lower()

    ALGORITHM: str = os.getenv("ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

    # Optional MongoDB mirror. Disabled unless MONGODB_URI is set explicitly.
    MONGODB_URI: str = os.getenv("MONGODB_URI", "").strip()
    MONGODB_DATABASE: str = os.getenv("MONGODB_DATABASE", "healthsnap")

    # Directory with the built frontend (``npm run build``). When it exists the
    # API serves the website too, so the whole app lives on a single URL.
    FRONTEND_DIST: Path = Path(os.getenv("FRONTEND_DIST") or (REPO_DIR / "dist"))

    # Photo analysis of meals (optional). Needs an Anthropic API key; without one the
    # app falls back to manual meal entry. The key stays on the server - never in the website.
    ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "").strip()
    FOOD_AI_MODEL: str = os.getenv("FOOD_AI_MODEL", "claude-opus-5-5").strip()
    # Spending guards: photo analyses allowed per user per day, and across all users per day.
    FOOD_AI_DAILY_LIMIT: int = int(os.getenv("FOOD_AI_DAILY_LIMIT", "15"))
    FOOD_AI_GLOBAL_DAILY_LIMIT: int = int(os.getenv("FOOD_AI_GLOBAL_DAILY_LIMIT", "300"))

    # Outgoing e-mail (password reset). Leave SMTP_HOST empty to disable.
    SMTP_HOST: str = os.getenv("SMTP_HOST", "").strip()
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "").strip()
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM: str = os.getenv("SMTP_FROM", "").strip()
    SMTP_STARTTLS: bool = _env_bool("SMTP_STARTTLS", True)

    # DEVELOPMENT ONLY: return the password-reset key in the API response.
    # Anyone who knows an email address could then take over that account, so
    # this must stay off on a public deployment.
    EXPOSE_RESET_TOKEN: bool = _env_bool("EXPOSE_RESET_TOKEN", False)

    def __init__(self) -> None:
        self.SECRET_KEY: str = self._resolve_secret_key()

    @property
    def IS_PRODUCTION(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def FOOD_AI_ENABLED(self) -> bool:
        return bool(self.ANTHROPIC_API_KEY)

    @property
    def SMTP_ENABLED(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_FROM)

    @property
    def CORS_ORIGINS(self) -> List[str]:
        """Origins allowed to call the API from a browser.

        Not needed when the site is served by this same service. Set
        FRONTEND_CORS_ORIGINS only if the frontend is hosted elsewhere
        (e.g. Vercel / Netlify).
        """
        origins: List[str] = [] if self.IS_PRODUCTION else list(LOCAL_DEV_ORIGINS)
        for origin in _env_list("FRONTEND_CORS_ORIGINS", "CORS_ORIGINS"):
            origin = origin.rstrip("/")
            if origin not in origins:
                origins.append(origin)
        return origins

    @staticmethod
    def _resolve_secret_key() -> str:
        key: Optional[str] = os.getenv("SECRET_KEY", "").strip()
        if key and key.lower() not in _KNOWN_PUBLIC_SECRETS and len(key) >= 16:
            return key
        # Never fall back to a constant: a known signing key lets anyone forge
        # login tokens. A random per-process key is safe, but every restart
        # signs all users out, so make the problem obvious in the logs.
        logger.warning(
            "SECRET_KEY is missing, too short or a published example value. "
            "Using a random temporary key - all users will be signed out on every "
            "restart. Generate a real one with: "
            "python -c \"import secrets; print(secrets.token_urlsafe(48))\""
        )
        return secrets.token_urlsafe(48)


settings = Settings()
