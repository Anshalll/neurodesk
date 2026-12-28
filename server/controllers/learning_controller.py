from datetime import datetime, timezone

from flask import Blueprint, g, jsonify

from middleware.isuserauthenticated import login_required
from models.streaks import StudyStreak, calculate_streak_summary

learning_bp = Blueprint("learning", __name__, url_prefix="/api/learning")


@learning_bp.get("/streak")
@login_required
def get_streak():
    activity_dates = [
        row.activity_date
        for row in StudyStreak.query.filter_by(user_id=g.current_user.id).all()
    ]
    today = datetime.now(timezone.utc).date()
    return jsonify({"streak": calculate_streak_summary(activity_dates, today)})
