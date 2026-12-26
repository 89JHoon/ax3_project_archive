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
                           github="https://github.com/example/example",
                           notion="https://team.notion.site/project")
            entry = dict(title="Test", stage=1, team=2, description="demo", details=details,
                         link="https://example.org", cover="https://example.org/cover.png")
            result = client.post("/manage", json=entry, headers=headers)
            result.raise_for_status()
            url = f"/manage?pid={result.json()}"
            project = client.get("/archive").json()["items"][0]["project"]
            self.assertEqual(project["cover"], entry["cover"])
            self.assertEqual(project["details"], details)
            details["notion"] = "https://app.notion.com/p/demo"
            client.post(url, json=entry, headers=headers).raise_for_status()
            self.assertEqual(client.get("/manage", headers=headers).json()[0]["project"]["details"], details)
            for field, value in [("notion","https://notion.so.example.org/a"),
                                 ("github","https://example.org/a/b")]:
                invalid = dict(entry, details={**details,field:value})
                self.assertEqual(client.post(url,json=invalid,headers=headers).status_code,422)
            engine.dispose()

    def test_multiple_conversations(self):
        with TemporaryDirectory() as folder:
            engine = create_engine(f"sqlite:///{folder}/threads.db")
            main.Base.metadata.create_all(engine)
            with Session(engine) as db:
                db.add_all([main.Project(id=1), main.Project(id=2)])
                db.commit()

            def session():
                with Session(engine) as db:
                    yield db

            with patch.dict(main.app.dependency_overrides, {main.session:session}):
                a,b,c = [TestClient(main.app) for _ in range(3)]
                for client in (a,b,c):
                    self.addCleanup(client.close)
                for client,name,body,parent in [
                    (a,'민수','첫 질문',0),(b,'지우','다른 질문',0),
                    (b,'','첫 댓글',1),(c,'수아','두 번째 댓글',1),
                    (a,'','추가 질문',3),(c,'','추가 답변',5),
                    (a,'','다른 질문의 댓글',2),(b,'','두 번째 답글',3)]:
                    client.post('/participate/1',json=dict(name=name,body=body,parent=parent,category='cheer' if body=='첫 질문' else 'question')).raise_for_status()
                data = c.get('/archive').json()['items']
                comments = next(i['comments'] for i in data if i['project']['id']==1)
                self.assertEqual([i['parent'] for i in comments],[None,None,1,1,3,5,2,3])
                self.assertEqual([i['name'] for i in comments],['민수','지우','지우','수아','민수','수아','민수','지우'])
                self.assertEqual([i['category'] for i in comments],
                                 ['cheer','question','cheer','cheer','cheer','cheer','question','cheer'])
                self.assertEqual(a.post('/participate/1',json=dict(body='bad',category='other')).status_code,422)
                a.post('/participate/1',json={'category':'suggestion','body':'제안'}).raise_for_status()
                b.post('/participate/1',json={'parent':9,'body':'동의해요'}).raise_for_status()
                updated = next(i['comments'] for i in c.get('/archive').json()['items'] if i['project']['id']==1)
                self.assertEqual([i['category'] for i in updated[-2:]],['suggestion','suggestion'])
                for pid,parent in [(2,3),(1,999)]:
                    self.assertEqual(c.post(f'/participate/{pid}',json=dict(body='bad',parent=parent)).status_code,400)
            engine.dispose()
