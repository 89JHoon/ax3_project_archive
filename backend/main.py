import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from src.archive.application.identity import BlockedMember, IdentityService
from src.archive.application.members import purge_expired
from src.archive.domain.rules import (
    EmptyMessage,
    MissingProject,
    UnknownVisitor,
    WrongThread,
)
from src.archive.infrastructure import support_mail
from src.archive.infrastructure.database import build_engine, initialize
from src.archive.presentation.limits import WriteLimits
from src.archive.presentation.routes import router
from src.archive.presentation.support import router as support_router
from src.config import Settings


async def cleanup(sessions):
    while True:
        try:
            async with sessions.begin() as db:
                await purge_expired(db)
        except Exception:
            logging.error("회원 휴지통 만료 처리 실패")
        await asyncio.sleep(3600)


def create_app(settings: Optional[Settings] = None):
    config = settings or Settings.load()

    @asynccontextmanager
    async def lifespan(app):
        engine = build_engine(config.database_url)
        try:
            await initialize(engine, config.seed_demo)
            app.state.sessions = async_sessionmaker(engine, expire_on_commit=False)
            if config.initial_root_id:
                async with app.state.sessions.begin() as db:
                    await IdentityService(db).initialize_root(config.initial_root_id)
            mailer = asyncio.create_task(support_mail.worker(app.state))
            worker = asyncio.create_task(cleanup(app.state.sessions))
            try:
                yield
            finally:
                mailer.cancel()
                with suppress(asyncio.CancelledError):
                    await mailer
                worker.cancel()
                with suppress(asyncio.CancelledError):
                    await worker
        finally:
            await engine.dispose()

    app = FastAPI(
        title="AX³ Project Archive",
        lifespan=lifespan,
        openapi_url=None if config.production else "/openapi.json",
    )
    app.state.settings = config
    app.state.limits = WriteLimits()

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get(
            "sec-fetch-site"
        ) in ("cross-site", "same-site"):
            return JSONResponse(
                {"detail": "사이트에서 다시 요청해 주세요."}, status_code=403
            )
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        if request.url.path.startswith(
            ("/support", "/manage", "/auth", "/admin", "/me", "/notifications")
        ):
            response.headers["Cache-Control"] = "private, no-store"
        return response

    app.include_router(router)
    app.include_router(support_router)

    @app.get("/health")
    async def health():
        headers = {"Cache-Control": "no-store"}
        try:
            async with app.state.sessions() as db:
                await db.execute(text("SELECT 1"))
        except (SQLAlchemyError, OSError):
            return JSONResponse(
                {"status": "unavailable"}, status_code=503, headers=headers
            )
        return JSONResponse({"status": "ok"}, headers=headers)

    errors = {
        BlockedMember: (403, "이용이 제한된 계정이에요. 관리자에게 문의해 주세요."),
        MissingProject: (404, "프로젝트를 찾을 수 없어요."),
        UnknownVisitor: (401, "로그인하고 수강생 정보를 입력해 주세요."),
        WrongThread: (400, "이 프로젝트에 없는 댓글이에요."),
        EmptyMessage: (422, "내용을 입력해 주세요."),
    }

    async def handle_error(request: Request, exc: Exception):
        code, message = errors[type(exc)]
        return JSONResponse({"detail": message}, status_code=code)

    for kind in errors:
        app.add_exception_handler(kind, handle_error)
    return app


app = create_app()
