from sqlalchemy import inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from .models import Base, ProfileOption, Project


def build_engine(url):
    parsed = make_url(url)
    if parsed.get_backend_name() in ("postgres", "postgresql"):
        return create_async_engine(
            parsed.set(drivername="postgresql+psycopg"),
            pool_pre_ping=True,
            connect_args={"prepare_threshold": None},
        )
    if parsed.get_backend_name() == "sqlite":
        return create_async_engine(parsed.set(drivername="sqlite+aiosqlite"))
    raise ValueError("Use a PostgreSQL or SQLite database URL")


def ensure_schema(connection):
    Base.metadata.create_all(connection)
    if "team_name" not in {
        c["name"] for c in inspect(connection).get_columns("projects")
    }:
        connection.execute(
            text("ALTER TABLE projects ADD COLUMN team_name VARCHAR(40)")
        )
    if "owner" not in {c["name"] for c in inspect(connection).get_columns("projects")}:
        connection.execute(text("ALTER TABLE projects ADD COLUMN owner VARCHAR"))
    if "permission" not in {
        c["name"] for c in inspect(connection).get_columns("students")
    }:
        connection.execute(
            text(
                "ALTER TABLE students ADD COLUMN permission VARCHAR(16) NOT NULL DEFAULT 'member'"
            )
        )
    if "deleted" not in {
        c["name"] for c in inspect(connection).get_columns("projects")
    }:
        connection.execute(
            text(
                "ALTER TABLE projects ADD COLUMN deleted BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
    columns = {col["name"] for col in inspect(connection).get_columns("comments")}
    if "track" not in columns:
        connection.execute(text("ALTER TABLE comments ADD COLUMN track VARCHAR(80)"))
    if "role" not in columns:
        connection.execute(text("ALTER TABLE comments ADD COLUMN role VARCHAR(80)"))
    if "role" not in {
        col["name"] for col in inspect(connection).get_columns("students")
    }:
        connection.execute(text("ALTER TABLE students ADD COLUMN role VARCHAR(80)"))
    if connection.scalar(select(ProfileOption.id).limit(1)) is None:
        for kind, label in [
            ("track", "AX Agentic AI 3기"),
            ("role", "매니저"),
            ("role", "튜터"),
            ("role", "수강생"),
        ]:
            connection.execute(
                ProfileOption.__table__.insert().values(
                    kind=kind, label=label, unique_key=kind + ":" + label.casefold()
                )
            )
    if "category" not in {
        c["name"] for c in inspect(connection).get_columns("comments")
    }:
        connection.execute(
            text(
                "ALTER TABLE comments ADD COLUMN category VARCHAR(12) NOT NULL DEFAULT 'question'"
            )
        )


async def initialize(engine, seed_demo):
    async with engine.begin() as connection:
        await connection.run_sync(ensure_schema)
    if seed_demo and engine.dialect.name == "sqlite":
        async with async_sessionmaker(engine).begin() as db:
            if await db.scalar(select(Project.id).limit(1)) is None:
                for i, (title, team, desc) in enumerate(
                    [
                        (
                            "KANT Coffee",
                            2,
                            "취향에 맞춰 음료 옵션을 고르고 미리 주문하는 커피 서비스",
                        ),
                        (
                            "Pace Club",
                            5,
                            "러닝 기록을 공유하고 함께 달릴 친구를 찾는 커뮤니티",
                        ),
                        (
                            "Sillage",
                            3,
                            "향의 노트를 비교하며 나에게 맞는 향수를 찾는 쇼핑몰",
                        ),
                    ]
                ):
                    db.add(
                        Project(
                            title=title,
                            stage=1,
                            team=team,
                            description=desc,
                            cover=str(i),
                        )
                    )
