"""
The user's own calendar day.

The server (for example Render) runs in UTC, but "today" for a person in India or
California starts at a different moment. The website sends its UTC offset in the
`X-UTC-Offset` header (minutes to ADD to UTC to get local time, e.g. 330 for IST),
the middleware below stores it for the request, and everything that needs "today"
or "which day was this logged" asks this module instead of using date.today().

Records are still stored in UTC; only the day boundaries move.
"""
from __future__ import annotations

from contextvars import ContextVar
from datetime import date, datetime, timedelta
from typing import Optional

# Real-world offsets run from UTC-12:00 to UTC+14:00.
_MIN_OFFSET, _MAX_OFFSET = -12 * 60, 14 * 60
_offset_minutes: ContextVar[int] = ContextVar("utc_offset_minutes", default=0)


def parse_offset(raw: Optional[str]) -> int:
    """Turn the header value into a safe number of minutes (0 when missing or odd)."""
    try:
        minutes = int(str(raw).strip())
    except (TypeError, ValueError):
        return 0
    return minutes if _MIN_OFFSET <= minutes <= _MAX_OFFSET else 0


def utc_offset_minutes() -> int:
    return _offset_minutes.get()


def local_now() -> datetime:
    return datetime.utcnow() + timedelta(minutes=_offset_minutes.get())


def today() -> date:
    """The current calendar day for the person making this request."""
    return local_now().date()


def to_local(moment: Optional[datetime]) -> Optional[datetime]:
    """A stored (naive UTC) time as the person's wall-clock time."""
    return moment + timedelta(minutes=_offset_minutes.get()) if moment else moment


def local_date(moment: Optional[datetime]) -> Optional[date]:
    local = to_local(moment)
    return local.date() if local else None


def day_bounds_utc(start: date, end: date) -> tuple[datetime, datetime]:
    """Naive-UTC [start, end] covering the person's local days start..end inclusive."""
    shift = timedelta(minutes=_offset_minutes.get())
    first = datetime.combine(start, datetime.min.time()) - shift
    last = datetime.combine(end, datetime.max.time()) - shift
    return first, last


class ClientClockMiddleware:
    """Pure ASGI middleware: remember the caller's UTC offset for the whole request."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        raw = None
        for name, value in scope.get("headers", []):
            if name == b"x-utc-offset":
                raw = value.decode("latin-1")
                break
        token = _offset_minutes.set(parse_offset(raw))
        try:
            await self.app(scope, receive, send)
        finally:
            _offset_minutes.reset(token)
