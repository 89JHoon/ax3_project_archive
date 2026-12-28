from base64 import b64encode
from io import BytesIO

from PIL import Image

from .support import ArchiveCase


class CoverTest(ArchiveCase):
    def test_upload(self):
        c = self.client
        h = self.admin_headers()
        f = BytesIO()
        Image.new("RGB", (10, 10)).save(f, "PNG")
        data = {
            "title": "표지",
            "team": 1,
            "stage": 1,
            "description": "test",
            "link": "https://example.org",
            "image": b64encode(f.getvalue()).decode(),
        }
        self.assertEqual(
            c.post("/manage", headers=h, json={**data, "image": "abc"}).status_code, 422
        )
        pid = c.post("/manage", headers=h, json=data).raise_for_status().json()
        self.assertEqual(c.get(f"/covers/{pid}").headers["content-type"], "image/jpeg")
        edit = f"/manage?pid={pid}"
        update = {**data, "gallery": [data["image"]] * 2}
        c.post(edit, headers=h, json=update).raise_for_status()

        def images():
            return next(
                i["project"]["gallery"]
                for i in c.get("/archive").json()["items"]
                if i["project"]["id"] == pid
            )

        keys = images()
        self.assertEqual(len(keys), 2)
        self.assertEqual(c.get(keys[0][4:]).headers["content-type"], "image/jpeg")
        self.assertEqual(
            c.post(edit, headers=h, json={**data, "gallery": keys * 2}).status_code, 422
        )
        c.post(edit, headers=h, json={**data, "gallery": keys[::-1]}).raise_for_status()
        self.assertEqual(images(), keys[::-1])
        c.post(edit, headers=h, json={**data, "gallery": keys[:1]}).raise_for_status()
        self.assertEqual(c.get(keys[1][4:]).status_code, 404)
        c.delete(f"/manage/{pid}", headers=h).raise_for_status()
        self.assertEqual(c.get(f"/covers/{pid}").status_code, 404)
        self.assertEqual(c.get(keys[0][4:]).status_code, 404)
