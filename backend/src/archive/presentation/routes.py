import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.exc import IntegrityError

from ..application.identity import digest
from ..application.images import normalize_image
from ..application.service import ArchiveService, InvalidMember, InvalidTopic
from ..infrastructure.models import CoverImage, FeatureImage
from ..infrastructure.repository import InvalidGallery
from .auth import issue_token
from .community import router as community_router
from .login import current_visitor, full_manager, manager, set_cookie
from .login import router as login_router
from .schemas import (
    Action,
    AdminView,
    ArchiveView,
    CommentEdit,
    Entry,
    TopicInput,
    TopicView,
)
from .team import router as team_router

router = APIRouter()
router.include_router(community_router)
router.include_router(login_router)
router.include_router(team_router)
router.post("/admin/token", tags=["admin"])(issue_token)


async def service(request: Request):
    async with request.app.state.sessions() as db:
        yield ArchiveService(db)


def guest_id(request):
    key = request.cookies.get("ax_guest")
    return "guest:" + digest(key) if key else ""


@router.get("/archive", response_model=ArchiveView)
async def archive(
    request: Request,
    response: Response,
    visitor: str = Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    response.headers["Cache-Control"] = "private, no-store"
    return await svc.archive(visitor, guest_id(request))


@router.post("/participate/{pid}")
async def participate(
    response: Response,
    request: Request,
    pid: int,
    a: Action,
    visitor: str = Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    if a.like and not visitor:
        visitor = guest_id(request)
        if not visitor:
            request.app.state.limits.check(
                (request.client.host if request.client else "", "guest"), 120
            )
            key = secrets.token_urlsafe(32)
            set_cookie(request, response, "ax_guest", key, 365 * 86400)
            visitor = "guest:" + digest(key)
    if visitor:
        limits = request.app.state.limits
        limits.check((visitor, "like" if a.like else "post"), 40 if a.like else 12)
        if not a.like and a.body.strip():
            limits.check((visitor, pid, a.parent, " ".join(a.body.split())), 1, 15)
    await svc.participate(pid, visitor, **a.model_dump())
    return True


@router.get(
    "/manage",
    response_model=list[AdminView],
    tags=["admin"],
)
async def manage(
    response: Response, access=Depends(manager), svc: ArchiveService = Depends(service)
):
    response.headers["X-AX-Scope"] = access[0]
    return await svc.manage(access)


@router.get("/manage/roster", dependencies=[Depends(manager)])
async def roster(response: Response, svc: ArchiveService = Depends(service)):
    response.headers["Cache-Control"] = "private, no-store"
    return await svc.roster()


@router.post("/manage", tags=["admin"])
async def save(
    entry: Entry,
    pid: int = 0,
    access=Depends(manager),
    svc: ArchiveService = Depends(service),
):
    if not pid and (not entry.link or not (entry.cover or entry.image)):
        raise HTTPException(422, "배포 주소와 대표 이미지 주소를 입력하세요.")
    gallery = None
    if entry.gallery is not None:
        if sum(map(len, entry.gallery)) + len(entry.image or "") > 4400000:
            raise HTTPException(413, "업로드 용량을 줄여 주세요.")
        try:
            gallery = [
                item
                if item.startswith("/api/features/")
                else await run_in_threadpool(normalize_image, item)
                for item in entry.gallery
            ]
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    image = None
    if entry.image:
        try:
            image = await run_in_threadpool(normalize_image, entry.image)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    try:
        return await svc.save(
            pid,
            entry.model_dump(
                mode="json",
                exclude={
                    key for key in ("link", "cover") if getattr(entry, key) is None
                }
                | ({"team_name"} - entry.model_fields_set),
            )
            | {"image": image, "gallery": gallery},
            access,
        )
    except InvalidGallery as exc:
        raise HTTPException(422, "기능 이미지 목록을 다시 확인하세요.") from exc
    except InvalidMember as exc:
        raise HTTPException(
            422, "중복되거나 등록되지 않은 수강생이 있어요. 팀원 선택을 확인하세요."
        ) from exc
    except InvalidTopic as exc:
        raise HTTPException(422, "등록된 프로젝트 주제를 선택하세요.") from exc


@router.delete("/manage/{pid}", tags=["admin"], status_code=204)
async def trash(
    pid: int, access=Depends(manager), svc: ArchiveService = Depends(service)
):
    await svc.set_deleted(pid, True, access)


@router.post(
    "/manage/{pid}/restore",
    tags=["admin"],
    status_code=204,
)
async def restore(
    pid: int, access=Depends(manager), svc: ArchiveService = Depends(service)
):
    await svc.set_deleted(pid, False, access)


@router.get("/topics", response_model=list[TopicView])
async def topics(response: Response, svc: ArchiveService = Depends(service)):
    response.headers["Cache-Control"] = "no-store"
    return await svc.repo.topics()


@router.post(
    "/manage/topics",
    dependencies=[Depends(full_manager)],
    response_model=list[TopicView],
)
async def save_topic(
    data: TopicInput, tid: int = 0, svc: ArchiveService = Depends(service)
):
    try:
        result = await svc.save_topic(tid, data.model_dump())
    except IntegrityError as exc:
        raise HTTPException(409, "이미 사용 중인 차수 또는 주제명이에요.") from exc
    if result is None:
        raise HTTPException(404, "주제를 찾지 못했어요.")
    return result


@router.get("/manage/preview/{pid}/{key}")
async def preview(
    pid: int, key: str, access=Depends(manager), svc: ArchiveService = Depends(service)
):
    if not await svc.repo.editable_project(pid, access):
        raise HTTPException(404)
    if key == "cover":
        image = await svc.db.get(CoverImage, pid)
    else:
        image = await svc.db.get(FeatureImage, key)
    if not image or image.project != pid:
        raise HTTPException(404)
    return Response(
        image.data,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/features/{pid}/{key}")
async def feature(pid: int, key: str, svc: ArchiveService = Depends(service)):
    if not await svc.repo.published(pid):
        raise HTTPException(404)
    image = await svc.db.get(FeatureImage, key)
    if not image or image.project != pid:
        raise HTTPException(404)
    return Response(
        image.data,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/covers/{pid}")
async def cover(pid: int, svc: ArchiveService = Depends(service)):
    if not await svc.repo.published(pid):
        raise HTTPException(404)
    image = await svc.db.get(CoverImage, pid)
    if not image:
        raise HTTPException(404)
    return Response(
        image.data,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.patch("/comments/{cid}", status_code=204)
async def edit_comment(
    request: Request,
    cid: int,
    data: CommentEdit,
    visitor=Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    if visitor:
        request.app.state.limits.check((visitor, "edit"), 20)
    async with svc.db.begin():
        if not await svc.repo.change_comment(cid, visitor, data.body, False):
            raise HTTPException(403)


@router.delete("/comments/{cid}", status_code=204)
async def remove_comment(
    cid: int, visitor=Depends(current_visitor), svc: ArchiveService = Depends(service)
):
    async with svc.db.begin():
        if not await svc.repo.change_comment(cid, visitor, "", False):
            raise HTTPException(403)


@router.delete(
    "/manage/comments/{cid}", dependencies=[Depends(full_manager)], status_code=204
)
async def moderate_comment(cid: int, svc: ArchiveService = Depends(service)):
    async with svc.db.begin():
        if not await svc.repo.change_comment(cid, None, "", True):
            raise HTTPException(404)


@router.get("/me")
async def my_activity(
    response: Response,
    visitor=Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    if not visitor:
        raise HTTPException(401)
    response.headers["Cache-Control"] = "private, no-store"
    return await svc.activity(visitor)


@router.get("/notifications")
async def notifications(
    response: Response,
    count: bool = False,
    visitor=Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    if not visitor:
        raise HTTPException(401)
    response.headers["Cache-Control"] = "private, no-store"
    return await svc.repo.notices(visitor, count)


@router.post("/notifications/read", status_code=204)
async def mark_read(
    cid: int = 0,
    visitor=Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    if not visitor:
        raise HTTPException(401)
    async with svc.db.begin():
        await svc.repo.mark_seen(visitor, cid)


@router.get("/manage/dashboard", dependencies=[Depends(full_manager)])
async def dashboard(svc: ArchiveService = Depends(service)):
    return await svc.repo.dashboard()
