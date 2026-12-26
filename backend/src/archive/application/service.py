from secrets import token_urlsafe

from ..domain.rules import Message, MissingProject, UnknownVisitor
from ..infrastructure.repository import ArchiveRepository


class ArchiveService:
    def __init__(self, db):
        self.db = db
        self.repo = ArchiveRepository(db)

    async def archive(self, token):
        name = await self.repo.visitor_name(token)
        projects = await self.repo.projects()
        items = {
            pid: {"project": p, "likes": 0, "liked": False, "comments": []}
            for pid, p in projects.items()
        }
        for pid, mine in await self.repo.public_likes(token):
            if pid in items:
                items[pid]["likes"] += 1
                items[pid]["liked"] |= mine
        for row in await self.repo.comments():
            message = dict(row)
            pid = message.pop("project")
            if pid in items:
                items[pid]["comments"].append(message)
        return {"name": name or "", "items": list(items.values())}

    async def manage(self):
        projects = await self.repo.projects(public=False)
        items = {pid: {"project": p, "names": []} for pid, p in projects.items()}
        for pid, name in await self.repo.liker_names():
            if pid in items:
                items[pid]["names"].append(name)
        return list(items.values())

    async def save(self, pid, fields):
        async with self.db.begin():
            details = fields.pop("details", None)
            saved = await self.repo.save(pid, fields, details)
            if saved is None:
                raise MissingProject
            return saved

    async def participate(self, pid, token, *, name, body, category, parent, like):
        async with self.db.begin():
            if not await self.repo.published(pid):
                raise MissingProject
            new_token = None
            if not await self.repo.visitor_name(token):
                if not name.strip():
                    raise UnknownVisitor
                new_token = token = token_urlsafe(32)
                await self.repo.register(token, name.strip())
            if like:
                await self.repo.toggle_like(pid, token)
            else:
                original = await self.repo.parent(parent) if parent else None
                message = Message.create(pid, body, category, parent, original)
                self.repo.add_message(pid, token, message)
            return new_token
