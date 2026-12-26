from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import async_sessionmaker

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
            yield
        finally:
            await engine.dispose()

    app = FastAPI(title="AX³ Project Archive", lifespan=lifespan)
    app.state.settings = config
    app.include_router(router)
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
