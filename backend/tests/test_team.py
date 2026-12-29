from base64 import b64encode
from io import BytesIO

from PIL import Image

from .support import ArchiveCase, enroll


class TeamTests(ArchiveCase):
    def test_share(self):
        a, b = self.client, self.other()
        h = self.admin_headers()
        for c, name in [(a, "A"), (b, "B")]:
            enroll(c, name)
            c.headers["X-AX-Management"] = "1"
        for m in a.get("/manage/students", headers=h).json():
            a.put(
                "/manage/permissions/" + m["id"], headers=h, json={"permission": "own"}
            ).raise_for_status()
        buffer = BytesIO()
        Image.new("RGB", (20, 50)).save(buffer, "PNG")
        encoded = b64encode(buffer.getvalue()).decode()
        data = {
            "title": "팀",
            "description": "테스트",
            "details": {"overview": "기획 배경\n사용 방법"},
            "stage": 1,
            "team": 1,
            "published": False,
            "link": "https://example.com",
            "image": encoded,
            "gallery": [encoded],
        }
        pid = a.post("/manage", json=data).raise_for_status().json()
        feature = a.get("/manage").json()[0]["project"]["gallery"][0]
        self.assertEqual(a.get(feature[4:]).status_code, 404)
        self.assertEqual(a.get(f"/covers/{pid}").status_code, 404)
        previews = [
            f"/manage/preview/{pid}/{key}" for key in ("cover", feature.split("/")[-1])
        ]
        for path in previews:
            self.assertEqual(self.other().get(path).status_code, 403)
            self.assertEqual(b.get(path).status_code, 404)
            self.assertEqual(a.get(path).headers["content-type"], "image/jpeg")
            self.assertEqual(a.get(path, headers=h).status_code, 200)
        url = f"/manage/{pid}/team/" + b.get("/auth/profile").json()["memberCode"]
        self.assertEqual(b.put(url).status_code, 403)
        a.put(url).raise_for_status()
        for path in previews:
            self.assertEqual(b.get(path).status_code, 200)
        data["gallery"] = [feature]
        self.assertTrue(b.get("/manage").json()[0]["project"]["shared"])
        b.post(f"/manage?pid={pid}", json=data).raise_for_status()
        project = a.get("/manage").json()[0]["project"]
        self.assertEqual(project["description"], "테스트")
        self.assertEqual(project["details"]["overview"], "기획 배경\n사용 방법")
        self.assertEqual(b.delete(f"/manage/{pid}").status_code, 404)
        self.assertEqual(b.delete(url).status_code, 403)
        a.delete(url).raise_for_status()
        for path in previews:
            self.assertEqual(b.get(path).status_code, 404)
        self.assertEqual(b.post(f"/manage?pid={pid}", json=data).status_code, 404)

    def test_existing_link_grants_edit_only_while_eligible(self):
        root, user = self.client, self.other()
        h = self.admin_headers()
        enroll(user, "수아")
        user.headers["X-AX-Management"] = "1"
        uid = root.get("/manage/students", headers=h).json()[0]["id"]
        sid = root.get("/manage/roster", headers=h).json()[0]["id"]

        def grant(level):
            root.put(
                f"/manage/permissions/{uid}", headers=h, json={"permission": level}
            ).raise_for_status()

        buf = BytesIO()
        Image.new("RGB", (10, 10)).save(buf, "PNG")
        data = {
            "title": "기존 프로젝트",
            "team": 1,
            "stage": 1,
            "description": "소개",
            "link": "https://example.com",
            "image": b64encode(buf.getvalue()).decode(),
            "published": False,
            "details": {"members": ["이전 팀원", {"name": "수아", "student_id": sid}]},
        }
        pid = root.post("/manage", headers=h, json=data).raise_for_status().json()
        edit = f"/manage?pid={pid}"
        preview = f"/manage/preview/{pid}/cover"
        self.assertEqual(user.get("/me").json()["projects"], [])
        self.assertEqual(user.post(edit, json=data).status_code, 403)
        grant("own")
        self.assertEqual([p["id"] for p in user.get("/me").json()["projects"]], [pid])
        self.assertTrue(user.get("/manage").json()[0]["project"]["shared"])
        user.get(preview).raise_for_status()
        user.post(edit, json={**data, "published": True}).raise_for_status()
        self.assertTrue(user.get("/me").json()["projects"][0]["published"])
        self.assertEqual(user.delete(f"/manage/{pid}").status_code, 404)
        self.assertEqual(user.get(f"/manage/{pid}/team").status_code, 403)
        grant("member")
        self.assertEqual(user.get("/me").json()["projects"], [])
        self.assertEqual(user.post(edit, json=data).status_code, 403)
        self.assertEqual(user.get(preview).status_code, 403)
        grant("own")
        root.post(
            edit, headers=h, json={**data, "details": {"members": [{"name": "수아"}]}}
        ).raise_for_status()
        self.assertEqual(user.get("/manage").json(), [])
        self.assertEqual(user.get("/me").json()["projects"], [])
        self.assertEqual(user.post(edit, json=data).status_code, 404)
        self.assertEqual(user.get(preview).status_code, 404)
