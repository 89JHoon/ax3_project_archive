from unittest.mock import patch

from src.archive.application.members import WINDOW, purge_expired

from .support import ArchiveCase, enroll, google_login


class MemberTests(ArchiveCase):
    def setUp(self):
        super().setUp()
        self.user = self.other()
        enroll(self.user, "회원")
        self.client.headers.update(self.admin_headers())
        self.uid = self.members()[0]["id"]
        self.path = "/manage/students/" + self.uid + "/"
        self.grant = "/manage/permissions/" + self.uid

    def members(self):
        return self.client.get("/manage/students").raise_for_status().json()

    def project(self):
        return next(
            i
            for i in self.client.get("/archive").json()["items"]
            if i["project"]["id"] == 1
        )

    def test_restore_and_expiry(self):
        c = self.client
        sid = c.get("/manage/roster").json()[0]["id"]
        entry = {
            "title": "유지",
            "description": "소개",
            "stage": 1,
            "team": 1,
            "details": {"members": [{"name": "회원", "student_id": sid}]},
        }
        c.post("/manage?pid=1", json=entry).raise_for_status()
        self.user.post("/participate/1", json={"body": "기록"}).raise_for_status()
        self.user.post("/participate/1", json={"like": True}).raise_for_status()
        likes = self.project()["likes"]
        c.put(self.grant, json={"permission": "own"}).raise_for_status()
        self.assertEqual(
            self.user.post(
                self.path + "delete", headers={"X-AX-Management": "1"}
            ).status_code,
            403,
        )
        c.post(self.path + "delete").raise_for_status()
        self.assertEqual(self.user.get("/me").status_code, 401)
        self.assertEqual(
            c.put(self.grant, json={"permission": "admin"}).status_code, 404
        )
        self.assertEqual(self.members()[0]["permission"], "member")
        item = self.project()
        self.assertEqual(item["likes"], likes - 1)
        self.assertEqual(c.get("/manage/roster").json(), [])
        team = item["project"]["details"]["members"][0]
        self.assertNotIn("student_id", team)
        self.assertEqual(team["name"], "탈퇴한 회원")
        c.post("/manage?pid=1", json=entry).raise_for_status()
        comment = item["comments"][0]
        self.assertEqual(comment["name"], "탈퇴한 회원")
        self.assertIsNone(comment["track"])
        self.assertIsNone(comment["role"])
        stamp = self.members()[0]["deleted_at"]
        with patch(
            "src.archive.application.members.time", return_value=stamp + WINDOW - 1
        ):
            c.post(self.path + "restore").raise_for_status()
        self.assertTrue(google_login(self.user, "회원"))
        self.assertEqual(self.project()["comments"][0]["name"], "회원")
        c.post(self.path + "delete").raise_for_status()
        stamp = self.members()[0]["deleted_at"]

        async def expire():
            async with self.app.state.sessions.begin() as db:
                await purge_expired(db)

        with patch("src.archive.application.members.time", return_value=stamp + WINDOW):
            self.assertEqual(c.post(self.path + "restore").status_code, 410)
            c.portal.call(expire)
        self.assertEqual(self.members(), [])
        self.assertEqual(
            self.project()["project"]["details"]["members"][0]["name"], "탈퇴한 회원"
        )
        self.assertFalse(google_login(self.user, "회원"))
        self.assertEqual(self.project()["comments"][0]["name"], "탈퇴한 회원")

    def test_admin_limits(self):
        admin = self.other()
        enroll(admin, "관리")
        aid = next(m["id"] for m in self.members() if m["id"] != self.uid)
        self.client.put(
            "/manage/permissions/" + aid, json={"permission": "admin"}
        ).raise_for_status()
        admin.headers.update({"X-AX-Management": "1"})
        self.assertEqual(
            admin.post("/manage/students/" + aid + "/suspend").status_code, 403
        )
        self.assertEqual(admin.post(self.path + "delete").status_code, 403)
        admin.post(
            self.path + "edit",
            json={"name": "새 이름", "role": "수강생", "track": "AX3"},
        ).raise_for_status()
        admin.post(self.path + "suspend").raise_for_status()
        self.assertEqual(self.user.get("/me").status_code, 401)
        with self.assertRaisesRegex(Exception, "403"):
            google_login(self.user, "회원")
        admin.post(self.path + "resume").raise_for_status()
        self.assertTrue(google_login(self.user, "회원"))
        self.assertEqual(
            self.user.get("/auth/profile").json()["profile"]["name"], "새 이름"
        )
        self.assertEqual(
            [r["action"] for r in admin.get(self.path + "events").json()],
            ["resume", "suspend", "edit"],
        )

    def test_withdraw(self):
        url = "/auth/withdraw"
        data = {"confirm": "탈퇴"}
        self.assertEqual(self.user.post(url, json=data).status_code, 403)
        self.user.headers.update({"X-AX-Action": "withdraw"})
        self.assertEqual(self.user.post(url, json={}).status_code, 422)
        self.assertEqual(self.user.post(url, json=data).status_code, 204)
        self.assertEqual(self.user.get("/me").status_code, 401)
        self.assertIsNotNone(self.members()[0]["deleted_at"])
        self.assertEqual(self.user.post(url, json=data).status_code, 401)
        self.client.post(self.path + "restore").raise_for_status()
        self.assertTrue(google_login(self.user, "회원"))
