from fastapi import APIRouter, Depends, HTTPException, Request, Response

from ..application.service import ArchiveService
from .auth import admin, issue_token
from .login import current_visitor
from .login import router as login_router
from .schemas import Action, AdminView, ArchiveView, Entry

router = APIRouter()
router.include_router(login_router)
router.post("/admin/token", tags=["admin"])(issue_token)


async def service(request: Request):
    async with request.app.state.sessions() as db:
        yield ArchiveService(db)


@router.get("/archive", response_model=ArchiveView)
async def archive(
    response: Response,
    visitor: str = Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    response.headers["Cache-Control"] = "private, no-store"
    return await svc.archive(visitor)


@router.post("/participate/{pid}")
async def participate(
    pid: int,
    a: Action,
    visitor: str = Depends(current_visitor),
    svc: ArchiveService = Depends(service),
):
    await svc.participate(pid, visitor, **a.model_dump())
    return True


@router.get(
    "/manage",
    dependencies=[Depends(admin)],
    response_model=list[AdminView],
    tags=["admin"],
)
async def manage(svc: ArchiveService = Depends(service)):
    return await svc.manage()


@router.post("/manage", dependencies=[Depends(admin)], tags=["admin"])
async def save(entry: Entry, pid: int = 0, svc: ArchiveService = Depends(service)):
    if not pid and (not entry.link or not entry.cover):
        raise HTTPException(422, "배포 주소와 대표 이미지 주소를 입력하세요.")
    return await svc.save(
        pid,
        entry.model_dump(
            mode="json",
            exclude_none=False,
            exclude={key for key in ("link", "cover") if getattr(entry, key) is None},
        ),
    )


@router.delete(
    "/manage/{pid}", dependencies=[Depends(admin)], tags=["admin"], status_code=204
)
async def trash(pid: int, svc: ArchiveService = Depends(service)):
    await svc.set_deleted(pid, True)


@router.post(
    "/manage/{pid}/restore",
    dependencies=[Depends(admin)],
    tags=["admin"],
    status_code=204,
)
async def restore(pid: int, svc: ArchiveService = Depends(service)):
    await svc.set_deleted(pid, False)
