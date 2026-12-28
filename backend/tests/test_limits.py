from unittest.mock import patch

from .support import ArchiveCase, enroll


class LimitsTest(ArchiveCase):
    def test_spam(self):
        c = self.client
        enroll(c, "작성자")
        url = "/participate/1"
        data = {"body": "안녕 하세요"}
        self.assertEqual(
            c.post(
                url, json=data, headers={"Sec-Fetch-Site": "cross-site"}
            ).status_code,
            403,
        )
        with patch("src.archive.presentation.limits.monotonic", return_value=1):
            c.post(url, json=data).raise_for_status()
            retry = c.post(url, json={"body": " 안녕   하세요 "})
            self.assertEqual(retry.status_code, 429)
            self.assertEqual(retry.headers["Retry-After"], "15")
            c.post(url, json={"like": True}).raise_for_status()
        with patch("src.archive.presentation.limits.monotonic", return_value=16):
            c.post(url, json=data).raise_for_status()
            for i in range(9):
                c.post(url, json={"body": str(i)}).raise_for_status()
            self.assertEqual(c.post(url, json={"body": "다음"}).status_code, 429)
        with patch("src.archive.presentation.limits.monotonic", return_value=77):
            c.post(url, json=data).raise_for_status()
