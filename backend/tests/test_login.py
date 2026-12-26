from unittest.mock import patch

from .support import ArchiveCase, google_login


class LoginTests(ArchiveCase):
    def test_public_access_and_enrollment(self):
        c = self.client
        self.assertEqual(c.get("/archive").status_code, 200)
        c.cookies.set("ax", "legacy")
        for data in [{"name": "fake", "like": True}, {"name": "fake", "body": "test"}]:
            self.assertEqual(c.post("/participate/1", json=data).status_code, 401)
        profile = {"track": "AX test", "name": "민수"}
        self.assertEqual(c.post("/auth/profile", json=profile).status_code, 401)
        self.assertFalse(google_login(c, "unique-account"))
        self.assertEqual(c.post("/participate/1", json={"like": True}).status_code, 401)
        self.assertEqual(
            c.post("/auth/profile", json={**profile, "track": " "}).status_code, 422
        )
        c.post("/auth/profile", json=profile).raise_for_status()
        c.post(
            "/participate/1", json={"body": "댓글", "name": "fake"}
        ).raise_for_status()
        self.assertEqual(c.get("/manage/students").status_code, 403)
        self.assertEqual(
            c.get("/manage/students", headers=self.admin_headers()).json(), [profile]
        )
        self.assertNotIn("AX test", c.get("/archive").text)
        self.assertNotIn("fake", c.get("/archive").text)
        c.post("/auth/logout").raise_for_status()
        self.assertEqual(c.post("/participate/1", json={"like": True}).status_code, 401)
        self.assertTrue(google_login(c, "unique-account"))
        self.assertEqual(c.get("/archive").json()["name"], "민수")

    def test_nonce_mismatch(self):
        self.client.get("/auth/config")
        with patch(
            "src.archive.infrastructure.identity.verify_oauth2_token",
            return_value={"sub": "other", "nonce": "wrong"},
        ):
            response = self.client.post("/auth/google", json={"credential": "bad"})
        self.assertEqual(response.status_code, 401)
