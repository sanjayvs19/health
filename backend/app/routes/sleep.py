from typing import List
from datetime import date
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.models.sleep import SleepRecord
from app.schemas.sleep import SleepCreate, SleepResponse, SleepSummaryResponse, WeeklySleepItem
from app.services.weekly import weekly_sleep, sleep_awareness_message, format_duration
from app.utils import clock
from app.utils.dependencies import get_current_user

router = APIRouter(prefix="/sleep", tags=["Sleep & Recovery"])

@router.post("", response_model=SleepResponse, status_code=status.HTTP_201_CREATED)
def log_sleep(
    sleep_in: SleepCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Log or update daily sleep record"""
    rec_date = sleep_in.record_date or clock.today()
    record = db.query(SleepRecord).filter(
        SleepRecord.user_id == current_user.id,
        SleepRecord.record_date == rec_date
    ).first()

    dur_str = sleep_in.duration_str or format_duration(sleep_in.hours)

    if not record:
        record = SleepRecord(
            user_id=current_user.id,
            record_date=rec_date,
            hours=sleep_in.hours,
            duration_str=dur_str,
            quality=sleep_in.quality,
            efficiency=sleep_in.efficiency,
            deep_sleep=sleep_in.deep_sleep or "--",
            rem_sleep=sleep_in.rem_sleep or "--",
            light_sleep=sleep_in.light_sleep or "--"
        )
        db.add(record)
    else:
        record.hours = sleep_in.hours
        record.duration_str = dur_str
        record.quality = sleep_in.quality
        record.efficiency = sleep_in.efficiency
        if sleep_in.deep_sleep:
            record.deep_sleep = sleep_in.deep_sleep
        if sleep_in.rem_sleep:
            record.rem_sleep = sleep_in.rem_sleep
        if sleep_in.light_sleep:
            record.light_sleep = sleep_in.light_sleep

    db.commit()
    db.refresh(record)
    return record

@router.get("", response_model=SleepSummaryResponse)
def get_sleep_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve today's sleep record (null if nothing is logged yet) and the real 7-day history"""
    today = clock.today()
    record = db.query(SleepRecord).filter(
        SleepRecord.user_id == current_user.id,
        SleepRecord.record_date == today
    ).first()

    return SleepSummaryResponse(
        current=record,
        weeklyData=[WeeklySleepItem(**item) for item in weekly_sleep(db, current_user.id, today)],
        awarenessMessage=sleep_awareness_message(record.hours) if record else ""
    )
