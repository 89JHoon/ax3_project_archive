from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select

from ..application.identity import digest
from ..infrastructure.models import Collaborator, Project, Student, Visitor
from .login import manager

router = APIRouter(tags=["team"])


@router.get("/manage/{pid}/team")
@router.put("/manage/{pid}/team/{code}")
@router.delete("/manage/{pid}/team/{code}")
async def team(
    pid: int,
    request: Request,
    response: Response,
    code: str = "",
    access=Depends(manager),
):
    response.headers["Cache-Control"] = "private, no-store"
    async with request.app.state.sessions.begin() as db:
        project = await db.get(Project, pid, with_for_update=True)
        if (
            not project
            or project.deleted
            or (access[0] == "own" and project.owner != access[1])
        ):
            raise HTTPException(403)
        if request.method != "GET":
            members = await db.execute(select(Student.visitor, Student.permission))
            matches = [m for m in members if digest(m.visitor)[:10] == code.lower()]
            if len(matches) != 1 or matches[0].visitor == project.owner:
                raise HTTPException(
                    422, "회원 코드를 확인하세요. 등록자는 추가할 수 없어요."
                )
            member = matches[0]
            current = await db.get(Collaborator, (pid, member.visitor))
            if request.method == "PUT":
                if member.permission not in ("own", "admin", "root"):
                    raise HTTPException(
                        422, "먼저 관리자에게 프로젝트 관리 권한을 요청하세요."
                    )
                if not current:
                    db.add(Collaborator(project=pid, visitor=member.visitor))
            elif current:
                await db.delete(current)
            await db.flush()
        rows = await db.execute(
            select(Visitor.name, Visitor.token)
            .join(Collaborator)
            .where(Collaborator.project == pid)
        )
        return [{"name": name, "code": digest(token)[:10]} for name, token in rows]
