"""Run independent read-only queries concurrently.

The app's Postgres lives on Neon, often hundreds of milliseconds away over
the network. The dataset is tiny, so query *execution* time is negligible —
the real cost on a page like the dashboard is paying that round-trip
latency once per query, serially, for half a dozen independent SELECTs.
Firing them concurrently (each on its own pooled connection — SQLAlchemy's
QueuePool is built for exactly this) collapses N round trips into ~1.

Only safe for queries that don't depend on each other's results and don't
share a SQLAlchemy Session (Sessions aren't thread-safe) — each callable
here is expected to open its own session, the same way background tasks
already do elsewhere in this codebase.
"""

from concurrent.futures import ThreadPoolExecutor
from typing import Callable, TypeVar

T = TypeVar("T")


def run_parallel(*fns: Callable[[], T]) -> list[T]:
    if not fns:
        return []
    with ThreadPoolExecutor(max_workers=len(fns)) as pool:
        futures = [pool.submit(fn) for fn in fns]
        return [f.result() for f in futures]
