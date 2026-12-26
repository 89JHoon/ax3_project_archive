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
        c.delete(f"/manage/{pid}", headers=h).raise_for_status()
        self.assertEqual(c.get(f"/covers/{pid}").status_code, 404)
