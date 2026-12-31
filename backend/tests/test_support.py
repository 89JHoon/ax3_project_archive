from base64 import b64encode
from dataclasses import replace
from io import BytesIO
from unittest.mock import patch

from PIL import Image

from .support import ArchiveCase, enroll

ticket = {
    "category": "프로젝트",
    "title": "문의",
    "body": "비공개 내용",
    "name": "신청자",
    "email": "user@example.com",
    "consent": True,
}


class SupportTests(ArchiveCase):
    def test_guest(self):
        c = self.client
        result = c.post("/support", json=ticket).json()
        code = result["receipt"]
        path = "/support/" + result["id"]
        self.assertNotIn(code, c.get("/support").text)
        self.assertNotIn(code, c.post(path + "/open").text)
        c.delete("/support/session").raise_for_status()
        self.assertEqual(c.post(path + "/open").status_code, 401)
        other = self.other()
        other.post("/support", json=ticket).raise_for_status()
        self.assertEqual(other.post(path + "/open").status_code, 404)
        self.assertEqual(
            other.post(path + "/reply", json={"body": "시도"}).status_code, 404
        )
        self.assertEqual(
            c.post("/support/lookup", json={"code": "invalid"}).status_code, 403
        )
        c.post("/support/lookup", json={"code": code.lower()}).raise_for_status()
        self.assertEqual(
            [t["id"] for t in c.get("/support").json()["items"]], [result["id"]]
        )
        with patch("src.archive.presentation.support.time", return_value=10**10):
            self.assertEqual(c.post(path + "/open").status_code, 401)

    def test_private(self):
        root = self.client
        enroll(root, "운영자")
        headers = self.admin_headers()
        uid = root.get("/manage/students", headers=headers).json()[0]["id"]
        self.app.state.settings = replace(self.app.state.settings, initial_root_id=uid)
        admin = self.other()
        enroll(admin, "관리자")
        aid = next(
            m["id"]
            for m in root.get("/manage/students", headers=headers).json()
            if m["id"] != uid
        )
        root.put(
            "/manage/permissions/" + aid, headers=headers, json={"permission": "admin"}
        ).raise_for_status()
        c = self.other()
        img = BytesIO()
        Image.new("RGB", (2, 2)).save(img, "PNG")
        tid = c.post(
            "/support", json=dict(ticket, image=b64encode(img.getvalue()).decode())
        ).json()["id"]
        path = "/support/" + tid
        self.assertEqual(root.get("/support/unread").json()["staff"], 1)
        for other in [admin, c, self.other()]:
            self.assertEqual(
                other.get("/support?inbox=1", headers=headers).status_code, 403
            )
            self.assertEqual(other.post(path + "/open?inbox=1").status_code, 403)
            self.assertEqual(other.get(path + "/image?inbox=1").status_code, 403)
            self.assertEqual(
                other.post(path + "/reply?inbox=1", json={"body": "test"}).status_code,
                403,
            )
        self.assertEqual(admin.post(path + "/open").status_code, 404)
        self.assertEqual(admin.get(path + "/image").status_code, 404)
        self.assertEqual(root.get("/support?inbox=1").json()["items"][0]["id"], tid)
        root.post(path + "/open?inbox=1").raise_for_status()
        self.assertEqual(root.get("/support/unread").json()["staff"], 0)
        self.assertIn(
            "no-store", root.get(path + "/image?inbox=1").headers["cache-control"]
        )
        root.post(path + "/reply?inbox=1", json={"body": "답변"}).raise_for_status()
        self.assertEqual(c.get("/support/unread").json()["mine"], 1)
        self.assertEqual(c.post(path + "/open").json()["posts"][1]["body"], "답변")
        self.assertEqual(
            c.post(path + "/reply", json={"body": "추가"}).json()["status"], "접수"
        )
        root.post(
            path + "/reply?inbox=1", json={"status": "처리 종료"}
        ).raise_for_status()
        self.assertEqual(
            c.post(path + "/reply", json={"body": "추가"}).status_code, 403
        )

    def test_retention(self):
        from sqlalchemy import select

        from src.archive.application.members import purge_expired
        from src.archive.infrastructure.models import InquiryReceipt

        c = self.client
        code = c.post("/support", json=ticket).json()["receipt"]

        async def cleanup():
            async with self.app.state.sessions.begin() as db:
                with patch("src.archive.application.members.time", return_value=10**10):
                    await purge_expired(db)
                self.assertIsNone(await db.scalar(select(InquiryReceipt)))

        c.portal.call(cleanup)
        self.assertEqual(
            c.post("/support/lookup", json={"code": code}).status_code, 403
        )

    def test_site_only(self):
        from sqlalchemy import select

        from src.archive.infrastructure.models import InquiryMail

        c = self.client
        enroll(c, "회원")
        payload = ticket.copy()
        del payload["email"]
        tid = c.post("/support", json=payload).json()["id"]
        self.assertNotIn("email", c.post("/support/" + tid + "/open").json())

        async def check():
            async with self.app.state.sessions() as db:
                self.assertIsNone(await db.scalar(select(InquiryMail)))

        c.portal.call(check)
