from datetime import date, datetime, timezone

from sqlalchemy import select

from db.db import db
from models.users import User


class StudyStreak(db.Model):
    __tablename__ = "study_streaks"

    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    activity_date = db.Column(db.Date, primary_key=True)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )


def record_study_activity(user_id, activity_date=None):
    activity_date = activity_date or datetime.now(timezone.utc).date()
    db.session.execute(
        select(User.id).where(User.id == user_id).with_for_update()
    ).first()
    existing = db.session.get(StudyStreak, (user_id, activity_date))
    if not existing:
        db.session.add(
            StudyStreak(user_id=user_id, activity_date=activity_date)
        )


def calculate_streak_summary(activity_dates, today=None):
    today = today or date.today()
    unique_dates = sorted(set(activity_dates))
    date_set = set(unique_dates)

    longest_streak = 0
    current_run = 0
    previous_date = None
    for activity_date in unique_dates:
        if previous_date and (activity_date - previous_date).days == 1:
            current_run += 1
        else:
            current_run = 1
        longest_streak = max(longest_streak, current_run)
        previous_date = activity_date

    streak_end = today if today in date_set else date.fromordinal(today.toordinal() - 1)
    current_streak = 0
    while streak_end in date_set:
        current_streak += 1
        streak_end = date.fromordinal(streak_end.toordinal() - 1)

    return {
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "active_today": today in date_set,
    }
