import unittest

from src.archive.domain.rules import EmptyMessage, Message, Parent, WrongThread


class MessageTest(unittest.TestCase):
    def test_replies_inherit_category(self):
        message = Message.create(1, "  답글  ", "question", 10, Parent(1, "cheer"))
        self.assertEqual(message, Message("답글", "cheer", 10))

    def test_invalid_messages(self):
        with self.assertRaises(EmptyMessage):
            Message.create(1, "   ", "question", 0, None)
        with self.assertRaises(WrongThread):
            Message.create(1, "답글", "question", 10, Parent(2, "question"))
