import asyncio
import hmac
import secrets
from time import time
from typing import Literal, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from ..application.images import normalize_image
from ..domain.identifiers import digest
from ..infrastructure import support_mail
from ..infrastructure.models import (
    Inquiry,
    InquiryAccess,
    InquiryMail,
    InquiryPost,
    Student,
    Visitor,
)
from ..infrastructure.support_mail import configured
from .login import current_visitor, set_cookie

router = APIRouter(prefix="/support", tags=["support"])
COOKIE = "ax_support"
CHALLENGE = "ax_support_check"
Email = Field(
    max_length=254, pattern=r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$"
)


class Address(BaseModel):
    model_config = {"str_strip_whitespace": True}
    email: str = Email


class Verify(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


class NewTicket(Address):
    email: str = Field(
        default="",
        max_length=254,
        pattern=r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$",
    )
    category: Literal[
        "로그인·회원가입", "권한 요청", "프로젝트", "오류 신고", "기능 제안", "기타"
    ]
    title: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=1, max_length=3000)
    name: str = Field(default="", max_length=50)
    track: str = Field(default="", max_length=80)
    consent: Literal[True]
    image: Optional[str] = Field(default=None, max_length=4194304)


class Reply(BaseModel):
    model_config = {"str_strip_whitespace": True}
    body: str = Field(default="", max_length=3000)
    status: Optional[Literal["접수", "확인 중", "답변 완료", "처리 종료"]] = None


def proof(settings, key, code):
    return hmac.digest(
        settings.jwt_secret.encode(), (key + code).encode(), "sha256"
    ).hex()


@router.post("/code", status_code=204)
async def code(request: Request, response: Response, data: Address):
    state = request.app.state
    email = data.email.lower()
    state.limits.check(
        ("support-ip", request.client.host if request.client else ""), 15, 600
    )
    state.limits.check(("support-email", email), 3, 600)
    key = secrets.token_urlsafe(32)
    value = f"{secrets.randbelow(1000000):06d}"
    sent = await asyncio.to_thread(
        support_mail.deliver,
        state.settings,
        email,
        "[AX³] 비회원 문의 인증번호",
        f"인증번호는 {value}입니다. 10분 내 입력하세요. 직접 요청하지 않았다면 무시해 주세요.",
        uuid4().hex,
    )
    if not sent:
        raise HTTPException(
            503, "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요."
        )
    async with state.sessions.begin() as db:
        db.add(
            InquiryAccess(
                key=digest(key),
                email=email,
                proof=proof(state.settings, key, value),
                expires=int(time()) + 600,
            )
        )
    set_cookie(request, response, CHALLENGE, key, 600)


@router.post("/verify", status_code=204)
async def verify(request: Request, response: Response, data: Verify):
    state = request.app.state
    key = request.cookies.get(CHALLENGE, "")
    now = int(time())
    async with state.sessions.begin() as db:
        row = await db.get(InquiryAccess, digest(key), with_for_update=True)
        if not row or not row.proof or row.expires <= now or row.attempts >= 5:
            raise HTTPException(403, "인증번호를 다시 요청해 주세요.")
        if hmac.compare_digest(row.proof, proof(state.settings, key, data.code)):
            token = secrets.token_urlsafe(32)
            db.add(
                InquiryAccess(key=digest(token), email=row.email, expires=now + 1800)
            )
            await db.delete(row)
            set_cookie(request, response, COOKIE, token, 1800)
            response.delete_cookie(CHALLENGE)
            return
        row.attempts += 1
    raise HTTPException(403, "인증번호가 일치하지 않아요.")


@router.delete("/session", status_code=204)
async def end_session(request: Request, response: Response):
    async with request.app.state.sessions.begin() as db:
        for key in (COOKIE, CHALLENGE):
            await db.execute(
                delete(InquiryAccess).where(
                    InquiryAccess.key == digest(request.cookies.get(key, ""))
                )
            )
            response.delete_cookie(key)


async def actor(request: Request, visitor=Depends(current_visitor)):
    async with request.app.state.sessions() as db:
        if visitor:
            student = await db.scalar(
                select(Student).where(
                    Student.visitor == visitor,
                    Student.deleted_at.is_(None),
                    Student.suspended.is_(False),
                )
            )
            if not student:
                raise HTTPException(403)
            return {
                "owner": visitor,
                "email": "",
                "root": student.permission == "root",
                "name": (await db.get(Visitor, visitor)).name,
                "track": student.track,
            }
        access = await db.get(InquiryAccess, digest(request.cookies.get(COOKIE, "")))
        email = (
            access.email
            if access and not access.proof and access.expires > time()
            else ""
        )
        return {
            "expires": access.expires if email else None,
            "owner": None,
            "email": email,
            "root": False,
            "name": "",
            "track": "",
        }


def scope(user, inbox):
    if inbox:
        if not user["root"]:
            raise HTTPException(403, "최고 관리자 계정으로 로그인해 주세요.")
        return True
    if user["owner"]:
        return Inquiry.owner == user["owner"]
    if not user["email"]:
        raise HTTPException(401, "이메일 인증이 필요해요.")
    return Inquiry.owner.is_(None) & (Inquiry.email == user["email"])


def summary(t, inbox):
    return {
        "id": t.id,
        "title": t.title,
        "category": t.category,
        "status": t.status,
        "updated": t.updated,
        "unread": t.unread_root if inbox else t.unread_user,
    }


