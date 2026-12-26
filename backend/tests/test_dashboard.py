from .support import ArchiveCase, enroll


class DashboardTest(ArchiveCase):
    def test_summary(self):
        c = self.client
        h = self.admin_headers()
        path = "/manage/dashboard"
        self.assertEqual(c.get(path).status_code, 403)
        enroll(c, "테스트")
        member = c.get("/manage/students", headers=h).json()[0]
        c.put(
            "/manage/permissions/" + member["id"], headers=h, json={"permission": "own"}
        ).raise_for_status()
        self.assertEqual(c.get(path).status_code, 403)
        for payload in [
            {"like": True},
            {"body": "첫 질문"},
            {"body": "답변", "parent": 1},
        ]:
            c.post("/participate/1", json=payload).raise_for_status()
        data = c.get(path, headers=h).raise_for_status().json()
        self.assertEqual((data["members"], data["published"]), (1, 3))
        row = next(p for p in data["projects"] if p["id"] == 1)
        self.assertEqual((row["likes"], row["comments"]), (1, 2))
        c.delete("/comments/2").raise_for_status()
        self.assertEqual(
            sum(p["comments"] for p in c.get(path, headers=h).json()["projects"]), 1
        )
        c.delete("/manage/1", headers=h).raise_for_status()
        data = c.get(path, headers=h).json()
        self.assertEqual((data["published"], data["trash"]), (2, 1))
        self.assertEqual(sum(p["likes"] for p in data["projects"]), 0)
