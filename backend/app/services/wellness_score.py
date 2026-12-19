"""Compute the 0-100 wellness score from data the user actually logged.

The score is a weighted blend of four sub-scores, each derived only from the
last 7 days of that user's own records:

    activity  (30%) - steps and active minutes against their goals
    sleep     (35%) - distance from the 7-9 hour range, plus reported quality
    nutrition (25%) - macro balance (protein / carbs / fat) of logged meals
    journal   (10%) - how the user reports feeling in their check-ins

Rules that keep it honest:

* A sub-score is ``None`` when there is no data for it. The overall score
  re-weights the sub-scores that do exist, so missing data is never counted as
  a failure and a brand-new account has no score at all (instead of a fake
  number).
* Within each sub-score 75% is how well the person did and 25% is how
  consistently they logged it, so one perfect day cannot read as a perfect week.
* "trend" compares the current 7-day score with the previous 7 days. When there
  is no earlier history it says so rather than inventing a number.
"""
from __future__ import annotations

import math
import re
from datetime import date, datetime, time, timedelta
from typing import Dict, Optional

from sqlalchemy.orm import Session

from app.models.activity import ActivityRecord
from app.models.food import FoodRecord
from app.models.self_report import SelfReport
from app.models.sleep import SleepRecord
from app.models.wellness import WellnessRecord

WINDOW_DAYS = 7
WEIGHTS = {"activity": 0.30, "sleep": 0.35, "nutrition": 0.25, "journal": 0.10}

# Most adults feel best with this much sleep; score full marks inside the range.
SLEEP_MIN_HOURS = 7.0
SLEEP_MAX_HOURS = 9.0

QUALITY_SCORES = {
    "optimal": 100,
    "excellent": 100,
    "great": 100,
    "good": 90,
    "fair": 70,
    "okay": 70,
    "poor": 50,
    "bad": 40,
}
SEVERITY_SCORES = {"mild": 100, "moderate": 75, "high": 50, "severe": 40}

POSITIVE_FEELINGS = {
    "great", "good", "energized", "energised", "energetic", "calm", "refreshed", "fresh",
    "happy", "well", "positive", "rested", "relaxed",
}
NEGATIVE_FEELINGS = {
    "tired", "stressed", "anxious", "sick", "unwell", "sad", "irritable", "pain", "pains",
    "painful", "headache", "headaches", "fatigue", "fatigued", "exhausted", "drained",
    "bad", "awful", "terrible", "dizzy", "nauseous", "worried",
}
NEGATORS = {"not", "no", "never", "without", "hardly", "barely", "aint"}


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _round(value: float) -> int:
    return math.floor(value + 0.5)


def _mean(values):
    values = [v for v in values if v is not None]
    return sum(values) / len(values) if values else None


def _range_score(value: Optional[float], low: float, high: float, penalty: float = 3.0) -> Optional[float]:
    """100 inside [low, high], dropping the further the value strays outside it."""
    if value is None:
        return None
    if low <= value <= high:
        return 100.0
    if value < low:
        return _clamp(100 - (low - value) * penalty)
    return _clamp(100 - (value - high) * penalty)


def _blend(performance: Optional[float], days_logged: int) -> Optional[int]:
    """Combine how well a person did with how consistently they logged it."""
    if performance is None:
        return None
    consistency = _clamp(days_logged / WINDOW_DAYS, 0.0, 1.0) * 100
    return _round(0.75 * performance + 0.25 * consistency)


def _sleep_duration_score(hours: float) -> float:
    if SLEEP_MIN_HOURS <= hours <= SLEEP_MAX_HOURS:
        return 100.0
    if hours < SLEEP_MIN_HOURS:
        return _clamp(100 - (SLEEP_MIN_HOURS - hours) * 25)
    return _clamp(100 - (hours - SLEEP_MAX_HOURS) * 15)


def _feeling_score(feeling: Optional[str]) -> float:
    """Score a free-text mood. Whole words only ("painting" is not "pain") and a
    nearby "not"/"no"/"n't" flips the meaning ("not good" is bad, "no pain" is good)."""
    text = (feeling or "").lower().replace("\u2019", "'")
    tokens = re.findall(r"[a-z]+(?:'[a-z]+)?", text)
    positive = negative = 0
    for i, token in enumerate(tokens):
        if token in POSITIVE_FEELINGS:
            sentiment = 1
        elif token in NEGATIVE_FEELINGS or (token == "low" and tokens[i + 1:i + 2] == ["energy"]):
            sentiment = -1
        else:
            continue
        if any(t in NEGATORS or t.endswith("n't") for t in tokens[max(0, i - 2):i]):
            sentiment = -sentiment
        if sentiment > 0:
            positive += 1
        else:
            negative += 1
    if negative and negative >= positive:
        return 55.0
    if positive:
        return 100.0
    return 75.0


def _window_bounds(today: date, offset_days: int):
    end = today - timedelta(days=offset_days)
    start = end - timedelta(days=WINDOW_DAYS - 1)
    return start, end


