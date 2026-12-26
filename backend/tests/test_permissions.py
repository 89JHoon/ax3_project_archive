from .support import ArchiveCase, enroll


class PermissionsTest(ArchiveCase):
    def test_owner_scope_and_revocation(self):
        root = self.client
        headers = self.admin_headers()
        a, b = self.other(), self.other()
        for c in (a, b):
            enroll(c, "A" if c is a else "B")
            c.headers.update({"X-AX-Management": "1"})
            self.assertEqual(c.get("/manage").status_code, 403)
        members = root.get("/manage/students", headers=headers).json()
        paths = ["/manage/permissions/" + m["id"] for m in members]
        for path in paths:
            root.put(
                path, headers=headers, json={"permission": "own"}
            ).raise_for_status()
        entry = {
            "title": "내 프로젝트",
            "stage": 2,
            "team": 3,
            "link": "https://example.org",
            "description": "test",
            "cover": "https://example.org/a",
            "published": False,
            "owner": members[1]["id"],
        }
        self.assertEqual(a.get("/manage").headers["X-AX-Scope"], "own")
        self.assertEqual(a.get("/manage/students").status_code, 403)
        self.assertEqual(
            a.post("/manage/options", json={"kind": "role", "label": "x"}).status_code,
            403,
        )
        pid = a.post("/manage", json=entry).json()
        self.assertEqual(a.get("/manage").json()[0]["project"]["id"], pid)
        self.assertEqual(b.get("/manage").json(), [])
        path = f"/manage/{pid}"
        edit = f"/manage?pid={pid}"
        self.assertEqual(b.post(edit, json=entry).status_code, 404)
        self.assertEqual(b.delete(path).status_code, 404)
        a.post(edit, json=entry).raise_for_status()
        a.delete(path).raise_for_status()
        self.assertEqual(b.post(path + "/restore").status_code, 404)
        root.put(
            paths[1], headers=headers, json={"permission": "admin"}
        ).raise_for_status()
        b.post(path + "/restore").raise_for_status()
        b.get("/manage/students").raise_for_status()
        self.assertEqual(b.put(paths[0], json={"permission": "admin"}).status_code, 403)
        root.put(
            paths[0], headers=headers, json={"permission": "member"}
        ).raise_for_status()
        self.assertEqual(a.post(edit, json=entry).status_code, 403)
        self.assertEqual(a.get("/manage").status_code, 403)
        self.assertEqual(
            b.delete(path, headers={"X-AX-Management": ""}).status_code, 403
        )
        b.post("/auth/logout").raise_for_status()
        self.assertEqual(b.get("/manage").status_code, 403)
