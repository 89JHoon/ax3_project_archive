from google.auth.transport.requests import Request
from google.oauth2.id_token import verify_oauth2_token
from sqlalchemy import delete, select

from .models import LoginSession, Student, Visitor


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

    async def register(self, subject, visitor, name, track):
        self.db.add(Visitor(token=visitor, name=name))
        await self.db.flush()
        self.db.add(Student(subject=subject, visitor=visitor, track=track))

    async def students(self):
        return (
            (
                await self.db.execute(
                    select(Student.track, Visitor.name)
                    .join(Visitor)
                    .order_by(Student.track, Visitor.name)
                )
            )
            .mappings()
            .all()
        )

    async def revoke(self, digest):
        await self.db.execute(delete(LoginSession).where(LoginSession.digest == digest))
