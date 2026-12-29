from ..domain.identifiers import portfolio_id
from ..domain.rules import Message, MissingProject, UnknownVisitor
from ..infrastructure.repository import ArchiveRepository
from .identity import digest


class InvalidMember(Exception):
    pass


class InvalidTopic(Exception):
    pass


class ArchiveService:
    def __init__(self, db):
        self.db = db
        self.repo = ArchiveRepository(db)

    async def roster(self):
        return [
            {
                "id": portfolio_id(token),
                "name": name,
                "track": track,
                "hint": digest(token)[:10][-6:],
            }
            for token, name, track in await self.repo.roster()
        ]

    async def save_topic(self, tid, fields):
        async with self.db.begin():
            if not await self.repo.save_topic(tid, fields):
                return None
        return await self.repo.topics()

    async def projects_with_names(self, **filters):
        projects = await self.repo.projects(**filters)
        linked = [
            m
            for project in projects.values()
            for m in (project["details"] or {}).get("members", [])
            if isinstance(m, dict) and m.get("student_id")
        ]
        if linked:
            names = {
                portfolio_id(token): (name, deleted)
                for token, name, deleted in await self.repo.student_names()
            }
            for member in linked:
                member["name"], deleted = names.get(
                    member["student_id"], (member["name"], None)
                )
                if deleted is not None and filters.get("public", True):
                    member.pop("student_id")
        return projects

    async def archive(self, token, guest=""):
        name = await self.repo.visitor_name(token)
        projects = await self.projects_with_names()
        items = {
            pid: {"project": p, "likes": 0, "liked": False, "comments": []}
            for pid, p in projects.items()
        }
        for pid, mine in await self.repo.public_likes(token or guest):
            if pid in items:
                items[pid]["likes"] += 1
                items[pid]["liked"] |= mine
        for row in await self.repo.comments(token):
            message = dict(row)
            if not message["body"]:
                message.update(
                    deleted=True,
                    mine=False,
                    name="삭제된 사용자",
                    role=None,
                    track=None,
                    body="삭제된 댓글입니다.",
                )
            pid = message.pop("project")
            if pid in items:
                items[pid]["comments"].append(message)
        track, role, permission = await self.repo.visitor_labels(token)
        return {
            "track": track,
            "role": role,
            "permission": permission,
            "name": name or "",
            "items": list(items.values()),
            "topics": await self.repo.topics(),
        }

    async def manage(self, access):
        projects = await self.projects_with_names(
            public=False, owner=access[1] if access[0] == "own" else None
        )
        items = {pid: {"project": p, "names": []} for pid, p in projects.items()}
        if access[0] == "own":
            return list(items.values())
        for pid, name in await self.repo.liker_names():
            if pid in items:
                items[pid]["names"].append(name)
        return list(items.values())

    async def set_deleted(self, pid, deleted, access):
        async with self.db.begin():
            if not await self.repo.set_deleted(pid, deleted, access):
                raise MissingProject

    async def save(self, pid, fields, access):
        async with self.db.begin():
            if await self.repo.topic(fields["stage"]) is None:
                raise InvalidTopic
            details = fields.pop("details", None)
            linked = [
                m
                for m in (details or {}).get("members", [])
                if isinstance(m, dict) and m.get("student_id")
            ]
            if linked:
                students = {s["id"]: s["name"] for s in await self.roster()}
                if pid and any(m["student_id"] not in students for m in linked):
                    existing = {
                        m.get("student_id")
                        for m in await self.repo.existing_members(pid)
                        if isinstance(m, dict)
                    }
                    for token, name, _ in await self.repo.student_names():
                        key = portfolio_id(token)
                        if key in existing:
                            students[key] = name
                seen = set()
                for member in linked:
                    key = member["student_id"]
                    if key in seen or key not in students:
                        raise InvalidMember
                    seen.add(key)
                    member["name"] = students[key]
            saved = await self.repo.save(pid, fields, details, access)
            if saved is None:
                raise MissingProject
            return saved

    async def participate(self, pid, token, *, body, category, parent, like):
        async with self.db.begin():
            if not await self.repo.published(pid):
                raise MissingProject
            if not token or not await self.repo.visitor_name(token):
                if like and token and token.startswith("guest:"):
                    await self.repo.register(token, "비회원")
                else:
                    raise UnknownVisitor
            if like:
                await self.repo.toggle_like(pid, token)
            else:
                original = await self.repo.parent(parent) if parent else None
                message = Message.create(pid, body, category, parent, original)
                track, role, permission = await self.repo.visitor_labels(token)
                await self.repo.add_message(pid, token, message, track, role)

    async def activity(self, visitor):
        track, role, permission = await self.repo.visitor_labels(visitor)
        projects = await self.repo.projects(public=False, owner=visitor)
        mine = [
            {k: p[k] for k in ("id", "title", "published", "shared")}
            for p in projects.values()
            if not p["deleted"]
            and (p["published"] or permission in ("admin", "own", "root"))
            and (not p["shared"] or permission in ("admin", "own", "root"))
        ]
        liked, comments = await self.repo.activity(visitor)
        return {
            "name": await self.repo.visitor_name(visitor),
            "track": track,
            "role": role,
            "permission": permission,
            "projects": mine,
            "likes": liked,
            "comments": comments,
        }
