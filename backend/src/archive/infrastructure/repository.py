from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..domain.rules import Message, Parent
from .models import (
    Collaborator,
    Comment,
    CoverImage,
    Like,
    Project,
    ProjectDetails,
    Student,
    Topic,
    Visitor,
)


class ArchiveRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def topics(self):
        return (
            await self.db.scalars(
                select(Topic).order_by(Topic.number.is_(None), Topic.number, Topic.id)
            )
        ).all()

    async def topic(self, tid):
        return await self.db.get(Topic, tid)

    async def save_topic(self, tid, fields):
        topic = await self.topic(tid) if tid else Topic()
        if not topic:
            return False
        for k, v in fields.items():
            setattr(topic, k, v)
        self.db.add(topic)
        return True

    async def visitor_name(self, token):
        if not token:
            return None
        return await self.db.scalar(select(Visitor.name).where(Visitor.token == token))

    async def projects(self, public=True, owner=None):
        query = (
            select(Project, ProjectDetails.data)
            .outerjoin(ProjectDetails)
            .order_by(Project.id.desc())
        )
        if owner is not None:
            shared = select(Collaborator.project).where(Collaborator.visitor == owner)
            query = query.where(
                (Project.owner == owner) | ((Project.id.in_(shared)) & ~Project.deleted)
            )
        if public:
            query = query.where(Project.published)
        result = {}
        for p, details in await self.db.execute(query):
            result[p.id] = {
                "id": p.id,
                "title": p.title,
                "stage": p.stage,
                "team": p.team,
                "team_name": p.team_name,
                "description": p.description,
                "link": p.link,
                "cover": p.cover,
                "published": p.published,
                "deleted": p.deleted,
                "shared": owner is not None and p.owner != owner,
                "details": details,
            }
        return result

    async def public_likes(self, token):
        return await self.db.execute(
            select(Like.project, Like.visitor == token)
            .join(Project)
            .where(Project.published)
        )

    async def comments(self, token):
        query = (
            select(
                Comment.project,
                Comment.id,
                Comment.body,
                (Comment.visitor == token).label("mine"),
                Comment.track,
                Comment.role,
                Comment.parent,
                Comment.category,
                Visitor.name,
            )
            .select_from(Comment)
            .join(Visitor, Visitor.token == Comment.visitor)
            .join(Project, Project.id == Comment.project)
            .where(Project.published)
            .order_by(Comment.id)
        )
        return (await self.db.execute(query)).mappings()

    async def liker_names(self):
        return await self.db.execute(select(Like.project, Visitor.name).join(Visitor))

    async def published(self, pid):
        return await self.db.scalar(select(Project.published).where(Project.id == pid))

    async def register(self, token, name):
        self.db.add(Visitor(token=token, name=name))
        await self.db.flush()

    async def toggle_like(self, pid, token):
        old = await self.db.get(Like, (pid, token))
        if old:
            await self.db.delete(old)
        else:
            self.db.add(Like(project=pid, visitor=token))

    async def change_comment(self, cid, visitor, body, moderate):
        row = await self.db.get(Comment, cid, with_for_update=True)
        if (
            not row
            or not row.body
            or (
                not moderate
                and (
                    not visitor
                    or row.visitor != visitor
                    or not await self.published(row.project)
                )
            )
        ):
            return False
        row.body = body
        return True

    async def parent(self, cid):
        row = await self.db.get(Comment, cid)
        return Parent(row.project, row.category) if row and row.body else None

    async def visitor_labels(self, token):
        if not token:
            return None, None, "member"
        result = await self.db.execute(
            select(Student.track, Student.role, Student.permission).where(
                Student.visitor == token
            )
        )
        return result.first() or (None, None, "member")

    def add_message(self, pid, token, message: Message, track, role):
        self.db.add(
            Comment(
                project=pid,
                visitor=token,
                body=message.body,
                track=track,
                role=role,
                category=message.category,
                parent=message.parent,
            )
        )

    async def set_deleted(self, pid, deleted, access):
        project = await self.db.get(Project, pid, with_for_update=True)
        if (
            project is None
            or project.deleted == deleted
            or (access[0] == "own" and project.owner != access[1])
        ):
            return False
        project.published = False
        project.deleted = deleted
        return True

    async def save(self, pid, fields, details, access):
        project = (
            await self.db.get(Project, pid, with_for_update=True)
            if pid
            else Project(owner=access[1])
        )
        if (
            project is None
            or project.deleted
            or (
                access[0] == "own"
                and project.owner != access[1]
                and not await self.db.get(Collaborator, (pid, access[1]))
            )
        ):
            return None
        image = fields.pop("image", None)
        for k, v in fields.items():
            setattr(project, k, v)
        self.db.add(project)
        await self.db.flush()
        if image:
            project.cover = f"/api/covers/{project.id}"
            await self.db.merge(CoverImage(project=project.id, data=image))
        elif "cover" in fields:
            previous_image = await self.db.get(CoverImage, project.id)
            if previous_image:
                await self.db.delete(previous_image)
        if details is not None:
            previous = await self.db.get(ProjectDetails, project.id)
            data = {**(previous.data if previous else {}), **details}
            await self.db.merge(ProjectDetails(project_id=project.id, data=data))
        return project.id

    async def activity(self, visitor):
        likes = await self.db.execute(
            select(Project.id, Project.title)
            .join(Like)
            .where(Project.published, Like.visitor == visitor)
            .order_by(Project.id.desc())
        )
        comments = await self.db.execute(
            select(
                Project.id,
                Project.title,
                Comment.id.label("cid"),
                Comment.body,
                Comment.category,
                Comment.parent,
            )
            .join(Comment)
            .where(Project.published, Comment.visitor == visitor, Comment.body != "")
            .order_by(Comment.id.desc())
        )
        return likes.mappings().all(), comments.mappings().all()
