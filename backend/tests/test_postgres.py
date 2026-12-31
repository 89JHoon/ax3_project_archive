"""Opt-in integration test. Only run with a disposable PostgreSQL database."""

import os
import unittest

from fastapi.testclient import TestClient

from main import create_app
from src.config import Settings

from .support import enroll


@unittest.skipUnless(os.environ.get("TEST_POSTGRES_URL"), "needs temporary PostgreSQL")
class PostgresTest(unittest.TestCase):
    def test_project_lifecycle(self):
        config = Settings(
            os.environ["TEST_POSTGRES_URL"],
            admin_key="temporary",
            google_client_id="test-client",
        )
        with TestClient(create_app(config)) as client:
            token = client.post(
                "/admin/token", headers={"Authorization": "Bearer temporary"}
            ).json()["access_token"]
            auth = {"Authorization": "Bearer " + token}
            entry = {
                "title": "공개 테스트",
                "stage": 3,
                "team": 1,
                "description": "테스트",
                "link": "https://example.org",
                "cover": "https://example.org/a.jpg",
                "details": {"stack": ["FastAPI"]},
            }
            result = client.post("/manage", headers=auth, json=entry)
            result.raise_for_status()
            pid = result.json()
            url = f"/participate/{pid}"
            enroll(client, "테스터")
            inquiry = client.post(
                "/support",
                json={
                    "email": "student@example.com",
                    "category": "기타",
                    "title": "테스트",
                    "body": "내용",
                    "consent": True,
                },
            )
            inquiry.raise_for_status()
            self.assertEqual(
                client.get("/support").json()["items"][0]["id"], inquiry.json()["id"]
            )
            client.post(url, json={"name": "테스터", "like": True}).raise_for_status()
            client.post(
                url, json={"body": "응원합니다", "category": "cheer"}
            ).raise_for_status()
            client.post(
                "/auth/profile",
                json={
                    "terms": "2026-12-28",
                    "privacy": "2026-12-28",
                    "track": "AX3",
                    "role": "수강생",
                    "name": f"테스터{pid}",
                },
            ).raise_for_status()
            code = client.get("/auth/profile").json()["memberCode"]
            uid = next(
                m["id"]
                for m in client.get("/manage/students", headers=auth).json()
                if m["id"].startswith(code)
            )
            changes = client.get(
                f"/manage/students/{uid}/name-history", headers=auth
            ).json()
            self.assertEqual(changes[0]["current"], f"테스터{pid}")
            item = next(
                i
                for i in client.get("/archive").json()["items"]
                if i["project"]["id"] == pid
            )
            self.assertEqual(item["comments"][0]["name"], f"테스터{pid}")
            self.assertTrue(item["liked"])
            self.assertEqual(item["comments"][0]["category"], "cheer")
            self.assertEqual(item["project"]["details"]["stack"], ["FastAPI"])
            client.post(
                f"/manage?pid={pid}", headers=auth, json={**entry, "published": False}
            ).raise_for_status()
            self.assertEqual(client.post(url, json={"like": True}).status_code, 404)
            sid = next(
                s["id"]
                for s in client.get("/manage/roster", headers=auth).json()
                if s["hint"] == code[-6:]
            )
            entry["details"]["members"] = [{"student_id": sid, "name": "테스터"}]
            client.post(
                f"/manage?pid={pid}", headers=auth, json=entry
            ).raise_for_status()
            client.put(
                f"/manage/permissions/{uid}", headers=auth, json={"permission": "own"}
            ).raise_for_status()
            self.assertIn(pid, [p["id"] for p in client.get("/me").json()["projects"]])
            client.post(
                f"/manage?pid={pid}", headers={"X-AX-Management": "1"}, json=entry
            ).raise_for_status()
            client.delete(f"/manage/{pid}", headers=auth).raise_for_status()
            client.post(f"/manage/{pid}/restore", headers=auth).raise_for_status()
