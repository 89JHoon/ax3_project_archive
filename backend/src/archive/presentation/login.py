from secrets import token_urlsafe
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from google.auth.exceptions import GoogleAuthError
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select

from ..application.identity import (
    EXPERT_ROLE,
    ConsentRequired,
    DuplicateOption,
    IdentityService,
    InvalidOption,
    digest,
)
from ..application.members import change
from ..infrastructure.identity import google_subject
from ..infrastructure.models import MemberEvent
from .auth import admin, bearer

router = APIRouter(tags=["students"])
SESSION = "ax_session"
NONCE = "ax_challenge"


class GoogleLogin(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)


class Member(BaseModel):
    role: Optional[str] = None
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=24)
    track: str = Field(max_length=80)


class Profile(Member):
    track: str = Field(default="", max_length=80)
    role: str = Field(min_length=1, max_length=80)

    @model_validator(mode="after")
    def validate_track(self):
        if self.role == EXPERT_ROLE:
            self.track = ""
        elif not self.track:
            raise ValueError("교육 트랙을 선택해 주세요.")
        return self


class Signup(Profile):
    terms: Optional[str] = None
    privacy: Optional[str] = None


class Option(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    kind: Literal["track", "role"]
    label: str = Field(min_length=1, max_length=80)


async def identity(request: Request):
    async with request.app.state.sessions() as db:
        yield IdentityService(db)


async def current_visitor(request: Request, svc: IdentityService = Depends(identity)):
    async with svc.db.begin():
        return await svc.visitor(request.cookies.get(SESSION, ""))


class Access(BaseModel):
    permission: Literal["member", "own", "admin"]


class ManagedMember(Member):
    can_self_approve: bool
    pending_role: Optional[str]
    suspended: bool
    deleted_at: Optional[int]
    permission: Literal["member", "own", "admin", "root"]
    id: str


async def manager(request: Request, response: Response, auth=Depends(bearer)):
    response.headers["Cache-Control"] = "private, no-store"
    if auth:
        admin(request, auth)
        return "root", None
    if request.method != "GET" and request.headers.get("x-ax-management") != "1":
        raise HTTPException(403, "관리 화면에서 요청하세요.")
    async with request.app.state.sessions() as db:
        svc = IdentityService(db)
        cookie = request.cookies.get(SESSION, "")
        visitor = await svc.visitor(cookie)
        if visitor:
            permission = await svc.repo.permission(visitor)
            if permission in ("own", "admin", "root"):
                return permission, visitor
    raise HTTPException(403, "관리 권한이 필요해요.")


async def full_manager(access=Depends(manager)):
    if access[0] == "own":
        raise HTTPException(403, "전체 관리자 권한이 필요해요.")

    return access


async def root_manager(access=Depends(manager)):
    if access[0] != "root":
        raise HTTPException(403, "최고 관리자 권한이 필요해요.")
    return access


@router.put(
    "/manage/permissions/{member_id}",
    status_code=204,
)
async def grant(
    member_id: str,
    data: Access,
    svc: IdentityService = Depends(identity),
    access=Depends(root_manager),
):
    if not await svc.grant(member_id, data.permission, access[1]):
        raise HTTPException(404, "회원을 찾지 못했어요.")


def set_cookie(request, response, key, value, ttl):
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(
        key,
        value,
        httponly=True,
        samesite="lax",
        max_age=ttl,
        secure=request.app.state.settings.production
        or request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto") == "https",
    )


@router.get("/auth/config")
async def config(request: Request, response: Response):
    client_id = request.app.state.settings.google_client_id
    nonce = token_urlsafe(32)
    if client_id:
        set_cookie(request, response, NONCE, nonce, 600)
    response.headers["Cache-Control"] = "no-store"
    return {"clientId": client_id, "nonce": nonce}


@router.post("/auth/google")
async def login(
    data: GoogleLogin,
    request: Request,
    response: Response,
    svc: IdentityService = Depends(identity),
):
    client_id = request.app.state.settings.google_client_id
    nonce = request.cookies.get(NONCE)
    if not client_id:
        raise HTTPException(503, "Google 로그인 설정이 필요해요.")
    if not nonce:
        raise HTTPException(401, "로그인을 다시 시작해 주세요.")
    try:
        subject = await run_in_threadpool(
            google_subject, data.credential, client_id, nonce
        )
    except (ValueError, GoogleAuthError) as exc:
        raise HTTPException(401, "Google 인증을 확인하지 못했어요.") from exc
    value, ttl, ready = await svc.login(subject, request.cookies.get(SESSION, ""))
    response.delete_cookie(NONCE)
    response.delete_cookie("ax_support")
    response.delete_cookie("ax_support_check")
    set_cookie(request, response, SESSION, value, ttl)
    return {"ready": ready}


@router.get("/auth/profile")
async def profile_form(
    request: Request, response: Response, svc: IdentityService = Depends(identity)
):
    response.headers["Cache-Control"] = "no-store"
    return await svc.form(request.cookies.get(SESSION, ""))


@router.delete("/manage/options", dependencies=[Depends(full_manager)])
async def remove_option(option: Option, svc: IdentityService = Depends(identity)):
    try:
        return await svc.remove_option(option.kind, option.label)
    except InvalidOption as exc:
        raise HTTPException(409, "이미 삭제됐거나 마지막 남은 항목이에요.") from exc


@router.post("/manage/options", dependencies=[Depends(full_manager)])
async def add_option(option: Option, svc: IdentityService = Depends(identity)):
    try:
        return await svc.add_option(option.kind, option.label)
    except DuplicateOption as exc:
        raise HTTPException(409, "이미 등록된 항목이에요.") from exc


@router.post("/auth/profile")
async def complete(
    data: Signup,
    request: Request,
    response: Response,
    svc: IdentityService = Depends(identity),
):
    try:
        value, ttl, _ = await svc.complete(
            request.cookies.get(SESSION, ""),
            data.name,
            data.track,
            data.role,
            data.terms,
            data.privacy,
        )
    except ConsentRequired as exc:
        raise HTTPException(
            422, "현재 약관과 개인정보 수집·이용에 동의해 주세요."
        ) from exc
    except InvalidOption as exc:
        raise HTTPException(422, "등록된 트랙과 구분을 선택해 주세요.") from exc
    set_cookie(request, response, SESSION, value, ttl)
    return {"ready": True}


class Withdrawal(BaseModel):
    confirm: Literal["탈퇴"]


@router.post("/auth/withdraw", status_code=204)
async def withdraw(
    data: Withdrawal,
    request: Request,
    response: Response,
    svc: IdentityService = Depends(identity),
):
    if request.headers.get("x-ax-action") != "withdraw":
        raise HTTPException(403)
    async with svc.db.begin():
        visitor = await svc.visitor(request.cookies.get(SESSION, ""))
    if not visitor:
        raise HTTPException(401)
    status = await change(svc, digest(visitor), "delete", ("self", visitor))
    if status != 204:
        raise HTTPException(status)
    response.delete_cookie(SESSION)
    response.delete_cookie("ax_support")
    response.delete_cookie("ax_support_check")


@router.post("/auth/logout")
async def logout(
    request: Request, response: Response, svc: IdentityService = Depends(identity)
):
    await svc.logout(request.cookies.get(SESSION, ""))
    response.delete_cookie(SESSION)
    response.delete_cookie("ax_support")
    response.delete_cookie("ax_support_check")
    return True


@router.get(
    "/manage/students",
    response_model=list[ManagedMember],
)
async def students(
    response: Response,
    access=Depends(full_manager),
    svc: IdentityService = Depends(identity),
):
    response.headers["Cache-Control"] = "no-store"
    return [member async for member in svc.members(access[1])]


class NameChangeView(BaseModel):
    previous: str
    current: str
    changed_at: int


@router.get(
    "/manage/students/{member_id}/name-history",
    dependencies=[Depends(full_manager)],
    response_model=list[NameChangeView],
)
async def name_history(member_id: str, svc: IdentityService = Depends(identity)):
    changes = await svc.name_history(member_id)
    if changes is None:
        raise HTTPException(404, "회원을 찾지 못했어요.")
    return changes


@router.post("/manage/students/{member_id}/{action}", status_code=204)
async def manage_student(
    member_id: str,
    action: Literal[
        "edit", "suspend", "resume", "delete", "restore", "approve", "reject"
    ],
    profile: Optional[Profile] = None,
    requested: Optional[str] = None,
    access=Depends(manager),
    svc: IdentityService = Depends(identity),
):
    if access[0] == "own":
        raise HTTPException(403)
    status = await change(svc, member_id, action, access, profile, requested)
    if status != 204:
        raise HTTPException(status)


@router.get("/manage/students/{member_id}/events", dependencies=[Depends(full_manager)])
async def events(
    member_id: str, response: Response, svc: IdentityService = Depends(identity)
):
    response.headers["Cache-Control"] = "private, no-store"
    rows = await svc.db.execute(
        select(MemberEvent.action, MemberEvent.actor, MemberEvent.created)
        .where(MemberEvent.member == member_id)
        .order_by(MemberEvent.id.desc())
    )
    return rows.mappings().all()
