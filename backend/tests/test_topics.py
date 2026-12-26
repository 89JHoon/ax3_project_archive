from .support import ArchiveCase, enroll


class TopicTests(ArchiveCase):
    def test_special_topic_and_edit(self):
        c = self.client
        h = self.admin_headers()
        topics = c.get("/archive").json()["topics"]
        self.assertEqual([t["number"] for t in topics], [1, 2, 3, 4, 5, None])
        self.assertEqual([t["id"] for t in topics[:5]], [1, 2, 3, 4, 5])
        special = topics[-1]
        self.assertEqual(special["title"], "AI Kaggle 프로젝트")
        entry = {
            "title": "Kaggle",
            "stage": special["id"],
            "description": "예측",
            "team": 1,
            "link": "https://example.org",
            "cover": "https://example.org/cover",
        }
        c.post("/manage", headers=h, json=entry).raise_for_status()
        self.assertEqual(
            c.post("/manage", headers=h, json={**entry, "stage": 999}).status_code, 422
        )
        path = "/manage/topics"
        data = {"title": "추가 주제", "description": "소개"}
        self.assertEqual(
            c.post(path, headers=h, json={**data, "number": 1}).status_code, 409
        )
        self.assertEqual(len(c.post(path, headers=h, json=data).json()), 7)
        c.post(
            path + "?tid=" + str(special["id"]),
            headers=h,
            json={**special, "title": "Kaggle 실습"},
        ).raise_for_status()
        archive = c.get("/archive").json()
        stage = archive["items"][0]["project"]["stage"]
        self.assertEqual(
            next(t["title"] for t in archive["topics"] if t["id"] == stage),
            "Kaggle 실습",
        )
        enroll(c, "팀원")
        member = c.get("/manage/students", headers=h).json()[0]
        c.put(
            "/manage/permissions/" + member["id"], headers=h, json={"permission": "own"}
        ).raise_for_status()
        self.assertEqual(
            c.post(path, headers={"X-AX-Management": "1"}, json=data).status_code, 403
        )
