from time import time

from sqlalchemy import delete, select, update

from ..domain.identifiers import portfolio_id
from ..infrastructure.models import (
    Collaborator,
    Comment,
    Inquiry,
    InquiryMail,
    InquiryPost,
    InquiryReceipt,
    Like,
    LoginSession,
    MemberEvent,
    NameChange,
    Notification,
    Project,
    ProjectDetails,
    Report,
    Student,
    Visitor,
)
from .identity import EXPERT_ROLE, REVIEW_ROLES, digest

WINDOW = 30 * 86400


async def purge_expired(db):
    expired = list(
        await db.scalars(
            select(Student)
            .where(Student.deleted_at <= int(time()) - WINDOW)
            .with_for_update()
        )
    )
    await db.execute(
        delete(InquiryReceipt).where(InquiryReceipt.expires <= int(time()))
    )
    stale = list(
        await db.scalars(
            select(Inquiry.id)
            .where(
                (Inquiry.updated <= int(time()) - 90 * 86400)
                | Inquiry.owner.in_([s.visitor for s in expired])
            )
            .with_for_update()
        )
    )
    if stale:
        for model in (InquiryPost, InquiryMail, InquiryReceipt):
            await db.execute(delete(model).where(model.inquiry.in_(stale)))
        await db.execute(delete(Inquiry).where(Inquiry.id.in_(stale)))
    if not expired:
        return
    ids = {portfolio_id(s.visitor) for s in expired}
    for row in await db.scalars(select(ProjectDetails).with_for_update()):
        members = row.data.get("members", [])
        if any(isinstance(m, dict) and m.get("student_id") in ids for m in members):
            row.data = {
                **row.data,
                "members": [
                    {
                        "name": "탈퇴한 회원",
                        "tasks": m.get("tasks", ""),
                        "leader": bool(m.get("leader")),
                    }
                    if isinstance(m, dict) and m.get("student_id") in ids
                    else m
                    for m in members
                ],
            }
    for s in expired:
        v = s.visitor
        uid = digest(v)
        await db.execute(delete(LoginSession).where(LoginSession.subject == s.subject))
        await db.execute(delete(Report).where(Report.reporter == v))
        await db.execute(delete(NameChange).where(NameChange.visitor == v))
        await db.execute(delete(Notification).where(Notification.recipient == v))
        await db.execute(delete(MemberEvent).where(MemberEvent.member == uid))
        await db.execute(
            update(MemberEvent).where(MemberEvent.actor == uid).values(actor="deleted")
        )
        await db.execute(update(Project).where(Project.owner == v).values(owner=None))
        await db.execute(
            update(Comment).where(Comment.visitor == v).values(track=None, role=None)
        )
        await db.delete(s)


async def change(svc, uid, action, access, profile=None, requested=None):
    scope, actor = access
    db = svc.db
    async with db.begin():
        token = next(
            (v for v in await svc.repo.student_tokens() if digest(v) == uid), None
        )
        if not token:
            return 404
        s = await db.scalar(
            select(Student).where(Student.visitor == token).with_for_update()
        )
        if not s:
            return 404
        self_approval = (
            scope == "root"
            and s.permission == "root"
            and token == actor
            and action == "approve"
            and requested in REVIEW_ROLES
        )
        if not self_approval and (
            (token == actor and scope != "self")
            or (scope == "self" and (token != actor or action != "delete"))
            or s.permission == "root"
            or (
                scope not in ("root", "self")
                and (action in ("delete", "restore") or s.permission == "admin")
            )
        ):
            return 403
        now = int(time())
        if (s.deleted_at is not None) != (action == "restore"):
            return 409
        if action == "restore":
            if s.deleted_at + WINDOW <= now:
                return 410
            account = await db.get(Visitor, token, with_for_update=True)
            account.name = s.original_name
            s.original_name = s.deleted_at = None
        elif action in ("approve", "reject"):
            if s.suspended or not s.pending_role or s.pending_role != requested:
                return 409
            if action == "approve":
                if requested not in (await svc.repo.options())["role"]:
                    return 422
                s.role = requested
            s.pending_role = None
        elif action == "edit":
            options = await svc.repo.options()
            if not profile or any(
                not (k == "track" and profile.role == EXPERT_ROLE)
                and getattr(profile, k) != getattr(s, k)
                and getattr(profile, k) not in options[k]
                for k in ("track", "role")
            ):
                return 422
            await svc.repo.rename(token, profile.name, now)
            if s.role != profile.role:
                s.pending_role = None
            s.track, s.role = profile.track, profile.role
        elif action == "delete":
            account = await db.get(Visitor, token, with_for_update=True)
            s.pending_role = None
            s.original_name, account.name = account.name, "탈퇴한 회원"
            s.deleted_at, s.permission, s.suspended = now, "member", False
            await db.execute(delete(Like).where(Like.visitor == token))
            await db.execute(delete(Collaborator).where(Collaborator.visitor == token))
        elif action in ("suspend", "resume"):
            if s.suspended == (action == "suspend"):
                return 409
            s.suspended = action == "suspend"
        else:
            return 422
        if action in ("delete", "suspend"):
            await db.execute(
                delete(LoginSession).where(LoginSession.subject == s.subject)
            )
        db.add(
            MemberEvent(
                member=uid,
                actor=digest(actor) if actor else "key",
                action="withdraw" if scope == "self" else action,
                created=now,
            )
        )
    return 204
