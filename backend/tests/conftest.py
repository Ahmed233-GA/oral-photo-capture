import os
from collections.abc import Generator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings
from app.database import get_db
from app.main import create_app
from app.storage import LocalDiskStorage, get_storage

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    os.environ.get(
        "DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/oral_capture_test",
    ),
)


@pytest.fixture(scope="session")
def migrated_engine():
    """Run Alembic migrations cleanly against a real PostgreSQL test database."""
    backend_root = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_root / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_root / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)

    command.downgrade(alembic_cfg, "base")
    command.upgrade(alembic_cfg, "head")

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True, future=True)
    yield engine
    engine.dispose()


@pytest.fixture()
def db_session(migrated_engine) -> Generator[Session, None, None]:
    """Provide a clean PostgreSQL state per test by truncating tables."""
    session_local = sessionmaker(
        bind=migrated_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    with migrated_engine.begin() as conn:
        conn.execute(
            text("TRUNCATE TABLE oral_photos, photo_sessions, users RESTART IDENTITY CASCADE")
        )

    db = session_local()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def upload_dir(tmp_path: Path) -> Path:
    path = tmp_path / "uploads"
    path.mkdir(parents=True, exist_ok=True)
    return path


@pytest.fixture()
def test_settings(upload_dir: Path) -> Settings:
    return Settings(
        database_url=TEST_DATABASE_URL,
        jwt_secret_key="test-secret-key-at-least-32-chars-long",
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
        upload_dir=upload_dir,
        max_upload_mb=1,  # 1 MB cap in tests so 413 test stays fast and lightweight
        rate_limit_enabled=False,
        cors_origins="http://localhost:3000",
    )


@pytest.fixture()
def client(
    db_session: Session,
    test_settings: Settings,
    upload_dir: Path,
) -> Generator[TestClient, None, None]:
    app = create_app(settings=test_settings)
    storage = LocalDiskStorage(upload_dir)

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_storage] = lambda: storage

    with TestClient(app) as test_client:
        yield test_client
