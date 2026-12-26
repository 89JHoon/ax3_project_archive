import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from fastapi.testclient import TestClient

# Import the app only after replacing the database URL. Never seed a real DB.
sandbox = TemporaryDirectory()
with patch.dict(os.environ, DATABASE_URL=f"sqlite:///{sandbox.name}/test.db"):
    from main import app, engine


def tearDownModule():
    engine.dispose()
    sandbox.cleanup()


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def item(self, pid):
        return next(i for i in self.client.get('/archive').json()['items']
                    if i['project']['id'] == pid)

    @patch.dict(os.environ, ADMIN_KEY='test-only')
    def test_like_privacy_and_toggle(self):
        self.assertEqual(self.client.get('/manage').status_code, 403)
        url = '/participate/1'
        self.assertEqual(self.client.post(url, json={'like': True}).status_code, 401)
        self.client.post(url, json={'like': True, 'name': 'visitor-A'}).raise_for_status()
        self.assertTrue(self.item(1)['liked'])
        with TestClient(app) as other:
            self.assertNotIn('visitor-A', other.get('/archive').text)
        admin = self.client.get('/manage', headers={'Authorization': 'Bearer test-only'})
        self.assertIn('visitor-A', admin.text)
        self.client.post(url, json={'like': True}).raise_for_status()
        self.assertEqual(self.item(1)['likes'], 0)

    def test_reply_stays_on_project(self):
        url = '/participate/2'
        self.client.post(url, json={'name': '작성자', 'body': '질문'}).raise_for_status()
        question = self.item(2)['comments'][-1]
        reply = {'body': '답변', 'parent': question['id']}
        self.assertEqual(self.client.post('/participate/3', json=reply).status_code, 400)
        self.client.post(url, json=reply).raise_for_status()
        self.assertEqual(self.item(2)['comments'][-1]['parent'], question['id'])

    @patch.dict(os.environ, ADMIN_KEY='test-only')
    def test_unpublished_project(self):
        entry = dict(title='초안', stage=5, team=1, description='draft',
                     link='https://example.org', cover='https://example.org/image', published=False)
        self.assertEqual(self.client.post('/manage', json=entry).status_code, 403)
        response = self.client.post('/manage', json=entry, headers={'Authorization':'Bearer test-only'})
        response.raise_for_status()
        self.assertNotIn('초안', self.client.get('/archive').text)
        self.assertEqual(self.client.post(f'/participate/{response.json()}',
                                          json={'name':'A','like':True}).status_code, 404)
