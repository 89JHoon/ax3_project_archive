from unittest.mock import patch

from .support import ArchiveCase, google_login


class LoginTests(ArchiveCase):
    def test_public_access_and_enrollment(self):
        c = self.client
        self.assertEqual(c.get("/archive").status_code, 200)
        c.cookies.set("ax", "legacy")
        for data in [{"name": "fake", "like": True}, {"name": "fake", "body": "test"}]:
            self.assertEqual(c.post("/participate/1", json=data).status_code, 401)
        profile = {"track": "AX3", "role": "수강생", "name": "민수"}
        self.assertEqual(c.post("/auth/profile", json=profile).status_code, 401)
        self.assertFalse(google_login(c, "unique-account"))
        self.assertEqual(c.post("/participate/1", json={"like": True}).status_code, 401)
        self.assertEqual(
            c.post("/auth/profile", json={**profile, "track": " "}).status_code, 422
        )
        c.post("/auth/profile", json=profile).raise_for_status()
        c.post(
            "/participate/1", json={"body": "댓글", "name": "fake", "role": "매니저"}
        ).raise_for_status()
        self.assertEqual(c.get("/manage/students").status_code, 403)
        member = c.get("/manage/students", headers=self.admin_headers()).json()[0]
        self.assertEqual(member.pop("permission"), "member")
        self.assertEqual(
            member.pop("id")[:10],
            c.get("/auth/profile").json()["memberCode"],
        )
        self.assertEqual(member, profile)
        public = self.other().get("/archive").json()
        self.assertIsNone(public["track"])
        post = next(item for item in public["items"] if item["project"]["id"] == 1)[
            "comments"
        ][0]
        self.assertEqual((post["track"], post["name"]), ("AX3", "민수"))
        self.assertIsNone(public["role"])
        self.assertEqual(post["role"], "수강생")
        c.post("/auth/profile", json={**profile, "role": "튜터"}).raise_for_status()
        c.post(
            "/participate/1", json={"parent": post["id"], "body": "답글"}
        ).raise_for_status()
        items = self.other().get("/archive").json()["items"]
        comments = next(item for item in items if item["project"]["id"] == 1)[
            "comments"
        ]
        self.assertEqual(
            {m["body"]: m["role"] for m in comments}, {"댓글": "수강생", "답글": "튜터"}
        )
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

    def test_options_and_permissions(self):
        client = self.client
        opts = client.get("/auth/profile").json()["options"]
        self.assertEqual(opts["role"], ["매니저", "튜터", "수강생"])
        headers = self.admin_headers()
        for kind, label in [("track", "테스트 트랙"), ("role", "멘토")]:
            data = {"kind": kind, "label": label}
            path = "/manage/options"
            self.assertEqual(client.post(path, json=data).status_code, 403)
            self.assertIn(
                label, client.post(path, json=data, headers=headers).json()[kind]
            )
            self.assertEqual(
                client.post(path, json=data, headers=headers).status_code, 409
            )
        google_login(client, "account")
        profile = {"name": "테스트", "track": "테스트 트랙", "role": "멘토"}
        for field in ("track", "role"):
            self.assertEqual(
                client.post(
                    "/auth/profile", json={**profile, field: "미등록"}
                ).status_code,
                422,
            )
        client.post("/auth/profile", json=profile).raise_for_status()
        self.assertEqual(client.get("/auth/profile").json()["profile"], profile)
        client.post(
            "/auth/profile", json={**profile, "role": "매니저"}
        ).raise_for_status()
        self.assertEqual(client.get("/manage").status_code, 403)
        self.assertEqual(
            client.get("/manage/students", headers=headers).json()[0]["role"], "매니저"
        )
        self.assertIsNone(self.other().get("/auth/profile").json()["profile"])

    def test_remove_options(self):
        c = self.client
        headers = self.admin_headers()
        path = "/manage/options"
        profile = {"track": "신규 트랙", "role": "멘토", "name": "회원"}
        google_login(c, "old")
        for kind in ("track", "role"):
            c.post(
                path, headers=headers, json={"kind": kind, "label": profile[kind]}
            ).raise_for_status()
        c.post("/auth/profile", json=profile).raise_for_status()
        for kind in ("track", "role"):
            data = {"kind": kind, "label": profile[kind]}
            self.assertEqual(c.request("DELETE", path, json=data).status_code, 403)
            result = c.request("DELETE", path, json=data, headers=headers)
            self.assertNotIn(profile[kind], result.json()[kind])
        c.post("/auth/profile", json=profile).raise_for_status()
        new = self.other()
        google_login(new, "new")
        self.assertEqual(new.post("/auth/profile", json=profile).status_code, 422)
        tracks = c.get("/auth/profile").json()["options"]["track"]
        self.assertEqual(
            tracks,
            [
                "AX1",
                "AX2",
                "AX3",
                "AX4",
                "PD1",
                "DS1",
                "DS2",
                "LLM1",
                "LLM2",
                "PA1",
                "PA2",
                "PA3",
                "운영진",
            ],
        )
        for track in tracks[1:]:
            c.request(
                "DELETE", path, json={"kind": "track", "label": track}, headers=headers
            ).raise_for_status()
        last = {"kind": "track", "label": tracks[0]}
        self.assertEqual(
            c.request("DELETE", path, json=last, headers=headers).status_code, 409
        )
        c.post(path, json=data, headers=headers).raise_for_status()
