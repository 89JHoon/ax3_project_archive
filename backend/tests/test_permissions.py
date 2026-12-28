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

    def test_google_root(self):
        from dataclasses import replace

        a, b = self.other(), self.other()
        enroll(a, "A")
        headers = self.admin_headers()
        uid = self.client.get("/manage/students", headers=headers).json()[0]["id"]

        def restart(member_id):
            self.app.state.settings = replace(
                self.app.state.settings, initial_root_id=member_id
            )
            self.other()

        restart(uid[:10])
        self.assertEqual(a.get("/manage").status_code, 403)
        restart(uid)
        enroll(b, "B")
        second = next(
            m["id"]
            for m in self.client.get("/manage/students", headers=headers).json()
            if m["id"] != uid
        )
        restart(second)
        self.assertEqual(b.get("/manage").status_code, 403)
        a.headers.update({"X-AX-Management": "1"})
        self.assertEqual(a.get("/manage").headers["X-AX-Scope"], "root")
        members = a.get("/manage/students").json()
        paths = {m["permission"]: "/manage/permissions/" + m["id"] for m in members}
        grant = {"permission": "admin"}
        self.assertEqual(
            a.put(
                paths["member"], headers={"X-AX-Management": ""}, json=grant
            ).status_code,
            403,
        )
        self.assertEqual(
            a.put(paths["member"], json={"permission": "root"}).status_code, 422
        )
        self.assertEqual(a.post("/manage/students/" + uid + "/delete").status_code, 403)
        self.assertEqual(a.put(paths["root"], json=grant).status_code, 404)
        a.put(paths["member"], json=grant).raise_for_status()
        self.assertEqual(b.get("/manage").headers["X-AX-Scope"], "admin")
        b.headers.update({"X-AX-Management": "1"})
        for requested in ("매니저", "튜터"):
            for client, name in [(a, "A"), (b, "B")]:
                client.post(
                    "/auth/profile",
                    json={"name": name, "track": "AX3", "role": requested},
                ).raise_for_status()
            path = f"/manage/students/{uid}/approve?requested={requested}"
            self.assertEqual(
                b.post(
                    f"/manage/students/{second}/approve?requested={requested}"
                ).status_code,
                403,
            )
            self.assertEqual(b.post(path).status_code, 403)
            self.assertEqual(self.client.post(path, headers=headers).status_code, 403)
            self.assertEqual(
                [
                    m["id"]
                    for m in a.get("/manage/students").json()
                    if m["can_self_approve"]
                ],
                [uid],
            )
            self.assertEqual(a.post(path).status_code, 204)
            self.assertEqual(a.post(path).status_code, 409)
            self.assertEqual(
                a.get("/auth/profile").json()["profile"]["role"], requested
            )
            self.assertEqual(a.get("/manage").headers["X-AX-Scope"], "root")
        a.post("/auth/logout").raise_for_status()
        self.assertEqual(a.get("/manage").status_code, 403)
