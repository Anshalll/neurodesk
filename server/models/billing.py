from datetime import datetime, timezone

from db.db import db

FREE_QUESTION_LIMIT = 30


class AIUsage(db.Model):
    __tablename__ = "ai_usage"

    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    free_questions_remaining = db.Column(
        db.Integer,
        nullable=False,
        default=FREE_QUESTION_LIMIT,
    )
    paid_questions_remaining = db.Column(db.Integer, nullable=False, default=0)
    reserved_questions = db.Column(db.Integer, nullable=False, default=0)
    reservation_expires_at = db.Column(db.DateTime)
    total_questions_used = db.Column(db.Integer, nullable=False, default=0)
    updated_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class Payment(db.Model):
    __tablename__ = "payments"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    plan_id = db.Column(db.String(30), nullable=False)
    questions = db.Column(db.Integer, nullable=False)
    amount_paise = db.Column(db.Integer, nullable=False)
    currency = db.Column(db.String(3), nullable=False, default="INR")
    status = db.Column(db.String(20), nullable=False, default="created", index=True)
    razorpay_order_id = db.Column(db.String(100), nullable=False, unique=True)
    razorpay_payment_id = db.Column(db.String(100), unique=True)
    created_at = db.Column(
        db.DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    paid_at = db.Column(db.DateTime)

    def to_dict(self):
        return {
            "id": self.id,
            "plan_id": self.plan_id,
            "questions": self.questions,
            "amount_paise": self.amount_paise,
            "currency": self.currency,
            "status": self.status,
            "razorpay_order_id": self.razorpay_order_id,
            "razorpay_payment_id": self.razorpay_payment_id,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
        }
