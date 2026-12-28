import unittest
from contextlib import ExitStack
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from main import create_app
from src.config import Settings


class ArchiveCase(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = create_app(
            Settings(
                f"sqlite:///{folder.name}/test.db",
                admin_key="test-only",
                seed_demo=True,
                google_client_id="test-client",
            )
        )
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.client = stack.enter_context(TestClient(self.app))

    def other(self):
        # Each visitor has a separate application lifespan and cookie jar.
        stack = ExitStack()
        self.addCleanup(stack.close)
        return stack.enter_context(TestClient(create_app(self.app.state.settings)))

    def admin_headers(self):
        result = self.client.post(
            "/admin/token", headers={"Authorization": "Bearer test-only"}
        )
        result.raise_for_status()
        return {"Authorization": "Bearer " + result.json()["access_token"]}


def google_login(client, subject):
    from unittest.mock import patch

    config = client.get("/auth/config").json()
    with patch(
        "src.archive.infrastructure.identity.verify_oauth2_token",
        return_value={"sub": subject, "nonce": config["nonce"]},
    ):
        login = client.post("/auth/google", json={"credential": "test"})
        login.raise_for_status()
        return login.json()["ready"]


def enroll(client, name):
    if not google_login(client, name):
        client.post(
            "/auth/profile",
            json={
                "terms": "2026-12-28",
                "privacy": "2026-12-28",
                "name": name,
                "track": "AX3",
                "role": "수강생",
            },
        ).raise_for_status()
