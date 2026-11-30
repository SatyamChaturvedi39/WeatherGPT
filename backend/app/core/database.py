"""
Database engine and session management for Neon PostgreSQL.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.core.config import get_settings

settings = get_settings()

_engine_kwargs: dict = {"pool_pre_ping": True}  # Reconnect on stale connections (Neon scale-to-zero)
if not settings.DATABASE_URL.startswith("sqlite"):
    # SQLite (used by CI) has no connection pool sizing; passing these makes
    # create_engine raise TypeError at import time.
    _engine_kwargs.update(pool_size=5, max_overflow=10)

engine = create_engine(settings.DATABASE_URL, **_engine_kwargs)

# Result of the startup connection attempt (set in app.main lifespan)
DB_STATUS: dict = {"connected": False, "error": "not initialised"}

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy models."""
    pass


def get_db():
    """
    FastAPI dependency that provides a database session.
    Automatically closes the session when the request is done.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