def _subscores(db: Session, user_id: int, start: date, end: date) -> Dict[str, Optional[int]]:
    start_dt = datetime.combine(start, time.min)
    end_dt = datetime.combine(end, time.max)

    # Activity: how close each logged day got to the step and active-minute goals.
    activities = db.query(ActivityRecord).filter(
        ActivityRecord.user_id == user_id,
        ActivityRecord.record_date >= start,
        ActivityRecord.record_date <= end,
    ).all()
    activity_perf = _mean([
        100 * (
            0.6 * min(1.0, a.steps / max(1, a.goal))
            + 0.4 * min(1.0, a.active_minutes / max(1, a.active_goal))
        )
        for a in activities
    ])
    activity_days = len({a.record_date for a in activities})

    # Sleep: duration relative to the healthy range, plus self-reported quality.
    sleeps = db.query(SleepRecord).filter(
        SleepRecord.user_id == user_id,
        SleepRecord.record_date >= start,
        SleepRecord.record_date <= end,
    ).all()
    sleep_perf = _mean([
        0.85 * _sleep_duration_score(s.hours or 0)
        + 0.15 * QUALITY_SCORES.get((s.quality or "").strip().lower(), 80)
        for s in sleeps
    ])
    sleep_days = len({s.record_date for s in sleeps})

    # Nutrition: macro balance of meals (protein 15-35%, carbs 45-60%, fat 20-35%).
    foods = db.query(FoodRecord).filter(
        FoodRecord.user_id == user_id,
        FoodRecord.created_at >= start_dt,
        FoodRecord.created_at <= end_dt,
    ).all()
    meal_scores = []
    for f in foods:
        protein_cal = (f.protein or 0) * 4
        carbs_cal = (f.carbs or 0) * 4
        fat_cal = (f.fat or 0) * 9
        total = protein_cal + carbs_cal + fat_cal
        if total <= 0:
            continue
        meal_scores.append(_mean([
            _range_score(protein_cal / total * 100, 15, 35),
            _range_score(carbs_cal / total * 100, 45, 60),
            _range_score(fat_cal / total * 100, 20, 35),
        ]))
    nutrition_perf = _mean(meal_scores)
    nutrition_days = len({f.created_at.date() for f in foods if f.created_at})

    # Journal: subjective check-ins (feeling + severity).
    reports = db.query(SelfReport).filter(
        SelfReport.user_id == user_id,
        SelfReport.created_at >= start_dt,
        SelfReport.created_at <= end_dt,
    ).all()
    journal_perf = _mean([
        0.7 * _feeling_score(r.feeling)
        + 0.3 * SEVERITY_SCORES.get((r.severity or "").strip().lower(), 80)
        for r in reports
    ])
    journal_days = len({r.created_at.date() for r in reports if r.created_at})

    return {
        "activity": _blend(activity_perf, activity_days),
        "sleep": _blend(sleep_perf, sleep_days),
        "nutrition": _blend(nutrition_perf, nutrition_days),
        "journal": _blend(journal_perf, journal_days),
    }


def _overall(subscores: Dict[str, Optional[int]]) -> Optional[int]:
    available = {k: v for k, v in subscores.items() if v is not None}
    if not available:
        return None
    total_weight = sum(WEIGHTS[k] for k in available)
    return _round(sum(v * WEIGHTS[k] for k, v in available.items()) / total_weight)


def _status(score: int) -> str:
    if score >= 85:
        return "Excellent"
    if score >= 70:
        return "Good"
    if score >= 55:
        return "Fair"
    return "Needs Attention"


def _trend(current: int, previous: Optional[int]) -> str:
    if previous is None:
        return "Not enough history yet"
    delta = current - previous
    if delta == 0:
        return "Steady vs last week"
    if delta > 0:
        return f"+{delta} pts vs last week"
    return f"{delta} pts vs last week"


def compute_wellness_score(db: Session, user_id: int, today: Optional[date] = None) -> Optional[Dict]:
    """Return the computed wellness score payload, or ``None`` if nothing is logged."""
    today = today or date.today()

    current = _subscores(db, user_id, *_window_bounds(today, 0))
    score = _overall(current)
    if score is None:
        return None

    previous = _overall(_subscores(db, user_id, *_window_bounds(today, WINDOW_DAYS)))

    return {
        "score": score,
        "max": 100,
        "status": _status(score),
        "trend": _trend(score, previous),
        "subScores": {
            "activity": current["activity"] or 0,
            "sleep": current["sleep"] or 0,
            "nutrition": current["nutrition"] or 0,
            "journal": current["journal"] or 0,
        },
        # Raw component scores (None = no data for that area) for transparency.
        "components": current,
        "windowDays": WINDOW_DAYS,
    }


def compute_and_store_wellness_score(
    db: Session, user_id: int, today: Optional[date] = None
) -> Optional[Dict]:
    """Compute the score and keep one WellnessRecord per day so reports have history."""
    result = compute_wellness_score(db, user_id, today)
    if result is None:
        return None

    day = today or date.today()
    start_dt = datetime.combine(day, time.min)
    end_dt = datetime.combine(day, time.max)

    record = db.query(WellnessRecord).filter(
        WellnessRecord.user_id == user_id,
        WellnessRecord.created_at >= start_dt,
        WellnessRecord.created_at <= end_dt,
    ).order_by(WellnessRecord.created_at.desc()).first()

    if record is None:
        record = WellnessRecord(user_id=user_id, created_at=datetime.utcnow())
        db.add(record)

    record.score = result["score"]
    record.max_score = result["max"]
    record.status = result["status"]
    record.trend = result["trend"]
    record.activity_subscore = result["subScores"]["activity"]
    record.sleep_subscore = result["subScores"]["sleep"]
    record.nutrition_subscore = result["subScores"]["nutrition"]
    record.journal_subscore = result["subScores"]["journal"]

    db.commit()
    return result
