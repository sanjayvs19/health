from sqlalchemy import Column, Integer, String, Date, UniqueConstraint
from app.database import Base


class AiUsage(Base):
    """How many paid AI calls were made on a given day (one row per user, kind and day).

    user_id 0 holds the all-users total for that day, used as a global spending cap.
    """
    __tablename__ = "ai_usage"
    __table_args__ = (UniqueConstraint("user_id", "usage_date", "kind", name="uq_ai_usage_user_day_kind"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    usage_date = Column(Date, nullable=False)
    kind = Column(String(32), nullable=False)
    count = Column(Integer, nullable=False, default=0)
