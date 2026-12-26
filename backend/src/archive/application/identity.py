from hashlib import sha256
from secrets import token_urlsafe
from time import time

from sqlalchemy.exc import IntegrityError

from ..domain.rules import UnknownVisitor
from ..infrastructure.identity import IdentityRepository


def digest(value):
    return sha256(value.encode()).hexdigest()


class IdentityService:
    def __init__(self, db):
        self.db = db
        self.repo = IdentityRepository(db)

    async def login(self, subject, old):
        async with self.db.begin():
            profile = await self.repo.profile(subject)
            ttl = 30 * 86400 if profile else 600
            value = token_urlsafe(32)
            now = int(time())
            await self.repo.replace(digest(old), digest(value), subject, now, now + ttl)
            return value, ttl, bool(profile)

    async def visitor(self, cookie):
        if not cookie:
            return ""
        subject = await self.repo.subject(digest(cookie), int(time()))
        profile = await self.repo.profile(subject)
        return profile.visitor if profile else ""

    async def complete(self, cookie, name, track):
        try:
            async with self.db.begin():
                subject = await self.repo.subject(digest(cookie), int(time()))
                if not subject:
                    raise UnknownVisitor
                if not await self.repo.profile(subject):
                    await self.repo.register(subject, token_urlsafe(32), name, track)
        except IntegrityError:
            if not await self.repo.profile(subject):
                raise
            await self.db.rollback()
        return await self.login(subject, cookie)

    async def logout(self, cookie):
        async with self.db.begin():
            await self.repo.revoke(digest(cookie))
