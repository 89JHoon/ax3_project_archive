from dataclasses import dataclass
from typing import Optional


class MissingProject(Exception):
    pass


class UnknownVisitor(Exception):
    pass


class WrongThread(Exception):
    pass


class EmptyMessage(Exception):
    pass


@dataclass(frozen=True)
class Parent:
    project: int
    category: str


@dataclass(frozen=True)
class Message:
    body: str
    category: str
    parent: Optional[int]

    @classmethod
    def create(cls, project, body, category, parent_id, parent):
        if not body.strip():
            raise EmptyMessage
        if parent_id:
            if parent is None or parent.project != project:
                raise WrongThread
            category = parent.category
        return cls(body.strip(), category, parent_id or None)
