from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from src.archive.application.identity import IdentityService
from src.archive.domain.rules import (
    EmptyMessage,
    MissingProject,
    UnknownVisitor,
    WrongThread,
)
from src.archive.infrastructure.database import build_engine, initialize
from src.archive.presentation.routes import router
from src.config import Settings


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
            yield
        finally:
            await engine.dispose()

    app = FastAPI(
        title="AX³ Project Archive",
        lifespan=lifespan,
        openapi_url=None if config.production else "/openapi.json",
    )
    app.state.settings = config
    app.include_router(router)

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
