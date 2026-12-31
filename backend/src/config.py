import os
from dataclasses import dataclass, field
from pathlib import Path
from secrets import token_urlsafe

from dotenv import dotenv_values
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Settings:
    database_url: str = field(repr=False)
    admin_key: str = field(default="", repr=False)
    jwt_secret: str = field(default_factory=lambda: token_urlsafe(48), repr=False)
    seed_demo: bool = False
    google_client_id: str = ""
    production: bool = False
    initial_root_id: str = field(default="", repr=False)

    resend_api_key: str = field(default="", repr=False)
    support_from: str = ""
    support_to: str = ""
    support_origin: str = ""

    @classmethod
    def load(cls):
        env = {**dotenv_values(ROOT / ".env"), **os.environ}
        url = env.get("DATABASE_URL")
        mode = env.get("APP_ENV", "development")
        if mode not in ("production", "development", "test"):
            raise ValueError("APP_ENV 설정을 확인하세요.")
        production = mode == "production"
        if production:
            for key in ("DATABASE_URL", "JWT_SECRET", "ADMIN_KEY", "GOOGLE_CLIENT_ID"):
                if not (env.get(key) or "").strip():
                    raise ValueError(f"{key} 설정이 필요합니다.")
            try:
                parsed = make_url(url)
            except (ArgumentError, ValueError):
                raise ValueError("DATABASE_URL 형식을 확인하세요.") from None
            if (
                parsed.get_backend_name() not in ("postgres", "postgresql")
                or not parsed.host
                or not parsed.database
                or parsed.query.get("sslmode")
                not in ("require", "verify-ca", "verify-full")
            ):
                raise ValueError(
                    "운영 DATABASE_URL에는 TLS를 사용하는 PostgreSQL이 필요합니다."
                )
            if (
                len(env["ADMIN_KEY"].strip()) < 32
                or env["JWT_SECRET"] == env["ADMIN_KEY"]
            ):
                raise ValueError(
                    "ADMIN_KEY는 JWT_SECRET과 다른 32자 이상의 값이어야 합니다."
                )
            if not env["GOOGLE_CLIENT_ID"].endswith(".apps.googleusercontent.com"):
                raise ValueError("GOOGLE_CLIENT_ID 형식을 확인하세요.")
        secret = env.get("JWT_SECRET") or token_urlsafe(48)
        if len(secret.encode()) < 32:
            raise ValueError("JWT_SECRET must be at least 32 bytes")
        return cls(
            url or f"sqlite:///{ROOT / 'archive.db'}",
            env.get("ADMIN_KEY") or "",
            secret,
            not url,
            env.get("GOOGLE_CLIENT_ID") or "",
            production,
            env.get("INITIAL_ROOT_MEMBER_ID") or "",
            env.get("RESEND_API_KEY") or "",
            env.get("SUPPORT_FROM") or "",
            env.get("SUPPORT_TO") or "",
            (env.get("SUPPORT_ORIGIN") or "").rstrip("/"),
        )
