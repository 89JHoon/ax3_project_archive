import asyncio
import secrets
from time import time
from typing import Literal, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select

from ..application.images import normalize_image
from ..domain.identifiers import digest
from ..infrastructure.models import (
    Inquiry,
    InquiryPost,
    InquiryReceipt,
    Student,
    Visitor,
)
from .login import current_visitor, set_cookie

router = APIRouter(prefix="/support", tags=["support"])
COOKIE = "ax_support"


class Receipt(BaseModel):
    code: str = Field(min_length=1, max_length=80)


class NewTicket(BaseModel):
    model_config = {"str_strip_whitespace": True}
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


async def close_session(request, response, db):
    key = digest("session:" + request.cookies.get(COOKIE, ""))
    await db.execute(
        delete(InquiryReceipt).where(
            InquiryReceipt.key == key, InquiryReceipt.expires.is_not(None)
        )
    )
    response.delete_cookie(COOKIE)


async def grant(request, response, db, tid):
    token = secrets.token_urlsafe(32)
    db.add(
        InquiryReceipt(
            key=digest("session:" + token), inquiry=tid, expires=int(time()) + 1800
        )
    )
    set_cookie(request, response, COOKIE, token, 1800)


@router.post("/lookup", status_code=204)
async def lookup(
    request: Request,
    response: Response,
    data: Receipt,
    visitor=Depends(current_visitor),
):
    if visitor:
        raise HTTPException(403, "비회원 문의는 로그아웃 후 확인해 주세요.")
    request.app.state.limits.check(
        ("receipt", request.client.host if request.client else ""), 15, 600
    )
    code = data.code.strip().replace("-", "").upper()
    async with request.app.state.sessions.begin() as db:
        row = await db.get(InquiryReceipt, digest("receipt:" + code))
        if not row or row.expires is not None:
            raise HTTPException(
                403, "확인 코드가 맞지 않거나 보관 기간이 지난 문의예요."
            )
        await grant(request, response, db, row.inquiry)


@router.delete("/session", status_code=204)
async def end_session(request: Request, response: Response):
    async with request.app.state.sessions.begin() as db:
        await close_session(request, response, db)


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
                "ticket": None,
                "root": student.permission == "root",
                "name": (await db.get(Visitor, visitor)).name,
                "track": student.track,
            }
        access = await db.get(
            InquiryReceipt, digest("session:" + request.cookies.get(COOKIE, ""))
        )
        if not access or not access.expires or access.expires <= time():
            access = None
        return {
            "expires": access.expires if access else None,
            "owner": None,
            "ticket": access.inquiry if access else None,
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
    if not user["ticket"]:
        raise HTTPException(401, "문의 확인 코드가 필요해요.")
    return Inquiry.owner.is_(None) & (Inquiry.id == user["ticket"])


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
        if user["owner"] or user["ticket"]:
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
    if inbox or user["owner"] or user["ticket"]:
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
        "verified": bool(user["ticket"]),
        "name": user["name"],
        "track": user["track"],
        "mail": False,
        "items": rows,
    }


@router.post("")
async def create(
    request: Request, response: Response, data: NewTicket, user=Depends(actor)
):
    name = user["name"] or data.name
    if not name:
        raise HTTPException(422, "이름을 입력해 주세요.")
    request.app.state.limits.check(
        ("ticket", user["owner"] or (request.client.host if request.client else "")),
        5,
        600,
    )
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
            email="",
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
        result = summary(t, False)
        if not user["owner"]:
            code = secrets.token_hex(16).upper()
            db.add(InquiryReceipt(key=digest("receipt:" + code), inquiry=t.id))
            await grant(request, response, db, t.id)
            result["receipt"] = "-".join(
                code[i : i + 8] for i in range(0, len(code), 8)
            )
        return result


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
            guest=t.owner is None,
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
        request.app.state.limits.check(("reply", user["owner"] or user["ticket"]), 12)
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
        return summary(t, inbox)
