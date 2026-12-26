from fastapi import APIRouter, Depends, Request, Response

from ..application.service import ArchiveService
from .auth import admin, issue_token
from .schemas import Action, AdminView, ArchiveView, Entry

router = APIRouter()
router.post("/admin/token", tags=["admin"])(issue_token)


async def service(request: Request):
    async with request.app.state.sessions() as db:
        yield ArchiveService(db)


@router.get("/archive", response_model=ArchiveView)
async def archive(request: Request, svc: ArchiveService = Depends(service)):
    return await svc.archive(request.cookies.get("ax", ""))


@router.post("/participate/{pid}")
async def participate(
    pid: int,
    a: Action,
    request: Request,
    response: Response,
    svc: ArchiveService = Depends(service),
):
    token = await svc.participate(pid, request.cookies.get("ax", ""), **a.model_dump())
    if token:
        response.set_cookie(
            "ax",
            token,
            httponly=True,
            samesite="lax",
            max_age=2592000,
            secure=request.url.scheme == "https"
            or request.headers.get("x-forwarded-proto") == "https",
        )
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
    return await svc.save(pid, entry.model_dump(mode="json"))
