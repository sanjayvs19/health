"""Seven-day chart data built only from what the user actually logged.

Days without a record are returned as zeros / "--" so charts stay aligned
without inventing numbers.
"""
from datetime import date, timedelta
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models.activity import ActivityRecord
from app.models.sleep import SleepRecord

DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
SLEEP_TARGET_HOURS = 7.0


def _last_seven_days(today: date) -> List[date]:
    return [today - timedelta(days=i) for i in range(6, -1, -1)]


def format_duration(hours: float) -> str:
    total_minutes = int(round(hours * 60))
    return f"{total_minutes // 60}h {total_minutes % 60:02d}m"


def weekly_activity(db: Session, user_id: int, today: date) -> List[Dict]:
    days = _last_seven_days(today)
    records = {
        r.record_date: r
        for r in db.query(ActivityRecord).filter(
            ActivityRecord.user_id == user_id,
            ActivityRecord.record_date >= days[0],
            ActivityRecord.record_date <= days[-1],
        )
    }
    return [
        {
            "day": DAY_NAMES[d.weekday()],
            "steps": records[d].steps if d in records else 0,
            "activeMin": records[d].active_minutes if d in records else 0,
        }
        for d in days
    ]


def weekly_sleep(db: Session, user_id: int, today: date) -> List[Dict]:
    days = _last_seven_days(today)
    records = {
        r.record_date: r
        for r in db.query(SleepRecord).filter(
            SleepRecord.user_id == user_id,
            SleepRecord.record_date >= days[0],
            SleepRecord.record_date <= days[-1],
        )
    }
    items = []
    for d in days:
        rec = records.get(d)
        items.append({
            "day": DAY_NAMES[d.weekday()],
            "duration": rec.duration_str if rec else "--",
            "hours": round(rec.hours, 2) if rec else 0.0,
            "quality": rec.quality if rec else "--",
        })
    return items


def sleep_awareness_message(hours: float) -> str:
    if hours >= SLEEP_TARGET_HOURS:
        return "Your last recorded sleep meets the 7+ hour range most adults aim for. Keeping a consistent bedtime helps maintain it."
    return (
        f"You logged {format_duration(hours)} of sleep. Most adults feel best with 7-9 hours - "
        "a 30-minute wind-down routine before bed can help."
    )
