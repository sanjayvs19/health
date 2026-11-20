"""Daily usage limits for paid AI calls, so one user (or a flood of new sign-ups)
cannot run up the bill. Counters live in the database, so they survive restarts."""
from datetime import datetime
from typing import Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.ai_usage import AiUsage

GLOBAL_USER_ID = 0


def _today():
    return datetime.utcnow().date()


def _row(db: Session, user_id: int, kind: str) -> AiUsage:
    day = _today()
    query = db.query(AiUsage).filter(
        AiUsage.user_id == user_id, AiUsage.usage_date == day, AiUsage.kind == kind
    )
    row = query.first()
    if row is None:
        row = AiUsage(user_id=user_id, usage_date=day, kind=kind, count=0)
        db.add(row)
        try:
            db.commit()
        except IntegrityError:  # another request created it first
            db.rollback()
            row = query.first()
    return row


def _bump(db: Session, row: AiUsage, limit: int) -> bool:
    """Atomically add one use if the row is still under `limit`."""
    updated = (
        db.query(AiUsage)
        .filter(AiUsage.id == row.id, AiUsage.count < limit)
        .update({AiUsage.count: AiUsage.count + 1}, synchronize_session=False)
    )
    db.commit()
    return bool(updated)


def reserve(db: Session, user_id: int, kind: str, per_user_limit: int, global_limit: int) -> Optional[str]:
    """Count one use. Returns None when allowed, otherwise a message for the user."""
    user_row = _row(db, user_id, kind)
    global_row = _row(db, GLOBAL_USER_ID, kind)

    if not _bump(db, user_row, per_user_limit):
        return f"You've used all {per_user_limit} photo analyses for today. Please enter the meal details yourself, or try again tomorrow."
    if not _bump(db, global_row, global_limit):
        refund(db, user_id, kind)
        return "Photo analysis has reached its daily capacity for everyone. Please enter the meal details yourself, or try again tomorrow."
    return None


def refund(db: Session, user_id: int, kind: str) -> None:
    """Give back a use that never reached the AI (e.g. the service was down)."""
    for uid in (user_id, GLOBAL_USER_ID):
        db.query(AiUsage).filter(
            AiUsage.user_id == uid, AiUsage.usage_date == _today(),
            AiUsage.kind == kind, AiUsage.count > 0,
        ).update({AiUsage.count: AiUsage.count - 1}, synchronize_session=False)
    db.commit()


def remaining(db: Session, user_id: int, kind: str, per_user_limit: int) -> Tuple[int, int]:
    """(used_today, left_today) for one user."""
    row = db.query(AiUsage).filter(
        AiUsage.user_id == user_id, AiUsage.usage_date == _today(), AiUsage.kind == kind
    ).first()
    used = row.count if row else 0
    return used, max(0, per_user_limit - used)
