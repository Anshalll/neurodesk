from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from db.db import db
from models.billing import AIUsage

RESERVATION_LEASE_SECONDS = 20 * 60


def serialize_ai_usage(usage):
    return {
        "free_questions_remaining": usage.free_questions_remaining,
        "paid_questions_remaining": usage.paid_questions_remaining,
        "remaining_questions": (
            usage.free_questions_remaining + usage.paid_questions_remaining
        ),
        "total_questions_used": usage.total_questions_used,
    }


def get_or_create_ai_usage(user_id):
    usage = db.session.get(AIUsage, user_id)
    if usage:
        return usage

    usage = AIUsage(user_id=user_id)
    db.session.add(usage)
    try:
        db.session.commit()
        return usage
    except IntegrityError:
        db.session.rollback()
        usage = db.session.get(AIUsage, user_id)
        if not usage:
            raise
        return usage


def _lock_ai_usage(user_id):
    get_or_create_ai_usage(user_id)
    return db.session.execute(
        select(AIUsage)
        .where(AIUsage.user_id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one()


def reserve_ai_question(user_id):
    usage = _lock_ai_usage(user_id)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    expired_reservation = bool(
        usage.reserved_questions
        and (
            usage.reservation_expires_at is None
            or usage.reservation_expires_at <= now
        )
    )
    if expired_reservation:
        usage.reserved_questions = 0
        usage.reservation_expires_at = None

    if (
        usage.free_questions_remaining + usage.paid_questions_remaining
        <= usage.reserved_questions
    ):
        if expired_reservation:
            db.session.commit()
        else:
            db.session.rollback()
        return None
    usage.reserved_questions += 1
    usage.reservation_expires_at = now + timedelta(
        seconds=RESERVATION_LEASE_SECONDS
    )
    usage.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return serialize_ai_usage(usage)


def complete_reserved_ai_question(user_id):
    usage = _lock_ai_usage(user_id)
    if usage.reserved_questions <= 0:
        db.session.rollback()
        return None
    usage.reserved_questions -= 1
    if usage.reserved_questions == 0:
        usage.reservation_expires_at = None
    if usage.free_questions_remaining > 0:
        usage.free_questions_remaining -= 1
    elif usage.paid_questions_remaining > 0:
        usage.paid_questions_remaining -= 1
    else:
        db.session.rollback()
        return None
    usage.total_questions_used += 1
    usage.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return serialize_ai_usage(usage)


def release_ai_question(user_id):
    usage = _lock_ai_usage(user_id)
    if usage.reserved_questions <= 0:
        db.session.rollback()
        return
    usage.reserved_questions -= 1
    if usage.reserved_questions == 0:
        usage.reservation_expires_at = None
    usage.updated_at = datetime.now(timezone.utc)
    db.session.commit()


def add_paid_questions(user_id, questions):
    usage = get_or_create_ai_usage(user_id)
    usage = db.session.execute(
        select(AIUsage)
        .where(AIUsage.user_id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one()
    usage.paid_questions_remaining += questions
    usage.updated_at = datetime.now(timezone.utc)
    db.session.flush()
    return serialize_ai_usage(usage)
