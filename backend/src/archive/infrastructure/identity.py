from google.auth.transport.requests import Request
from google.oauth2.id_token import verify_oauth2_token
from sqlalchemy import delete, select, update

from .models import LoginSession, NameChange, ProfileOption, Student, Visitor


def google_subject(credential, client_id, nonce):
    claims = verify_oauth2_token(credential, Request(), client_id)
    if claims.get("nonce") != nonce or not claims.get("sub"):
        raise ValueError("Invalid login challenge")
    return claims["sub"]


class IdentityRepository:
    def __init__(self, db):
        self.db = db

    async def replace(self, old, new, subject, now, expires):
        await self.db.execute(
            delete(LoginSession).where(
                (LoginSession.digest == old) | (LoginSession.expires <= now)
            )
        )
        self.db.add(LoginSession(digest=new, subject=subject, expires=expires))

    async def subject(self, digest, now):
        return await self.db.scalar(
            select(LoginSession.subject).where(
                LoginSession.digest == digest, LoginSession.expires > now
            )
        )

    async def profile(self, subject):
        return await self.db.get(Student, subject) if subject else None

    async def register(self, subject, visitor, name, track, role):
        self.db.add(Visitor(token=visitor, name=name))
        await self.db.flush()
        self.db.add(Student(subject=subject, visitor=visitor, track=track, role=role))

    async def options(self):
        result = {"track": [], "role": []}
        for kind, label in await self.db.execute(
            select(ProfileOption.kind, ProfileOption.label).order_by(ProfileOption.id)
        ):
            result[kind].append(label)
        return result

    async def remove_option(self, kind, label):
        rows = (
            await self.db.scalars(
                select(ProfileOption)
                .where(ProfileOption.kind == kind)
                .order_by(ProfileOption.id)
                .with_for_update()
            )
        ).all()
        target = next((row for row in rows if row.label == label), None)
        if target is None:
            return False
        if len(rows) == 1:
            return False
        await self.db.delete(target)
        return True

    def add_option(self, kind, label):
        self.db.add(
            ProfileOption(
                kind=kind, label=label, unique_key=kind + ":" + label.casefold()
            )
        )

    async def name(self, visitor):
        return await self.db.scalar(
            select(Visitor.name).where(Visitor.token == visitor)
        )

    async def rename(self, visitor, name, changed_at):
        account = await self.db.get(Visitor, visitor, with_for_update=True)
        if account.name != name:
            self.db.add(
                NameChange(
                    visitor=visitor,
                    previous=account.name,
                    current=name,
                    changed_at=changed_at,
                )
            )
            account.name = name

    async def history(self, visitor):
        rows = await self.db.execute(
            select(NameChange.previous, NameChange.current, NameChange.changed_at)
            .where(NameChange.visitor == visitor)
            .order_by(NameChange.id.desc())
        )
        return rows.mappings().all()

    async def student_tokens(self):
        return await self.db.scalars(select(Student.visitor))

    async def students(self):
        return (
            (
                await self.db.execute(
                    select(
                        Student.track,
                        Student.role,
                        Student.pending_role,
                        Visitor.name,
                        Student.original_name,
                        Student.suspended,
                        Student.deleted_at,
                        Student.permission,
                        Student.visitor,
                    )
                    .join(Visitor)
                    .order_by(Student.track, Visitor.name)
                )
            )
            .mappings()
            .all()
        )

    async def permission(self, visitor):
        return await self.db.scalar(
            select(Student.permission).where(Student.visitor == visitor)
        )

    async def grant(self, visitor, permission):
        result = await self.db.execute(
            update(Student)
            .where(
                Student.visitor == visitor,
                Student.permission != "root",
                Student.deleted_at.is_(None),
                ~Student.suspended,
            )
            .values(permission=permission)
        )
        return result.rowcount == 1

    async def revoke(self, digest):
        await self.db.execute(delete(LoginSession).where(LoginSession.digest == digest))
