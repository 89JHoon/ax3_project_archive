from fastapi import APIRouter, Depends, HTTPException, Request, Response

from ..application.service import ArchiveService
from .auth import issue_token
from .login import current_visitor, manager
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
    response_model=list[AdminView],
    tags=["admin"],
)
async def manage(
    response: Response, access=Depends(manager), svc: ArchiveService = Depends(service)
):
    response.headers["X-AX-Scope"] = access[0]
    return await svc.manage(access)


@router.post("/manage", tags=["admin"])
async def save(
    entry: Entry,
    pid: int = 0,
    access=Depends(manager),
    svc: ArchiveService = Depends(service),
):
    if not pid and (not entry.link or not entry.cover):
        raise HTTPException(422, "배포 주소와 대표 이미지 주소를 입력하세요.")
    return await svc.save(
        pid,
        entry.model_dump(
            mode="json",
            exclude={key for key in ("link", "cover") if getattr(entry, key) is None}
            | ({"team_name"} - entry.model_fields_set),
        ),
        access,
    )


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
