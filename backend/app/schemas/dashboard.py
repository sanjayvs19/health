from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from app.schemas.auth import UserResponse
from app.schemas.wellness import WellnessResponse
from app.schemas.food import FoodLogResponse
from app.schemas.activity import ActivityResponse, WeeklyActivityItem
from app.schemas.sleep import SleepResponse, WeeklySleepItem
from app.schemas.self_report import SelfReportResponse
from app.schemas.ai import AIPattern, AIGuidance

class DashboardResponse(BaseModel):
    user: UserResponse
    # Sections are null when the user has no recorded data yet — the frontend
    # shows its own clean empty state instead of sample/seed values.
    wellnessScore: Optional[Dict[str, Any]] = None
    activity: Optional[Dict[str, Any]] = None
    sleep: Optional[Dict[str, Any]] = None
    foodLogs: List[Dict[str, Any]] = []
    journalEntries: List[Dict[str, Any]] = []
    patterns: List[AIPattern] = []
    guidance: List[AIGuidance] = []
    notifications: List[Dict[str, Any]] = []
    disclaimer: str = "HealthSnap is an AI-powered wellness awareness companion. It is not intended to provide medical advice, diagnosis, or treatment."
