from sqlalchemy import inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from .models import AppliedMigration, Base, ProfileOption, Project, Topic

DEFAULT_TRACKS = (
    "AX1",
    "AX2",
    "AX3",
    "AX4",
    "PD1",
    "DS1",
    "DS2",
    "LLM1",
    "LLM2",
    "PA1",
    "PA2",
    "PA3",
    "운영진",
)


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
    if connection.dialect.name == "postgresql":
        # Only the backend table owner needs access, including on Supabase.
        for table in (
            "inquiries",
            "inquiry_posts",
            "inquiry_access",
            "inquiry_mail",
            "inquiry_receipts",
        ):
            connection.execute(text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))
            connection.execute(text(f"REVOKE ALL ON {table} FROM PUBLIC"))
        for role in ("anon", "authenticated"):
            if connection.scalar(
                text("SELECT 1 FROM pg_roles WHERE rolname=:role"), {"role": role}
            ):
                connection.execute(
                    text(
                        f"REVOKE ALL ON inquiries, inquiry_posts, inquiry_access, inquiry_mail, inquiry_receipts FROM {role}"
                    )
                )
    if connection.scalar(select(Topic.id).limit(1)) is None:
        for number, title, description in [
            (
                1,
                "AI 프론트엔드",
                "AI를 활용해 사용자가 직접 보고 조작하는 웹 화면을 만듭니다.",
            ),
            (
                2,
                "AI 백엔드",
                "AI를 활용해 서버의 핵심 기능을 설계하고 API와 데이터베이스를 구현합니다.",
            ),
            (
                3,
                "RAG Agent 프로젝트",
                "관련 자료를 검색하고 검색 결과에 근거해 답변하는 AI 에이전트를 만듭니다.",
            ),
            (
                4,
                "오케스트레이션 프로젝트",
                "여러 AI 에이전트와 도구를 연결해 복잡한 작업을 단계별로 처리합니다.",
            ),
            (
                5,
                "AX 서비스 런칭 프로젝트",
                "실제 사용자의 문제를 해결하는 AX 서비스를 기획하고 개발해 출시합니다.",
            ),
            (
                None,
                "AI Kaggle 프로젝트",
                "캐글 데이터를 분석하고 모델을 학습시켜 예측 성능을 비교하고 개선합니다.",
            ),
        ]:
            connection.execute(
                Topic.__table__.insert().values(
                    number=number, title=title, description=description
                )
            )
    if "team_name" not in {
        c["name"] for c in inspect(connection).get_columns("projects")
    }:
        connection.execute(
            text("ALTER TABLE projects ADD COLUMN team_name VARCHAR(40)")
        )
    if "owner" not in {c["name"] for c in inspect(connection).get_columns("projects")}:
        connection.execute(text("ALTER TABLE projects ADD COLUMN owner VARCHAR"))
    student_columns = {c["name"] for c in inspect(connection).get_columns("students")}
    for field, definition in (
        ("pending_role", "VARCHAR(80)"),
        ("consent_version", "VARCHAR(20)"),
        ("consent_at", "INTEGER"),
        ("suspended", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("deleted_at", "INTEGER"),
        ("original_name", "VARCHAR"),
    ):
        if field not in student_columns:
            connection.execute(
                text(f"ALTER TABLE students ADD COLUMN {field} {definition}")
            )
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
    tracks = connection.scalars(
        select(ProfileOption.label).where(ProfileOption.kind == "track")
    ).all()
    # Only replace the untouched legacy list. Profiles and comment snapshots keep their labels.
    if tracks == ["AX Agentic AI 3기"]:
        connection.execute(
            ProfileOption.__table__.delete().where(
                ProfileOption.kind == "track",
                ProfileOption.label == "AX Agentic AI 3기",
            )
        )
        tracks = []
    # Apply once so removing the guest option in admin survives restarts.
    migration = "invited-expert-role-v1"
    roles = list(
        connection.scalars(
            select(ProfileOption.label).where(ProfileOption.kind == "role")
        )
    )
    new_roles = [] if roles else ["매니저", "튜터", "수강생"]
    if not connection.scalar(
        select(AppliedMigration.name).where(AppliedMigration.name == migration)
    ):
        if "초청 전문가" not in roles:
            new_roles.append("초청 전문가")
        connection.execute(AppliedMigration.__table__.insert().values(name=migration))
    for kind, labels in [
        ("track", DEFAULT_TRACKS if not tracks else ()),
        ("role", new_roles),
    ]:
        for label in labels:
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
        if engine.dialect.name == "postgresql":
            # 여러 인스턴스가 동시에 시작해도 초기 주제와 테이블은 한 번만 생성한다.
            await connection.execute(text("SELECT pg_advisory_xact_lock(73031301)"))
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
