from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import create_app
from src.config import Settings


class ProductionTests(TestCase):
    @patch("src.config.dotenv_values", return_value={})
    def test_production(self, _):
        config = {
            "APP_ENV": "production",
            "DATABASE_URL": "postgresql://example.org/ax?sslmode=require",
            "GOOGLE_CLIENT_ID": "test.apps.googleusercontent.com",
            "JWT_SECRET": "a" * 40,
            "ADMIN_KEY": "b" * 40,
        }
        with patch.dict("os.environ", config, clear=True):
            settings = Settings.load()
            self.assertTrue(settings.production)
            self.assertFalse(settings.seed_demo)
        for key, value in [
            ("ADMIN_KEY", ""),
            ("JWT_SECRET", "b" * 40),
            ("DATABASE_URL", "postgresql://example.org/ax"),
            ("DATABASE_URL", "sqlite:///test.db"),
            ("GOOGLE_CLIENT_ID", "bad"),
        ]:
            with (
                patch.dict("os.environ", {**config, key: value}, clear=True),
                self.assertRaises(ValueError),
            ):
                Settings.load()

    def test_readiness(self):
        with TestClient(
            create_app(Settings("sqlite://", production=True, google_client_id="test"))
        ) as c:
            self.assertEqual(c.get("/health").json(), {"status": "ok"})
            self.assertEqual(c.get("/docs").status_code, 404)
            self.assertIn("Secure", c.get("/auth/config").headers["set-cookie"])
