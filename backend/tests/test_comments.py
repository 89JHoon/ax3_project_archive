from .support import ArchiveCase, enroll


class CommentTests(ArchiveCase):
    def test_edit_delete(self):
        c, b = self.client, self.other()
        enroll(c, "A")
        enroll(b, "B")
        c.post("/participate/1", json={"body": "안녕"}).raise_for_status()
        b.post("/participate/1", json={"parent": 1, "body": "답글"}).raise_for_status()
        url = "/comments/1"
        self.assertEqual(b.patch(url, json={"body": "fake"}).status_code, 403)
        self.assertEqual(b.delete(url).status_code, 403)
        c.patch(url, json={"body": "수정"}).raise_for_status()
        c.delete(url).raise_for_status()
        rows = next(
            i for i in b.get("/archive").json()["items"] if i["project"]["id"] == 1
        )["comments"]
        self.assertTrue(rows[0]["deleted"])
        self.assertTrue(rows[1]["mine"])
        self.assertEqual(b.delete("/manage/comments/2").status_code, 403)
        c.delete("/manage/comments/2", headers=self.admin_headers()).raise_for_status()
