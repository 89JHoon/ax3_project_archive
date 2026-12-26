from .support import ArchiveCase, enroll


class NoticeTests(ArchiveCase):
    def test_notices(self):
        a, b, c = self.client, self.other(), self.other()
        self.assertEqual(a.get("/notifications").status_code, 401)
        for client, name in [(a, "A"), (b, "B"), (c, "C")]:
            enroll(client, name)
        h = self.admin_headers()
        for m in a.get("/manage/students", headers=h).json():
            if m["name"] != "C":
                a.put(
                    "/manage/permissions/" + m["id"],
                    headers=h,
                    json={"permission": "own"},
                ).raise_for_status()
        a.headers["X-AX-Management"] = "1"
        data = {
            "title": "테스트",
            "stage": 1,
            "team": 1,
            "description": "알림",
            "link": "https://example.org",
            "cover": "https://example.org/i",
        }
        pid = a.post("/manage", json=data).raise_for_status().json()
        a.put(
            f"/manage/{pid}/team/" + b.get("/auth/profile").json()["memberCode"]
        ).raise_for_status()
        path = f"/participate/{pid}"
        c.post(path, json={"body": "질문"}).raise_for_status()
        count = "/notifications?count=true"
        self.assertEqual([x.get(count).json() for x in (a, b, c)], [1, 1, 0])
        cid = a.get("/notifications").json()[0]["comment"]
        a.post(path, json={"body": "답변", "parent": cid}).raise_for_status()
        self.assertEqual([x.get(count).json() for x in (a, b, c)], [1, 2, 1])
        a.post("/notifications/read?cid=" + str(cid)).raise_for_status()
        b.post("/notifications/read").raise_for_status()
        self.assertEqual([x.get(count).json() for x in (a, b, c)], [0, 0, 1])
        a.delete(f"/manage/{pid}").raise_for_status()
        self.assertFalse(c.get("/notifications").json())
