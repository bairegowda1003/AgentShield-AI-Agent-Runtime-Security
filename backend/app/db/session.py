from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


def is_sqlite_url(database_url: str) -> bool:
    return database_url.startswith("sqlite")


def build_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy 2.0 engine configured safely for SQLite or PostgreSQL."""
    sqlite_mode = is_sqlite_url(database_url)
    engine_kwargs: dict[str, Any] = {
        "future": True,
        "pool_pre_ping": not sqlite_mode,
    }

    if sqlite_mode:
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    else:
        # Lightweight pool sizing suitable for PostgreSQL on constrained local hardware.
        engine_kwargs["pool_size"] = 5
        engine_kwargs["max_overflow"] = 5

    db_engine = create_engine(database_url, **engine_kwargs)

    if sqlite_mode:

        @event.listens_for(db_engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA busy_timeout=5000;")
            cursor.close()

    return db_engine


engine = build_engine(settings.resolved_database_url)
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
