from .support import ArchiveCase, enroll


class DetailsTest(ArchiveCase):
    def test_details(self):
        client = self.client
        headers = self.admin_headers()
        details = {
            "members": ["A | 디자인"],
            "stack": ["Next.js"],
            "features": ["검색"],
            "github": "https://github.com/example/example",
            "notion": "https://team.notion.site/project",
        }
        entry = {
            "title": "Test",
            "team_name": " KANT ",
            "stage": 1,
            "team": 2,
            "description": "demo",
            "details": details,
            "link": "https://example.org",
            "cover": "https://example.org/cover.png",
        }
        result = client.post("/manage", json=entry, headers=headers)
        result.raise_for_status()
        url = f"/manage?pid={result.json()}"
        project = client.get("/archive").json()["items"][0]["project"]
        self.assertEqual(project["team_name"], "KANT")
        self.assertEqual(project["cover"], entry["cover"])
        self.assertEqual(project["details"], details)
        entry["team_name"] = "새 팀"
        details["notion"] = "https://app.notion.com/p/demo"
        client.post(url, json=entry, headers=headers).raise_for_status()
        self.assertEqual(
            client.get("/manage", headers=headers).json()[0]["project"]["details"],
            details,
        )
        self.assertEqual(
            client.get("/manage", headers=headers).json()[0]["project"]["team_name"],
            "새 팀",
        )
        client.post(
            url, json={**entry, "team_name": " "}, headers=headers
        ).raise_for_status()
        self.assertIsNone(
            client.get("/archive").json()["items"][0]["project"]["team_name"]
        )
        for field, value in [
            ("notion", "https://notion.so.example.org/a"),
            ("github", "https://example.org/a/b"),
        ]:
            invalid = dict(entry, details={**details, field: value})
            self.assertEqual(
                client.post(url, json=invalid, headers=headers).status_code, 422
            )

    def test_multiple_conversations(self):
        a, b, c = self.client, self.other(), self.other()
        for client, name, body, parent in [
            (a, "민수", "첫 질문", 0),
            (b, "지우", "다른 질문", 0),
            (b, "", "첫 댓글", 1),
            (c, "수아", "두 번째 댓글", 1),
            (a, "", "추가 질문", 3),
            (c, "", "추가 답변", 5),
            (a, "", "다른 질문의 댓글", 2),
            (b, "", "두 번째 답글", 3),
        ]:
            if name:
                enroll(client, name)
            client.post(
                "/participate/1",
                json={
                    "name": name,
                    "body": body,
                    "parent": parent,
                    "category": "cheer" if body == "첫 질문" else "question",
                },
            ).raise_for_status()
        data = c.get("/archive").json()["items"]
        comments = next(i["comments"] for i in data if i["project"]["id"] == 1)
        self.assertEqual(
            [i["parent"] for i in comments], [None, None, 1, 1, 3, 5, 2, 3]
        )
        self.assertEqual(
            [i["name"] for i in comments],
            ["민수", "지우", "지우", "수아", "민수", "수아", "민수", "지우"],
        )
        self.assertEqual(
            [i["category"] for i in comments],
            [
                "cheer",
                "question",
                "cheer",
                "cheer",
                "cheer",
                "cheer",
                "question",
                "cheer",
            ],
        )
        self.assertEqual(
            a.post(
                "/participate/1", json={"body": "bad", "category": "other"}
            ).status_code,
            422,
        )
        a.post(
            "/participate/1", json={"category": "suggestion", "body": "제안"}
        ).raise_for_status()
        b.post(
            "/participate/1", json={"parent": 9, "body": "동의해요"}
        ).raise_for_status()
        updated = next(
            i["comments"]
            for i in c.get("/archive").json()["items"]
            if i["project"]["id"] == 1
        )
        self.assertEqual(
            [i["category"] for i in updated[-2:]], ["suggestion", "suggestion"]
        )
        for pid, parent in [(2, 3), (1, 999)]:
            self.assertEqual(
                c.post(
                    f"/participate/{pid}", json={"body": "bad", "parent": parent}
                ).status_code,
                400,
            )

    def test_trash(self):
        c = self.client
        h = self.admin_headers()
        enroll(c, "민수")
        for data in [{"like": True}, {"body": "응원"}]:
            c.post("/participate/1", json=data).raise_for_status()
        url = "/manage/1"
        entry = {"title": "수정", "description": "소개", "stage": 4, "team": 3}
        self.assertEqual(c.post("/manage", headers=h, json=entry).status_code, 422)
        self.assertEqual(c.delete(url).status_code, 403)
        self.assertEqual(c.delete(url, headers=h).status_code, 204)
        self.assertEqual(c.post(url + "/restore").status_code, 403)
        self.assertEqual(
            c.post("/manage?pid=1", headers=h, json=entry).status_code, 404
        )
        self.assertEqual(c.post("/participate/1", json={"like": True}).status_code, 404)
        self.assertTrue(
            any(i["project"]["deleted"] for i in c.get("/manage", headers=h).json())
        )
        self.assertEqual(c.post(url + "/restore", headers=h).status_code, 204)
        self.assertFalse(
            any(i["project"]["id"] == 1 for i in c.get("/archive").json()["items"])
        )
        c.post("/manage?pid=1", headers=h, json=entry).raise_for_status()
        item = next(
            i for i in c.get("/archive").json()["items"] if i["project"]["id"] == 1
        )
        self.assertEqual(item["project"]["title"], "수정")
        self.assertTrue(item["liked"])
        self.assertEqual(item["comments"][0]["body"], "응원")

    def test_team_list(self):
        c = self.client
        headers = self.admin_headers()
        member = {
            "name": "수아",
            "leader": True,
            "tasks": "검색 화면",
        }
        data = {
            "title": "팀",
            "description": "소개",
            "team": 2,
            "stage": 1,
            "details": {"members": ["지우 | 개발 | API", member]},
        }
        c.post("/manage?pid=1", headers=headers, json=data).raise_for_status()
        project = next(
            i["project"]
            for i in c.get("/archive").json()["items"]
            if i["project"]["id"] == 1
        )
        self.assertEqual(project["details"]["members"], data["details"]["members"])
        member["name"] = "   "
        self.assertEqual(
            c.post("/manage?pid=1", headers=headers, json=data).status_code, 422
        )

    def test_portfolio(self):
        from .support import enroll

        c = self.client
        h = self.admin_headers()
        enroll(c, "하늘")
        self.assertEqual(c.get("/manage/roster").status_code, 403)
        student = c.get("/manage/roster", headers=h).json()[0]
        self.assertEqual(set(student), {"id", "name", "track", "hint"})
        member = {"name": "다른 이름", "student_id": student["id"]}
        entry = {
            "title": "팀",
            "description": "소개",
            "stage": 1,
            "team": 1,
            "details": {"members": [member]},
        }
        for pid in (1, 2):
            entry["team"] = pid
            c.post(f"/manage?pid={pid}", headers=h, json=entry).raise_for_status()
        items = c.get("/archive").json()["items"]
        linked = [
            i["project"]["details"]["members"][0]
            for i in items
            if i["project"]["id"] in (1, 2)
        ]
        self.assertEqual(
            [(m["name"], m["student_id"]) for m in linked],
            [("하늘", student["id"])] * 2,
        )
        for bad in ([member, member], [dict(member, student_id="0" * 32)]):
            entry["details"]["members"] = bad
            self.assertEqual(
                c.post("/manage?pid=1", headers=h, json=entry).status_code, 422
            )
