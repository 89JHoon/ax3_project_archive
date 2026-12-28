from .support import ArchiveCase, enroll


class CommunityTest(ArchiveCase):
    def test_announcements(self):
        c = self.client
        h = self.admin_headers()
        url = "/manage/announcements"
        post = {"title": "공지", "body": "테스트"}
        self.assertEqual(c.post(url, json=post).status_code, 403)
        nid = c.post(url, json=post, headers=h).raise_for_status().json()
        c.post(
            url + "?nid=" + str(nid), headers=h, json={**post, "body": "수정"}
        ).raise_for_status()
        self.assertEqual(c.get("/announcements").json()[0]["body"], "수정")
        c.delete(url + "/" + str(nid), headers=h).raise_for_status()
        self.assertEqual(c.get("/announcements").json(), [])

    def test_report(self):
        c = self.client
        h = self.admin_headers()
        payload = {"project": 1, "reason": "권리 침해"}
        self.assertEqual(
            c.post("/reports", json={**payload, "comment": 1}).status_code, 401
        )
        enroll(c, "신고자")
        author = self.other()
        enroll(author, "작성자")
        author.post("/participate/1", json={"body": "테스트"}).raise_for_status()
        url = "/manage/reports"
        self.assertEqual(c.get(url).status_code, 403)
        comment = {**payload, "comment": 1}
        self.assertEqual(author.post("/reports", json=comment).status_code, 403)
        self.assertEqual(
            c.post("/reports", json={**comment, "project": 2}).status_code, 404
        )
        c.post("/reports", json=comment).raise_for_status()
        self.assertEqual(c.post("/reports", json=comment).status_code, 409)
        self.assertNotIn("reporter", c.get(url, headers=h).json()[0])
        c.post(url + "/1/hide", headers=h).raise_for_status()
        self.assertEqual(c.get(url, headers=h).json()[0]["body"], "")
        self.assertEqual(c.post("/reports", json=payload).status_code, 422)
        author.post("/participate/1", json={"body": "다른 댓글"}).raise_for_status()
        c.post("/reports", json={**payload, "comment": 2}).raise_for_status()
        c.post(url + "/2/dismiss", headers=h).raise_for_status()
        self.assertIn(
            1, [i["project"]["id"] for i in c.get("/archive").json()["items"]]
        )
