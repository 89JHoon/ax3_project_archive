from time import time
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..application.identity import digest
from ..infrastructure.models import Announcement, Comment, Project, Report
from .login import current_visitor, full_manager

router = APIRouter(tags=["community"])


class NoticeInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=1, max_length=3000)


@router.get("/announcements")
async def notices(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with request.app.state.sessions() as db:
        rows = await db.execute(
            select(
                Announcement.id,
                Announcement.title,
                Announcement.body,
                Announcement.updated,
            ).order_by(Announcement.updated.desc(), Announcement.id.desc())
        )
        return rows.mappings().all()


@router.post("/manage/announcements", dependencies=[Depends(full_manager)])
async def publish(request: Request, data: NoticeInput, nid: int = 0):
    async with request.app.state.sessions.begin() as db:
        n = (
            await db.get(Announcement, nid, with_for_update=True)
            if nid
            else Announcement()
        )
        if not n:
            raise HTTPException(404)
        n.title, n.body, n.updated = data.title, data.body, int(time())
        db.add(n)
        await db.flush()
        return n.id


@router.delete(
    "/manage/announcements/{nid}", dependencies=[Depends(full_manager)], status_code=204
)
async def remove(request: Request, nid: int):
    async with request.app.state.sessions.begin() as db:
        n = await db.get(Announcement, nid, with_for_update=True)
        if not n:
            raise HTTPException(404)
        await db.delete(n)


class ReportInput(BaseModel):
    project: int = Field(gt=0)
    comment: Optional[int] = Field(None, gt=0)
    reason: Literal["스팸·광고", "욕설·괴롭힘", "개인정보 노출", "권리 침해", "기타"]


@router.post("/reports", status_code=204)
async def submit_report(
    request: Request, data: ReportInput, visitor=Depends(current_visitor)
):
    if not visitor:
        raise HTTPException(401)
    request.app.state.limits.check((visitor, "report"), 5)
    async with request.app.state.sessions.begin() as db:
        project = await db.get(Project, data.project)
        if not project or project.deleted or not project.published:
            raise HTTPException(404)
        if data.comment:
            comment = await db.get(Comment, data.comment)
            if not comment or comment.project != data.project or not comment.body:
                raise HTTPException(404)
            if comment.visitor == visitor:
                raise HTTPException(403)
        elif project.owner == visitor:
            raise HTTPException(403)
        key = digest(f"{visitor}:{data.project}:{data.comment}")
        db.add(
            Report(
                **data.model_dump(),
                reporter=visitor,
                status="접수",
                created=int(time()),
                active_key=key,
            )
        )
        try:
            await db.flush()
        except IntegrityError as exc:
            raise HTTPException(409, "이미 접수된 신고예요.") from exc


@router.get("/manage/reports", dependencies=[Depends(full_manager)])
async def reports(request: Request):
    async with request.app.state.sessions() as db:
        rows = await db.execute(
            select(
                Report.id,
                Report.project,
                Report.comment,
                Report.reason,
                Report.status,
                Report.created,
                Project.title,
                Project.published,
                Comment.body,
            )
            .join(Project, Report.project == Project.id)
            .outerjoin(Comment, Report.comment == Comment.id)
            .order_by(Report.created.desc(), Report.id.desc())
        )
        return rows.mappings().all()


@router.post(
    "/manage/reports/{rid}/{action}",
    dependencies=[Depends(full_manager)],
    status_code=204,
)
async def resolve(request: Request, rid: int, action: Literal["dismiss", "hide"]):
    async with request.app.state.sessions.begin() as db:
        row = await db.get(Report, rid, with_for_update=True)
        if not row or row.status != "접수":
            raise HTTPException(409)
        if action == "dismiss":
            row.status = "반려"
            row.active_key = None
            return
        if row.comment:
            comment = await db.get(Comment, row.comment, with_for_update=True)
            comment.body = ""
        else:
            project = await db.get(Project, row.project, with_for_update=True)
            project.published = False
        await db.execute(
            update(Report)
            .where(
                Report.project == row.project,
                Report.comment == row.comment,
                Report.status == "접수",
            )
            .values(status="처리 완료", active_key=None)
        )
