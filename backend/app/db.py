from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings


def normalize_async_database_url(raw_url: str) -> tuple[str, dict[str, Any]]:
    """Normalize standard Postgres URLs (e.g. Neon) for SQLAlchemy + asyncpg.

    - Converts `postgres://` / `postgresql://` -> `postgresql+asyncpg://`
    - Strips libpq-only params (`sslmode`, `channel_binding`) rejected by asyncpg
    - Translates `sslmode=require|verify-ca|verify-full` -> `connect_args["ssl"] = "require"`
    - Disables asyncpg statement cache on Neon `-pooler` hosts (PgBouncer safety)
    """
    parsed = urlsplit(raw_url)
    scheme = parsed.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"

    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)

    connect_args: dict[str, Any] = {}
    if sslmode in ("require", "verify-ca", "verify-full"):
        connect_args["ssl"] = "require"

    host = (parsed.hostname or "").lower()
    if "-pooler." in host:
        connect_args["statement_cache_size"] = 0

    normalized = urlunsplit((scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment))
    return normalized, connect_args


settings = get_settings()
_db_url, _connect_args = normalize_async_database_url(settings.database_url)

engine = create_async_engine(
    _db_url,
    echo=settings.app_env == "development",
    pool_pre_ping=True,
    connect_args=_connect_args,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
