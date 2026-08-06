from collections.abc import Generator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    """All ORM models inherit from this. Alembic reads Base.metadata
    to know what tables *should* exist when autogenerating migrations."""


_engine: Engine | None = None


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        # Neon hands out URLs starting with postgresql://, which SQLAlchemy
        # routes to the old psycopg2 driver. We use psycopg (v3), so rewrite
        # the scheme to pick the right driver.
        url = settings.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        # Neon closes idle connections when it scales to zero, so stale ones
        # need handling — but pool_pre_ping does that with a real round trip
        # on every single checkout, and Neon is often hundreds of ms away
        # over the network, so pre_ping was quietly doubling the cost of
        # every request. pool_recycle proactively retires a connection
        # before Neon's own idle timeout ever gets a chance to close it
        # from underneath us — same safety, without paying a network round
        # trip up front on every request.
        #
        # pool_size=8: a few endpoints (the dashboard) fire up to ~7
        # independent queries concurrently (see concurrency.py) to turn
        # several round trips into one — that only pays off once the pool
        # already has that many *live* connections. Establishing a brand
        # new physical connection to Neon is itself slow (real TCP+TLS
        # round trips, sometimes seconds if the branch's compute was
        # suspended), and pool growth isn't free either — so without
        # headroom here, the first burst of concurrent queries ends up
        # paying for new-connection setup instead of actually running in
        # parallel. warm_pool() (called on startup) pre-opens this many
        # connections up front, so that cost is paid once at boot, not on
        # a user's first page load.
        _engine = create_engine(url, pool_recycle=180, pool_size=8, max_overflow=4)
    return _engine


def warm_pool() -> None:
    """Eagerly establish pool_size connections so the first real requests
    — which may fire several queries concurrently — find a warm pool
    instead of each paying for a brand new connection to Neon."""
    engine = get_engine()
    conns = [engine.connect() for _ in range(engine.pool.size())]
    for c in conns:
        c.close()


# expire_on_commit=False lets us return ORM objects from endpoints after
# committing without SQLAlchemy re-fetching every attribute.
SessionLocal = sessionmaker(autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency: one database session per request, always closed."""
    with SessionLocal(bind=get_engine()) as session:
        yield session
