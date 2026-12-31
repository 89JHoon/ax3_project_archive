import re
from base64 import b64encode
from dataclasses import replace
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from src.archive.infrastructure import support_mail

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
    def verify(self, client):
        with patch.object(support_mail, "deliver", return_value=True) as send:
            client.post(
                "/support/code", json={"email": ticket["email"]}
            ).raise_for_status()
            code = re.search(r"\d{6}", send.call_args.args[3]).group()
        key = client.cookies.get("ax_support_check")
        client.post("/support/verify", json={"code": code}).raise_for_status()
        client.cookies.set("ax_support_check", key)
        self.assertEqual(
            client.post("/support/verify", json={"code": code}).status_code, 403
        )

    def test_guest(self):
        c = self.client
        self.assertEqual(c.post("/support", json=ticket).status_code, 401)
        self.verify(c)
        self.assertEqual(
            c.post(
                "/support", json=dict(ticket, email="wrong@example.com")
            ).status_code,
            403,
        )
        c.post("/support", json=ticket).raise_for_status()
        another = self.other()
        enroll(another, "회원")
        another.post("/support", json=ticket).raise_for_status()
        self.assertEqual(len(c.get("/support").json()["items"]), 1)
        c.delete("/support/session").raise_for_status()
        self.assertFalse(c.get("/support").json()["items"])

    @patch("src.archive.presentation.support.configured", return_value=True)
    def test_private(self, _configured):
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
        self.verify(c)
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
        state = SimpleNamespace(
            sessions=self.app.state.sessions,
            settings=replace(
                self.app.state.settings,
                resend_api_key="fake",
                support_to="root@example.com",
                support_from="mail@example.com",
                support_origin="https://example.com",
            ),
        )
        with patch.object(support_mail, "deliver", return_value=True) as send:
            for _ in range(5):
                root.portal.call(support_mail.flush, state)
            self.assertCountEqual(
                [call.args[1] for call in send.call_args_list],
                ["root@example.com", ticket["email"]] * 2,
            )
            self.assertNotIn(ticket["body"], str(send.call_args_list))

    def test_expiry_and_limits(self):
        c = self.client
        with patch.object(support_mail, "deliver", return_value=True) as send:
            c.post("/support/code", json={"email": ticket["email"]}).raise_for_status()
            code = re.search(r"\d{6}", send.call_args.args[3]).group()
        for _ in range(5):
            wrong = "100000" if code != "100000" else "200000"
            self.assertEqual(
                c.post("/support/verify", json={"code": wrong}).status_code, 403
            )
        self.assertEqual(
            c.post("/support/verify", json={"code": code}).status_code, 403
        )
        self.verify(c)
        with patch("src.archive.presentation.support.time", return_value=10**10):
            self.assertEqual(c.post("/support", json=ticket).status_code, 401)

    def test_retention_and_delivery_failure(self):
        from sqlalchemy import select

        from src.archive.application.members import purge_expired
        from src.archive.infrastructure.models import InquiryMail, InquiryPost

        c = self.client
        enroll(c, "회원")
        with patch("src.archive.presentation.support.configured", return_value=True):
            c.post("/support", json=ticket).raise_for_status()
        state = SimpleNamespace(
            sessions=self.app.state.sessions,
            settings=replace(
                self.app.state.settings,
                resend_api_key="fake",
                support_to="root@example.com",
                support_from="mail@example.com",
                support_origin="https://example.com",
            ),
        )
        with patch.object(support_mail, "deliver", return_value=False) as send:
            c.portal.call(support_mail.flush, state)
            c.portal.call(support_mail.flush, state)
            self.assertEqual(send.call_count, 1)

        async def cleanup():
            async with state.sessions.begin() as db:
                self.assertEqual((await db.scalar(select(InquiryMail))).attempts, 1)
                with patch("src.archive.application.members.time", return_value=10**10):
                    await purge_expired(db)
                self.assertIsNone(await db.scalar(select(InquiryMail)))
                self.assertIsNone(await db.scalar(select(InquiryPost)))

        c.portal.call(cleanup)
        self.assertFalse(c.get("/support").json()["items"])

    def test_site_only(self):
        from sqlalchemy import select

        from src.archive.infrastructure.models import InquiryMail

        c = self.client
        enroll(c, "회원")
        payload = ticket.copy()
        del payload["email"]
        tid = c.post("/support", json=payload).json()["id"]
        self.assertEqual(c.post("/support/" + tid + "/open").json()["email"], "")

        async def check():
            async with self.app.state.sessions() as db:
                self.assertIsNone(await db.scalar(select(InquiryMail)))

        c.portal.call(check)
