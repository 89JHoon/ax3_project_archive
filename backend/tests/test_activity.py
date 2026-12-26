from .support import ArchiveCase, enroll


class ActivityTest(ArchiveCase):
    def test_activity(self):
        a, b = self.client, self.other()
        self.assertEqual(a.get("/me").status_code, 401)
        enroll(a, "A")
        enroll(b, "B")
        for payload in [{"like": True}, {"body": "내 글"}]:
            a.post("/participate/1", json=payload).raise_for_status()
        self.assertEqual(a.get("/me").json()["comments"][0]["body"], "내 글")
        self.assertEqual(a.get("/me").json()["likes"][0]["id"], 1)
        self.assertFalse(b.get("/me").json()["comments"])
        self.assertFalse(b.get("/me").json()["likes"])
        a.delete("/manage/1", headers=self.admin_headers()).raise_for_status()
        self.assertFalse(a.get("/me").json()["comments"])
