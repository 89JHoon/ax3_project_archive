from uuid import uuid4

from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from ..domain.identifiers import portfolio_id
from ..domain.rules import Message, Parent
from .models import (
    Collaborator,
    Comment,
    CoverImage,
    FeatureImage,
    Like,
    Notification,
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

    async def roster(self):
        return await self.db.execute(
            select(Student.visitor, Visitor.name, Student.track)
            .join(Visitor, Visitor.token == Student.visitor)
            .where(Student.role == "수강생", Student.deleted_at.is_(None))
            .order_by(Visitor.name, Student.track)
        )

    async def existing_members(self, pid):
        details = await self.db.get(ProjectDetails, pid)
        return details.data.get("members", []) if details else []

    async def student_names(self):
        return await self.db.execute(
            select(Student.visitor, Visitor.name, Student.deleted_at).join(Visitor)
        )

    async def visitor_name(self, token):
        if not token:
            return None
        return await self.db.scalar(select(Visitor.name).where(Visitor.token == token))

    def linked_projects(self, visitor):
        # Only persisted account links confer access, never names or submitted edits.
        eligible = (
            select(Student.visitor)
            .where(
                Student.visitor == visitor,
                Student.permission == "own",
                Student.role == "수강생",
                Student.deleted_at.is_(None),
                Student.suspended.is_(False),
            )
            .exists()
        )
        sid = portfolio_id(visitor)
        if self.db.get_bind().dialect.name == "postgresql":
            linked = ProjectDetails.data.cast(JSONB).contains(
                {"members": [{"student_id": sid}]}
            )
        else:
            rows = func.json_each(ProjectDetails.data, "$.members").table_valued(
                "type", "value"
            )
            # Legacy team entries may be plain strings.
            member = case((rows.c.type == "object", rows.c.value), else_="{}")
            linked = (
                select(1)
                .select_from(rows)
                .where(func.json_extract(member, "$.student_id") == sid)
                .exists()
            )
        return select(ProjectDetails.project_id).where(eligible, linked)

    async def projects(self, public=True, owner=None):
        query = (
            select(Project, ProjectDetails.data)
            .outerjoin(ProjectDetails)
            .order_by(Project.id.desc())
        )
        if owner is not None:
            shared = (
                select(Collaborator.project)
                .where(Collaborator.visitor == owner)
                .union_all(self.linked_projects(owner))
            )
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
        images = (
            select(FeatureImage.project, FeatureImage.id)
            .where(FeatureImage.project.in_(result))
            .order_by(FeatureImage.position)
        )
        for pid, key in await self.db.execute(images):
            result[pid].setdefault("gallery", []).append(f"/api/features/{pid}/{key}")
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
                case((Student.deleted_at.is_(None), Comment.track)).label("track"),
                case((Student.deleted_at.is_(None), Comment.role)).label("role"),
                Comment.parent,
                Comment.category,
                Visitor.name,
            )
            .select_from(Comment)
            .join(Visitor, Visitor.token == Comment.visitor)
            .outerjoin(Student, Student.visitor == Comment.visitor)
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
            if token.startswith("guest:"):
                await self.db.flush()
                remaining = select(Like.project).where(Like.visitor == token).exists()
                await self.db.execute(
                    delete(Visitor)
                    .where(Visitor.token == token, ~remaining)
                    .execution_options(synchronize_session=False)
                )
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

    async def add_message(self, pid, token, message: Message, track, role):
        row = Comment(
            project=pid,
            visitor=token,
            body=message.body,
            track=track,
            role=role,
            category=message.category,
            parent=message.parent,
        )
        self.db.add(row)
        if not message.parent and message.category != "question":
            return
        await self.db.flush()
        recipients = set(
            await self.db.scalars(
                select(Collaborator.visitor)
                .join(Student, Student.visitor == Collaborator.visitor)
                .where(
                    Collaborator.project == pid,
                    Student.permission.in_(["admin", "own", "root"]),
                )
            )
        )
        recipients.add(
            await self.db.scalar(select(Project.owner).where(Project.id == pid))
        )
        if message.parent:
            recipients.add(
                await self.db.scalar(
                    select(Comment.visitor).where(Comment.id == message.parent)
                )
            )
        for visitor in recipients - {None, token}:
            self.db.add(Notification(recipient=visitor, comment=row.id))

    def visible_notices(self, visitor):
        return (
            select(Notification.comment)
            .join(Comment, Comment.id == Notification.comment)
            .join(Project, Project.id == Comment.project)
            .where(
                Notification.recipient == visitor, Project.published, Comment.body != ""
            )
        )

    async def notices(self, visitor, count):
        query = self.visible_notices(visitor)
        if count:
            return await self.db.scalar(
                select(func.count()).select_from(
                    query.where(~Notification.seen).subquery()
                )
            )
        query = (
            query.add_columns(
                Project.id.label("pid"),
                Project.title,
                Visitor.name,
                Comment.body,
                Comment.parent,
                Notification.seen,
            )
            .join(Visitor, Visitor.token == Comment.visitor)
            .order_by(Comment.id.desc())
        )
        return (await self.db.execute(query)).mappings().all()

    async def mark_seen(self, visitor, cid):
        query = self.visible_notices(visitor)
        if cid:
            query = query.where(Notification.comment == cid)
        await self.db.execute(
            update(Notification)
            .where(Notification.recipient == visitor, Notification.comment.in_(query))
            .values(seen=True)
            .execution_options(synchronize_session=False)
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

    async def editable_project(self, pid, access, *, lock=False):
        project = await self.db.get(Project, pid, with_for_update=lock)
        if (
            project is None
            or project.deleted
            or (
                access[0] == "own"
                and project.owner != access[1]
                and not await self.db.get(Collaborator, (pid, access[1]))
                and not await self.db.scalar(
                    self.linked_projects(access[1]).where(
                        ProjectDetails.project_id == pid
                    )
                )
            )
        ):
            return None
        return project

    async def save(self, pid, fields, details, access):
        project = (
            await self.editable_project(pid, access, lock=True)
            if pid
            else Project(owner=access[1])
        )
        if project is None:
            return None
        gallery = fields.pop("gallery", None)
        image = fields.pop("image", None)
        for k, v in fields.items():
            setattr(project, k, v)
        self.db.add(project)
        await self.db.flush()
        if gallery is not None:
            pid = project.id
            rows = await self.db.scalars(
                select(FeatureImage).where(FeatureImage.project == pid)
            )
            existing = {f"/api/features/{pid}/{row.id}": row for row in rows}
            for position, item in enumerate(gallery):
                if isinstance(item, str):
                    if item not in existing:
                        raise InvalidGallery
                    existing.pop(item).position = position
                else:
                    self.db.add(
                        FeatureImage(
                            id=uuid4().hex, project=pid, position=position, data=item
                        )
                    )
            for row in existing.values():
                await self.db.delete(row)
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

    async def dashboard(self):
        members = await self.db.scalar(
            select(func.count())
            .select_from(Student)
            .where(Student.deleted_at.is_(None))
        )
        statuses = await self.db.execute(
            select(Project.deleted, Project.published, func.count()).group_by(
                Project.deleted, Project.published
            )
        )
        counts = {"published": 0, "private": 0, "trash": 0}
        for deleted, published, total in statuses:
            counts["trash" if deleted else "published" if published else "private"] = (
                total
            )
        likes = (
            select(Like.project, func.count().label("total"))
            .group_by(Like.project)
            .subquery()
        )
        comments = (
            select(Comment.project, func.count().label("total"))
            .where(Comment.body != "")
            .group_by(Comment.project)
            .subquery()
        )
        query = (
            select(
                Project.id,
                Project.title,
                Project.stage,
                func.coalesce(likes.c.total, 0).label("likes"),
                func.coalesce(comments.c.total, 0).label("comments"),
            )
            .outerjoin(likes, likes.c.project == Project.id)
            .outerjoin(comments, comments.c.project == Project.id)
            .where(Project.published, ~Project.deleted)
            .order_by(Project.id.desc())
        )
        projects = (await self.db.execute(query)).mappings().all()
        return {"members": members, **counts, "projects": projects}


class InvalidGallery(Exception):
    pass
