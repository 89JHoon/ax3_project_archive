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
