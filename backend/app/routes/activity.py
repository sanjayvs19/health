from typing import List
from datetime import date
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.models.activity import ActivityRecord
from app.schemas.activity import ActivityCreate, ActivityResponse, ActivitySummaryResponse, WeeklyActivityItem
from app.services.weekly import weekly_activity
from app.utils import clock
from app.utils.dependencies import get_current_user

router = APIRouter(prefix="/activity", tags=["Activity & Movement"])

@router.post("", response_model=ActivityResponse, status_code=status.HTTP_201_CREATED)
def log_activity(
    activity_in: ActivityCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Log or update daily activity metrics"""
    rec_date = activity_in.record_date or clock.today()
    record = db.query(ActivityRecord).filter(
        ActivityRecord.user_id == current_user.id,
        ActivityRecord.record_date == rec_date
    ).first()

    percent = min(100, int((activity_in.steps / max(1, activity_in.goal)) * 100))

    if not record:
        record = ActivityRecord(
            user_id=current_user.id,
            record_date=rec_date,
            steps=activity_in.steps,
            goal=activity_in.goal,
            active_minutes=activity_in.active_minutes,
            active_goal=activity_in.active_goal,
            distance_km=activity_in.distance_km,
            calories_burned=activity_in.calories_burned,
            percent_achieved=percent
        )
        db.add(record)
    else:
        record.steps = activity_in.steps
        record.goal = activity_in.goal
        record.active_minutes = activity_in.active_minutes
        record.active_goal = activity_in.active_goal
        record.distance_km = activity_in.distance_km
        record.calories_burned = activity_in.calories_burned
        record.percent_achieved = percent

    db.commit()
    db.refresh(record)
    return record

@router.get("", response_model=ActivitySummaryResponse)
def get_activity_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve today's activity (null if nothing is logged yet) and the real 7-day history"""
    today = clock.today()
    record = db.query(ActivityRecord).filter(
        ActivityRecord.user_id == current_user.id,
        ActivityRecord.record_date == today
    ).first()

    return ActivitySummaryResponse(
        current=record,
        weeklyData=[WeeklyActivityItem(**item) for item in weekly_activity(db, current_user.id, today)]
    )
