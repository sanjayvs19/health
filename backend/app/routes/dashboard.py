from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date
from app.database import get_db
from app.models.user import User
from app.models.wellness import WellnessRecord
from app.models.activity import ActivityRecord
from app.models.sleep import SleepRecord
from app.models.food import FoodRecord
from app.models.self_report import SelfReport
from app.schemas.dashboard import DashboardResponse
from app.routes.auth import format_user_response
from app.routes.food import format_food_response
from app.services.ai_service import ai_service
from app.services.weekly import weekly_activity, weekly_sleep, sleep_awareness_message
from app.utils.dependencies import get_current_user

router = APIRouter(prefix="/dashboard", tags=["Dashboard Aggregation"])

@router.get("", response_model=DashboardResponse)
def get_dashboard_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Unified Dashboard Aggregation API:
    - Returns authenticated user's isolated data
    - Real database values for score, activity, sleep, food, journal
    - Integrated AI patterns and guidance
    """
    # 1. Latest wellness score (null until the user has one — no fake seeds)
    score_dict = None
    latest_score_rec = db.query(WellnessRecord).filter(
        WellnessRecord.user_id == current_user.id
    ).order_by(WellnessRecord.created_at.desc()).first()

    if latest_score_rec:
        score_dict = {
            "score": latest_score_rec.score,
            "max": latest_score_rec.max_score,
            "status": latest_score_rec.status,
            "trend": latest_score_rec.trend,
            "subScores": {
                "activity": latest_score_rec.activity_subscore,
                "sleep": latest_score_rec.sleep_subscore,
                "nutrition": latest_score_rec.nutrition_subscore,
                "journal": latest_score_rec.journal_subscore
            }
        }

    # 2. Activity status (null when the user has no record today — no fake seeds)
    activity_dict = None
    today = date.today()
    activity_rec = db.query(ActivityRecord).filter(
        ActivityRecord.user_id == current_user.id,
        ActivityRecord.record_date == today
    ).first()

    if activity_rec:
        activity_dict = {
            "steps": activity_rec.steps,
            "goal": activity_rec.goal,
            "activeMinutes": activity_rec.active_minutes,
            "activeGoal": activity_rec.active_goal,
            "distanceKm": activity_rec.distance_km,
            "caloriesBurned": activity_rec.calories_burned,
            "percentAchieved": activity_rec.percent_achieved,
            "weeklyData": weekly_activity(db, current_user.id, today),
            # Steps are stored per day, not per hour, so there is nothing real to chart here.
            "hourlyDistribution": []
        }

    # 3. Sleep status (null when the user has no record today — no fake seeds)
    sleep_dict = None
    sleep_rec = db.query(SleepRecord).filter(
        SleepRecord.user_id == current_user.id,
        SleepRecord.record_date == today
    ).first()

    if sleep_rec:
        sleep_dict = {
            "lastNightDuration": sleep_rec.duration_str,
            "hours": sleep_rec.hours,
            "goalDuration": "7–8h",
            "quality": sleep_rec.quality,
            "efficiency": sleep_rec.efficiency,
            "deepSleep": sleep_rec.deep_sleep,
            "remSleep": sleep_rec.rem_sleep,
            "lightSleep": sleep_rec.light_sleep,
            "weeklyData": weekly_sleep(db, current_user.id, today),
            "awarenessMessage": sleep_awareness_message(sleep_rec.hours)
        }

    # 4. Food logs
    food_records = db.query(FoodRecord).filter(
        FoodRecord.user_id == current_user.id
    ).order_by(FoodRecord.created_at.desc()).limit(15).all()

    food_list = []
    for f in food_records:
        food_list.append({
            "id": f"food-{f.id}",
            "date": f.created_at.strftime("%Y-%m-%d"),
            "timestamp": f.created_at.strftime("%b %d, %I:%M %p"),
            "title": f.title,
            "calories": f.calories,
            "protein": f.protein,
            "carbs": f.carbs,
            "fat": f.fat,
            "status": f.status
        })

    # If the user has no food logs yet, return an empty list (frontend shows a clean state).
    if not food_list:
        food_list = []

    # 5. Journal entries
    journal_records = db.query(SelfReport).filter(
        SelfReport.user_id == current_user.id
    ).order_by(SelfReport.created_at.desc()).limit(15).all()

    journal_list = []
    for j in journal_records:
        journal_list.append({
            "id": f"journal-{j.id}",
            "date": j.created_at.strftime("%Y-%m-%d"),
            "timestamp": j.created_at.strftime("%b %d, %I:%M %p"),
            "feeling": j.feeling,
            "feelingEmoji": j.feeling_emoji,
            "symptoms": j.symptoms,
            "severity": j.severity,
            "duration": j.duration,
            "notes": j.notes
        })

    if not journal_list:
        journal_list = []

    # 6. AI Analysis
    ai_result = ai_service.analyze_user_wellness(db, current_user.id)

    # 7. Notifications (only when the account has real data — no fabricated items)
    notifications = []
    if activity_rec:
        notifications.append({
            "id": "notif-act-2",
            "type": "suggestion",
            "title": "Daily Activity Milestone",
            "message": f"You're at {activity_rec.steps:,} steps ({activity_rec.percent_achieved}% of goal).",
            "time": "1 hour ago",
            "read": False,
            "icon": "Lightbulb"
        })
    if food_list or journal_list:
        notifications.append({
            "id": "notif-ai-1",
            "type": "pattern",
            "title": "Wellness Pattern Ready",
            "message": "AI analysis synthesized your recent wellness observations.",
            "time": "Just now",
            "read": False,
            "icon": "BellRing"
        })

    return DashboardResponse(
        user=format_user_response(current_user),
        wellnessScore=score_dict,
        activity=activity_dict,
        sleep=sleep_dict,
        foodLogs=food_list,
        journalEntries=journal_list,
        patterns=ai_result.patterns,
        guidance=ai_result.guidance,
        notifications=notifications,
        disclaimer="HealthSnap is an AI-powered wellness awareness companion. It is not intended to provide medical advice, diagnosis, or treatment."
    )
