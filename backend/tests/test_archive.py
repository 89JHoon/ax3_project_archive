from .support import ArchiveCase, enroll


class ArchiveTests(ArchiveCase):
    def item(self, pid):
        return next(
            i
            for i in self.client.get("/archive").json()["items"]
            if i["project"]["id"] == pid
        )

    def test_like_privacy_and_toggle(self):
        self.assertEqual(self.client.get("/manage").status_code, 403)
        url = "/participate/1"
        self.client.post(url, json={"like": True}).raise_for_status()
        self.assertTrue(self.item(1)["liked"])
        self.assertFalse(
            any(i["liked"] for i in self.other().get("/archive").json()["items"])
        )
        self.assertEqual(self.client.get("/me").status_code, 401)
        self.assertEqual(self.client.post(url, json={"body": "댓글"}).status_code, 401)
        self.client.post(url, json={"like": True}).raise_for_status()
        self.assertEqual(self.item(1)["likes"], 0)
        enroll(self.client, "visitor-A")
        self.client.post(
            url, json={"like": True, "name": "visitor-A"}
        ).raise_for_status()
        self.assertTrue(self.item(1)["liked"])
        self.assertNotIn("visitor-A", self.other().get("/archive").text)
        admin = self.client.get("/manage", headers=self.admin_headers())
        self.assertIn("visitor-A", admin.text)
        self.client.post(url, json={"like": True}).raise_for_status()
        self.assertEqual(self.item(1)["likes"], 0)

    def test_reply_stays_on_project(self):
        url = "/participate/2"
        enroll(self.client, "작성자")
        self.client.post(
            url, json={"name": "작성자", "body": "질문"}
        ).raise_for_status()
        question = self.item(2)["comments"][-1]
        reply = {"body": "답변", "parent": question["id"]}
        self.assertEqual(
            self.client.post("/participate/3", json=reply).status_code, 400
        )
        self.client.post(url, json=reply).raise_for_status()
        self.assertEqual(self.item(2)["comments"][-1]["parent"], question["id"])

    def test_unpublished_project(self):
        entry = {
            "title": "초안",
            "stage": 5,
            "team": 1,
            "description": "draft",
            "link": "https://example.org",
            "cover": "https://example.org/image",
            "published": False,
        }
        self.assertEqual(self.client.post("/manage", json=entry).status_code, 403)
        response = self.client.post("/manage", json=entry, headers=self.admin_headers())
        response.raise_for_status()
        self.assertNotIn("초안", self.client.get("/archive").text)
        self.assertEqual(
            self.client.post(
                f"/participate/{response.json()}", json={"name": "A", "like": True}
            ).status_code,
            404,
        )

    def test_admin_credentials(self):
        for value in ("invalid", "test-only"):
            self.assertEqual(
                self.client.get(
                    "/manage", headers={"Authorization": "Bearer " + value}
                ).status_code,
                403,
            )
        self.assertEqual(
            self.client.post(
                "/admin/token", headers={"Authorization": "Bearer invalid"}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/manage", headers=self.admin_headers()).status_code, 200
        )

    def test_rollback(self):
        enroll(self.client, "new")
        result = self.client.post("/participate/1", json={"name": "new", "body": " "})
        self.assertEqual(result.status_code, 422)
        self.assertNotIn("ax", result.cookies)
        self.assertEqual(self.item(1)["comments"], [])
