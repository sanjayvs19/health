from datetime import date, timedelta
from typing import List
from app.utils import clock
from sqlalchemy.orm import Session
from app.models.activity import ActivityRecord
from app.models.sleep import SleepRecord
from app.models.food import FoodRecord
from app.models.self_report import SelfReport
from app.schemas.ai import AIPattern, AIGuidance, AIAnalysisResponse
from app.services.weekly import SLEEP_TARGET_HOURS, format_duration

# Don't call anything a "pattern" from fewer observations than this.
MIN_PAIRED_DAYS = 2

DISCLAIMER = (
    "HealthSnap provides wellness awareness information and does not provide medical diagnosis. "
    "Always consult a qualified healthcare professional regarding medical questions."
)


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


class AIAnalysisService:
    """
    Transparent pattern engine.
    Every observation is computed from the user's own logs (sleep, activity,
    meals, check-ins) and says how many records it is based on. Nothing is shown
    when there is not enough data - no placeholder numbers or invented streaks.
    """

    @staticmethod
    def analyze_user_wellness(db: Session, user_id: int) -> AIAnalysisResponse:
        since = clock.today() - timedelta(days=13)
        activities = db.query(ActivityRecord).filter(
            ActivityRecord.user_id == user_id, ActivityRecord.record_date >= since
        ).order_by(ActivityRecord.record_date.desc()).all()
        sleeps = db.query(SleepRecord).filter(
            SleepRecord.user_id == user_id, SleepRecord.record_date >= since
        ).order_by(SleepRecord.record_date.desc()).all()
        foods = db.query(FoodRecord).filter(FoodRecord.user_id == user_id).order_by(FoodRecord.created_at.desc()).limit(10).all()
        self_reports = db.query(SelfReport).filter(SelfReport.user_id == user_id).order_by(SelfReport.created_at.desc()).limit(10).all()

        patterns: List[AIPattern] = []
        guidance: List[AIGuidance] = []

        # 1. Sleep duration (and, when there is enough overlap, sleep vs. movement)
        if sleeps:
            avg_sleep = sum(s.hours for s in sleeps) / len(sleeps)
            below_target = avg_sleep < SLEEP_TARGET_HOURS
            detail = (
                f"Average sleep over your last {_plural(len(sleeps), 'logged night')} is {format_duration(avg_sleep)} "
                f"(target: {SLEEP_TARGET_HOURS:g}+ hours)."
            )

            steps_by_day = {a.record_date: a.steps for a in activities}
            short_days = [steps_by_day[s.record_date] for s in sleeps if s.hours < SLEEP_TARGET_HOURS and s.record_date in steps_by_day]
            rested_days = [steps_by_day[s.record_date] for s in sleeps if s.hours >= SLEEP_TARGET_HOURS and s.record_date in steps_by_day]
            tags = ["Sleep"]
            icons = ["😴"]
            if len(short_days) >= MIN_PAIRED_DAYS and len(rested_days) >= MIN_PAIRED_DAYS:
                short_avg = sum(short_days) / len(short_days)
                rested_avg = sum(rested_days) / len(rested_days)
                detail += (
                    f" On days after {SLEEP_TARGET_HOURS:g}+ hours of sleep you averaged {int(rested_avg):,} steps "
                    f"({_plural(len(rested_days), 'day')}); after shorter sleep, {int(short_avg):,} steps "
                    f"({_plural(len(short_days), 'day')})."
                )
                tags.append("Activity")
                icons.append("🏃")

            patterns.append(AIPattern(
                id="pattern-sleep",
                title="Sleep Duration" if len(tags) == 1 else "Sleep & Movement",
                tags=tags,
                signalIcons=icons,
                correlation=f"Based on {_plural(len(sleeps), 'night')}",
                summary=(
                    "Your recent sleep has been below your target." if below_target
                    else "Your recent sleep has met your target."
                ),
                detail=detail,
                type="observation",
                color="purple" if below_target else "emerald"
            ))
            if below_target:
                guidance.append(AIGuidance(
                    id="guide-sleep-1",
                    title="Protect Your Sleep Window",
                    category="Rest & Recovery",
                    icon="Moon",
                    description="Try a consistent bedtime and a 30-minute wind-down without screens.",
                    actionLabel="Got it",
                ))

        # 2. Meals
        if foods:
            avg_cal = sum((f.calories or 0) for f in foods) / len(foods)
            avg_protein = sum((f.protein or 0) for f in foods) / len(foods)
            patterns.append(AIPattern(
                id="pattern-food",
                title="Meal Log Overview",
                tags=["Food"],
                signalIcons=["📸"],
                correlation=f"Based on {_plural(len(foods), 'meal')}",
                summary=(
                    f"Your logged meal was about {int(avg_cal)} kcal with {int(avg_protein)} g protein."
                    if len(foods) == 1 else
                    f"Your last {len(foods)} logged meals averaged {int(avg_cal)} kcal and {int(avg_protein)} g protein."
                ),
                detail="Calorie and macro values come from your logged meals and are estimates, not measurements.",
                type="observation",
                color="blue"
            ))

        # 3. Check-ins
        if self_reports:
            fatigue = [r for r in self_reports if r.feeling in ["Tired", "Stressed", "Low energy"]]
            if len(fatigue) >= MIN_PAIRED_DAYS:
                patterns.append(AIPattern(
                    id="pattern-fatigue-trend",
                    title="Tiredness in Your Check-ins",
                    tags=["Journal"],
                    signalIcons=["📝"],
                    correlation=f"{len(fatigue)} of last {len(self_reports)} check-ins",
                    summary="You reported tiredness or strain on several recent entries.",
                    detail="If this keeps up, consider whether sleep, hydration or workload could be playing a part - and talk to a professional if you are worried.",
                    type="observation",
                    color="amber"
                ))
                guidance.append(AIGuidance(
                    id="guide-fatigue-break",
                    title="Mindful Micro-Breaks",
                    category="Stress & Focus",
                    icon="Clock",
                    description="Step away from screens for 5 minutes every 90 minutes. Rest your eyes and stretch.",
                    actionLabel="Got it",
                ))

        if not (sleeps or activities or foods or self_reports):
            return AIAnalysisResponse(patterns=[], guidance=[], disclaimer=DISCLAIMER)

        guidance.append(AIGuidance(
            id="guide-water-1",
            title="Stay Hydrated",
            category="Hydration Habits",
            icon="Droplets",
            description="Regular water through the day helps energy and focus - a glass every couple of hours is an easy rhythm.",
            actionLabel="Got it",
        ))

        return AIAnalysisResponse(patterns=patterns, guidance=guidance, disclaimer=DISCLAIMER)

ai_service = AIAnalysisService()
