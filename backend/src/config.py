import os
from dataclasses import dataclass, field
from pathlib import Path
from secrets import token_urlsafe

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Settings:
    database_url: str = field(repr=False)
    admin_key: str = field(default="", repr=False)
    jwt_secret: str = field(default_factory=lambda: token_urlsafe(48), repr=False)
    seed_demo: bool = False
    google_client_id: str = ""

    @classmethod
    def load(cls):
        env = {**dotenv_values(ROOT / ".env"), **os.environ}
        url = env.get("DATABASE_URL")
        secret = env.get("JWT_SECRET") or token_urlsafe(48)
        if len(secret.encode()) < 32:
            raise ValueError("JWT_SECRET must be at least 32 bytes")
        return cls(
            url or f"sqlite:///{ROOT / 'archive.db'}",
            env.get("ADMIN_KEY") or "",
            secret,
            not url,
            env.get("GOOGLE_CLIENT_ID") or "",
        )
