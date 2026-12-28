from hashlib import sha256
from secrets import token_urlsafe
from time import time

from sqlalchemy.exc import IntegrityError

from ..domain.rules import UnknownVisitor
from ..infrastructure.identity import IdentityRepository
from ..infrastructure.models import MemberEvent


def digest(value):
    return sha256(value.encode()).hexdigest()


REVIEW_ROLES = ("매니저", "튜터")
EXPERT_ROLE = "초청 전문가"
VERSION = "2026-12-28"


class ConsentRequired(Exception):
    pass


class BlockedMember(Exception):
    pass


class InvalidOption(Exception):
    pass


class DuplicateOption(Exception):
    pass


class IdentityService:
    def __init__(self, db):
        self.db = db
        self.repo = IdentityRepository(db)

    async def active_profile(self, subject):
        profile = await self.repo.profile(subject)
        if profile and (profile.suspended or profile.deleted_at is not None):
            raise BlockedMember
        return profile

    async def login(self, subject, old):
        async with self.db.begin():
            profile = await self.active_profile(subject)
            ready = bool(profile and profile.role)
            ttl = 30 * 86400 if ready else 600
            value = token_urlsafe(32)
            now = int(time())
            await self.repo.replace(digest(old), digest(value), subject, now, now + ttl)
            return value, ttl, ready

    async def visitor(self, cookie):
        if not cookie:
            return ""
        subject = await self.repo.subject(digest(cookie), int(time()))
        profile = await self.active_profile(subject)
        return profile.visitor if profile and profile.role else ""

    async def form(self, cookie):
        subject = (
            await self.repo.subject(digest(cookie), int(time())) if cookie else None
        )
        profile = await self.active_profile(subject)
        return {
            "options": await self.repo.options(),
            "memberCode": digest(profile.visitor)[:10] if profile else None,
            "pendingRole": profile.pending_role if profile else None,
            "needsConsent": not profile or profile.consent_version != VERSION,
            "authenticated": bool(subject),
            "profile": {
                "name": await self.repo.name(profile.visitor),
                "track": profile.track,
                "role": profile.role,
            }
            if profile
            else None,
        }

    async def members(self, actor=None):
        actor_id = digest(actor) if actor else None
        for row in await self.repo.students():
            data = dict(row)
            data["name"] = data.pop("original_name") or data["name"]
            data["id"] = digest(data.pop("visitor"))
            data["can_self_approve"] = (
                data["id"] == actor_id
                and data["permission"] == "root"
                and data["pending_role"] in REVIEW_ROLES
                and not data["suspended"]
                and data["deleted_at"] is None
            )
            yield data

    async def name_history(self, member_id):
        for token in await self.repo.student_tokens():
            if digest(token) == member_id:
                return await self.repo.history(token)
        return None

    async def initialize_root(self, member_id):
        members = await self.repo.students()
        if any(row.permission == "root" for row in members):
            return
        for row in members:
            if digest(row.visitor) == member_id:
                await self.repo.grant(row.visitor, "root")
                return

    async def grant(self, member_id, permission, actor=None):
        async with self.db.begin():
            for row in await self.repo.students():
                if digest(row.visitor) == member_id:
                    if not await self.repo.grant(row.visitor, permission):
                        return False
                    self.db.add(
                        MemberEvent(
                            member=member_id,
                            actor=digest(actor) if actor else "key",
                            action=permission,
                            created=int(time()),
                        )
                    )
                    return True
            return False

    async def remove_option(self, kind, label):
        async with self.db.begin():
            if not await self.repo.remove_option(kind, label):
                raise InvalidOption
        return await self.repo.options()

    async def add_option(self, kind, label):
        try:
            async with self.db.begin():
                self.repo.add_option(kind, label)
        except IntegrityError as exc:
            raise DuplicateOption from exc
        return await self.repo.options()

    async def complete(self, cookie, name, track, role, terms=None, privacy=None):
        profile = None
        try:
            async with self.db.begin():
                subject = await self.repo.subject(digest(cookie), int(time()))
                if not subject:
                    raise UnknownVisitor
                profile = await self.active_profile(subject)
                needs_consent = not profile or profile.consent_version != VERSION
                if needs_consent and not terms == privacy == VERSION:
                    raise ConsentRequired
                options = await self.repo.options()
                if (
                    role not in options["role"]
                    and not (profile and role == profile.role)
                ) or (
                    role != EXPERT_ROLE
                    and track not in options["track"]
                    and not (profile and track == profile.track)
                ):
                    raise InvalidOption
                requested = (
                    role
                    if role in REVIEW_ROLES and (not profile or profile.role != role)
                    else None
                )
                if requested:
                    role = profile.role if profile and profile.role else "수강생"
                if profile:
                    await self.repo.rename(profile.visitor, name, int(time()))
                    profile.track = track
                    profile.role = role
                else:
                    await self.repo.register(
                        subject, token_urlsafe(32), name, track, role
                    )
                await self.db.flush()
                account = await self.repo.profile(subject)
                account.pending_role = requested
                if needs_consent:
                    account.consent_version = VERSION
                    account.consent_at = int(time())
        except IntegrityError:
            if profile is not None or not await self.active_profile(subject):
                raise
            await self.db.rollback()
        return await self.login(subject, cookie)

    async def logout(self, cookie):
        async with self.db.begin():
            await self.repo.revoke(digest(cookie))
