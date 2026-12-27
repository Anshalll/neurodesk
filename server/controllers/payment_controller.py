import hashlib
import hmac
import logging
import os
import uuid
from datetime import datetime, timezone

import requests
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from db.db import db
from middleware.isuserauthenticated import login_required
from models.billing import Payment
from services.ai_credits import (
    add_paid_questions,
    get_or_create_ai_usage,
    serialize_ai_usage,
)

payment_bp = Blueprint("payments", __name__, url_prefix="/api/payments")
logger = logging.getLogger(__name__)

PLAN_CATALOG = {
    "questions_1000": {
        "id": "questions_1000",
        "name": "1,000 questions",
        "questions": 1000,
        "amount_paise": 10000,
        "currency": "INR",
    },
    "questions_2000": {
        "id": "questions_2000",
        "name": "2,000 questions",
        "questions": 2000,
        "amount_paise": 30000,
        "currency": "INR",
    },
    "questions_5000": {
        "id": "questions_5000",
        "name": "5,000 questions",
        "questions": 5000,
        "amount_paise": 50000,
        "currency": "INR",
    },
}

RAZORPAY_API_URL = "https://api.razorpay.com/v1"


def _razorpay_credentials():
    key_id = os.getenv("RAZORPAY_KEY_ID")
    key_secret = os.getenv("RAZORPAY_KEY_SECRET")
    if not key_id or not key_secret:
        return None, None
    return key_id, key_secret


def _razorpay_request(method, path, key_id, key_secret, **kwargs):
    try:
        response = requests.request(
            method,
            f"{RAZORPAY_API_URL}{path}",
            auth=(key_id, key_secret),
            timeout=15,
            **kwargs,
        )
    except requests.RequestException:
        logger.exception("Razorpay API request failed")
        return None

    if not response.ok:
        logger.error("Razorpay API returned HTTP %s", response.status_code)
        return None

    try:
        return response.json()
    except ValueError:
        logger.error("Razorpay API returned an invalid response")
        return None


