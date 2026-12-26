import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
with patch.dict(os.environ, DATABASE_URL="sqlite://"):
    import main


class DetailsTest(unittest.TestCase):
    @patch.dict(os.environ, ADMIN_KEY="test-key")
    def test_details(self):
        with TemporaryDirectory() as folder, TestClient(main.app) as client:
            engine = create_engine(f"sqlite:///{folder}/db")
            main.Base.metadata.create_all(engine)
            def session():
                with Session(engine) as db:
                    yield db
            main.app.dependency_overrides[main.session] = session
            self.addCleanup(main.app.dependency_overrides.pop, main.session)
            headers = {"Authorization": "Bearer test-key"}
            details = dict(members=["A | 디자인"], stack=["Next.js"], features=["검색"],
                           screenshots=["https://example.org/1.png","https://example.org/2.png"],
                           github="https://github.com/example/example",
                           notion="https://team.notion.site/project")
            entry = dict(title="Test", stage=1, team=2, description="demo", details=details,
                         link="https://example.org", cover="https://example.org/cover.png")
            result = client.post("/manage", json=entry, headers=headers)
            result.raise_for_status()
            url = f"/manage?pid={result.json()}"
            self.assertEqual(client.get("/archive").json()["items"][0]["project"]["details"], details)
            details["notion"] = "https://app.notion.com/p/demo"
            client.post(url, json=entry, headers=headers).raise_for_status()
            self.assertEqual(client.get("/manage", headers=headers).json()[0]["project"]["details"], details)
            for field, value in [("notion","https://notion.so.example.org/a"),
                                 ("github","https://example.org/a/b"),("screenshots",["javascript:bad"])]:
                invalid = dict(entry, details={**details,field:value})
                self.assertEqual(client.post(url,json=invalid,headers=headers).status_code,422)
            engine.dispose()