@router.get("/unread")
async def unread(request: Request, user=Depends(actor)):
    async with request.app.state.sessions() as db:
        mine = 0
        staff = 0
        if user["owner"] or user["email"]:
            mine = await db.scalar(
                select(func.count())
                .select_from(Inquiry)
                .where(scope(user, False), Inquiry.unread_user)
            )
        if user["root"]:
            staff = await db.scalar(
                select(func.count()).select_from(Inquiry).where(Inquiry.unread_root)
            )
        return {"mine": mine, "staff": staff, "root": user["root"]}


@router.get("")
async def listing(request: Request, inbox: bool = False, user=Depends(actor)):
    state = request.app.state
    rows = []
    if inbox or user["owner"] or user["email"]:
        async with state.sessions() as db:
            tickets = await db.scalars(
                select(Inquiry)
                .where(scope(user, inbox))
                .order_by(Inquiry.updated.desc(), Inquiry.id)
            )
            rows = [summary(t, inbox) for t in tickets]
    return {
        "remaining": max(0, (user.get("expires") or 0) - int(time())),
        "member": bool(user["owner"]),
        "root": user["root"],
        "email": user["email"],
        "name": user["name"],
        "track": user["track"],
        "mail": configured(state.settings),
        "items": rows,
    }


def enqueue(db, t, staff):
    db.add(InquiryMail(id=uuid4().hex, inquiry=t.id, staff=staff, due=int(time())))


@router.post("")
async def create(request: Request, data: NewTicket, user=Depends(actor)):
    scope(user, False)
    mail = configured(request.app.state.settings)
    email = data.email.lower() if mail or not user["owner"] else ""
    if not user["owner"] and email != user["email"]:
        raise HTTPException(403, "인증한 이메일을 사용해 주세요.")
    name = user["name"] or data.name
    if not name:
        raise HTTPException(422, "이름을 입력해 주세요.")
    request.app.state.limits.check(("ticket", user["owner"] or email), 5, 600)
    try:
        image = (
            await asyncio.to_thread(normalize_image, data.image) if data.image else None
        )
    except ValueError as exc:
        raise HTTPException(422, "사진 형식 또는 크기를 확인해 주세요.") from exc
    now = int(time())
    async with request.app.state.sessions.begin() as db:
        t = Inquiry(
            id=uuid4().hex,
            owner=user["owner"],
            name=name,
            track=user["track"] if user["owner"] else data.track,
            email=email,
            category=data.category,
            title=data.title,
            image=image,
            created=now,
            updated=now,
            status="접수",
            unread_root=True,
            unread_user=False,
        )
        db.add(t)
        await db.flush()
        db.add(InquiryPost(inquiry=t.id, body=data.body, staff=False, created=now))
        if mail:
            enqueue(db, t, True)
        return summary(t, False)


async def get_ticket(db, tid, user, inbox, lock=False):
    q = select(Inquiry).where(Inquiry.id == tid, scope(user, inbox))
    t = await db.scalar(q.with_for_update() if lock else q)
    if not t:
        raise HTTPException(404, "문의를 찾을 수 없어요.")
    return t


@router.get("/{tid}/image")
async def photo(request: Request, tid: str, inbox: bool = False, user=Depends(actor)):
    async with request.app.state.sessions() as db:
        await get_ticket(db, tid, user, inbox)
        image = await db.scalar(select(Inquiry.image).where(Inquiry.id == tid))
        if not image:
            raise HTTPException(404)
        return Response(image, media_type="image/jpeg")


@router.post("/{tid}/open")
async def opened(request: Request, tid: str, inbox: bool = False, user=Depends(actor)):
    async with request.app.state.sessions.begin() as db:
        t = await get_ticket(db, tid, user, inbox, True)
        if inbox:
            t.unread_root = False
        else:
            t.unread_user = False
        posts = await db.scalars(
            select(InquiryPost)
            .where(InquiryPost.inquiry == tid)
            .order_by(InquiryPost.id)
        )
        has_image = await db.scalar(
            select(Inquiry.image.is_not(None)).where(Inquiry.id == tid)
        )
        return dict(
            **summary(t, inbox),
            email=t.email,
            name=t.name,
            track=t.track,
            image=has_image,
            posts=[
                {"staff": p.staff, "body": p.body, "created": p.created} for p in posts
            ],
        )


@router.post("/{tid}/reply")
async def reply(
    request: Request, tid: str, data: Reply, inbox: bool = False, user=Depends(actor)
):
    async with request.app.state.sessions.begin() as db:
        t = await get_ticket(db, tid, user, inbox, True)
        if not inbox and (data.status or t.status == "처리 종료"):
            raise HTTPException(403, "종료된 문의에는 새 문의를 이용해 주세요.")
        if not data.body and (
            not data.status or data.status == t.status or data.status == "답변 완료"
        ):
            raise HTTPException(422, "답변 또는 변경할 상태를 입력해 주세요.")
        request.app.state.limits.check(("reply", user["owner"] or user["email"]), 12)
        t.status = (data.status or "답변 완료") if inbox else "접수"
        t.updated = int(time())
        t.unread_root = not inbox
        t.unread_user = inbox
        db.add(
            InquiryPost(
                inquiry=tid,
                body=data.body or "처리 상태 변경 · " + t.status,
                created=t.updated,
                staff=inbox,
            )
        )
        if configured(request.app.state.settings) and (not inbox or t.email):
            enqueue(db, t, not inbox)
        return summary(t, inbox)