@payment_bp.get("/plans")
def get_plans():
    return jsonify(
        {
            "plans": [
                {**plan, "amount": plan["amount_paise"] // 100}
                for plan in PLAN_CATALOG.values()
            ]
        }
    )


@payment_bp.get("/usage")
@login_required
def get_usage():
    usage = get_or_create_ai_usage(g.current_user.id)
    return jsonify({"usage": serialize_ai_usage(usage)})


@payment_bp.get("/history")
@login_required
def get_payment_history():
    payments = (
        Payment.query.filter_by(user_id=g.current_user.id)
        .order_by(Payment.created_at.desc())
        .limit(50)
        .all()
    )
    return jsonify({"payments": [payment.to_dict() for payment in payments]})


@payment_bp.post("/orders")
@login_required
def create_order():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON request body is required."}), 400

    plan = PLAN_CATALOG.get(data.get("plan_id"))
    if not plan:
        return jsonify({"error": "Choose a valid question plan."}), 400

    key_id, key_secret = _razorpay_credentials()
    if not key_id or not key_secret:
        return jsonify({"error": "Payments are not configured yet."}), 503

    receipt = f"nd-{g.current_user.id}-{uuid.uuid4().hex[:20]}"
    order_data = _razorpay_request(
        "POST",
        "/orders",
        key_id,
        key_secret,
        json={
            "amount": plan["amount_paise"],
            "currency": plan["currency"],
            "receipt": receipt,
            "notes": {
                "user_id": str(g.current_user.id),
                "plan_id": plan["id"],
            },
        },
    )
    if not order_data:
        return jsonify({"error": "Could not create a payment order. Try again."}), 502

    order_id = order_data.get("id")
    if (
        not isinstance(order_id, str)
        or order_data.get("amount") != plan["amount_paise"]
        or order_data.get("currency") != plan["currency"]
    ):
        current_app.logger.error("Razorpay returned an invalid order")
        return jsonify({"error": "The payment provider returned an invalid order."}), 502

    payment = Payment(
        user_id=g.current_user.id,
        plan_id=plan["id"],
        questions=plan["questions"],
        amount_paise=plan["amount_paise"],
        currency=plan["currency"],
        status="created",
        razorpay_order_id=order_id,
    )
    db.session.add(payment)
    db.session.commit()

    return (
        jsonify(
            {
                "order_id": order_id,
                "key_id": key_id,
                "amount": plan["amount_paise"],
                "currency": plan["currency"],
                "plan_name": plan["name"],
            }
        ),
        201,
    )


@payment_bp.post("/verify")
@login_required
def verify_payment():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON request body is required."}), 400

    order_id = data.get("razorpay_order_id")
    payment_id = data.get("razorpay_payment_id")
    signature = data.get("razorpay_signature")
    if not all(isinstance(value, str) and value for value in (order_id, payment_id, signature)):
        return jsonify({"error": "Payment verification details are incomplete."}), 400

    payment = Payment.query.filter_by(
        razorpay_order_id=order_id,
        user_id=g.current_user.id,
    ).first()
    if not payment:
        return jsonify({"error": "Payment order was not found."}), 404

    if payment.status == "paid":
        usage = get_or_create_ai_usage(g.current_user.id)
        return jsonify(
            {
                "message": "Payment was already verified.",
                "usage": serialize_ai_usage(usage),
                "payment": payment.to_dict(),
            }
        )

    key_id, key_secret = _razorpay_credentials()
    if not key_id or not key_secret:
        return jsonify({"error": "Payments are not configured yet."}), 503

    expected_signature = hmac.new(
        key_secret.encode("utf-8"),
        f"{order_id}|{payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected_signature, signature):
        return jsonify({"error": "Payment signature is invalid."}), 400

    provider_payment = _razorpay_request(
        "GET",
        f"/payments/{payment_id}",
        key_id,
        key_secret,
    )
    if not provider_payment:
        return jsonify({"error": "Could not verify the payment with Razorpay."}), 502
    if provider_payment.get("status") == "authorized":
        captured_payment = _razorpay_request(
            "POST",
            f"/payments/{payment_id}/capture",
            key_id,
            key_secret,
            json={
                "amount": payment.amount_paise,
                "currency": payment.currency,
            },
        )
        if not captured_payment:
            return jsonify({"error": "Razorpay could not capture this payment."}), 502
        provider_payment = _razorpay_request(
            "GET",
            f"/payments/{payment_id}",
            key_id,
            key_secret,
        )
        if not provider_payment:
            return jsonify({"error": "Could not verify the captured payment."}), 502
    if (
        provider_payment.get("order_id") != order_id
        or provider_payment.get("status") != "captured"
        or provider_payment.get("amount") != payment.amount_paise
        or provider_payment.get("currency") != payment.currency
    ):
        return jsonify({"error": "Payment is not captured for this order yet."}), 409

    get_or_create_ai_usage(g.current_user.id)
    try:
        payment = db.session.execute(
            select(Payment)
            .where(
                Payment.razorpay_order_id == order_id,
                Payment.user_id == g.current_user.id,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one()
        if payment.status == "paid":
            usage = get_or_create_ai_usage(g.current_user.id)
            return jsonify(
                {
                    "message": "Payment was already verified.",
                    "usage": serialize_ai_usage(usage),
                    "payment": payment.to_dict(),
                }
            )

        get_or_create_ai_usage(g.current_user.id)
        usage_data = add_paid_questions(g.current_user.id, payment.questions)
        payment.status = "paid"
        payment.razorpay_payment_id = payment_id
        payment.paid_at = datetime.now(timezone.utc)
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        current_app.logger.exception("Could not record a verified Razorpay payment")
        return jsonify({"error": "Payment was verified but could not be recorded."}), 500

    return jsonify(
        {
            "message": "Payment verified. Questions have been added to your balance.",
            "usage": usage_data,
            "payment": payment.to_dict(),
        }
    )
