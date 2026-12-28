import hashlib
import hmac
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import jwt
from flask import Flask

from controllers import ai_controller, payment_controller
from controllers import learning_controller, skill_controller
from db.db import db
from models.billing import AIUsage, Payment
from models.skills import Skill
from models.streaks import StudyStreak, calculate_streak_summary
from models.users import AuthCredential, User
from services.ai_credits import release_ai_question, reserve_ai_question


class AIBillingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = Flask(__name__)
        cls.app.config.update(
            SQLALCHEMY_DATABASE_URI="sqlite://",
            SQLALCHEMY_TRACK_MODIFICATIONS=False,
            JWT_SECRET_KEY="test-jwt-secret",
            JWT_COOKIE_NAME="access_token",
        )
        db.init_app(cls.app)
        cls.app.register_blueprint(ai_controller.ai_bp)
        cls.app.register_blueprint(learning_controller.learning_bp)
        cls.app.register_blueprint(payment_controller.payment_bp)
        cls.app.register_blueprint(skill_controller.skill_bp)

    def setUp(self):
        with self.app.app_context():
            db.drop_all()
            db.create_all()
            self.user = User(name="Test User", email="test@example.com")
            db.session.add(self.user)
            db.session.flush()
            self.user_id = self.user.id
            db.session.add(
                AuthCredential(
                    user_id=self.user.id,
                    password_hash="not-used",
                    email_verified=True,
                    token_version="test-version",
                )
            )
            db.session.commit()
            self.token = jwt.encode(
                {
                    "sub": str(self.user.id),
                    "ver": "test-version",
                    "iat": datetime.now(timezone.utc),
                    "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
                },
                self.app.config["JWT_SECRET_KEY"],
                algorithm="HS256",
            )

    def _ask(self):
        return self.app.test_client().post(
            "/api/ai/note-assistant",
            headers={"Authorization": f"Bearer {self.token}"},
            json={
                "action": "ask",
                "text": "A study note.",
                "question": "Explain this.",
            },
        )

    def test_successful_ai_response_consumes_one_question(self):
        with self.app.app_context(), patch.object(
            ai_controller, "generate_note_assistance", return_value="An answer."
        ):
            response = self._ask()
            usage = db.session.get(AIUsage, self.user_id)

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["usage"]["remaining_questions"], 29)
            self.assertEqual(usage.total_questions_used, 1)
            self.assertEqual(usage.reserved_questions, 0)

    def test_failed_ai_response_does_not_consume_a_question(self):
        with self.app.app_context(), patch.object(
            ai_controller,
            "generate_note_assistance",
            side_effect=ai_controller.AIResponseError("empty response"),
        ):
            response = self._ask()
            usage = db.session.get(AIUsage, self.user_id)

            self.assertEqual(response.status_code, 502)
            self.assertEqual(usage.free_questions_remaining, 30)
            self.assertEqual(usage.reserved_questions, 0)
            self.assertEqual(usage.total_questions_used, 0)

    def test_free_balance_stops_at_thirty_successful_responses(self):
        with self.app.app_context(), patch.object(
            ai_controller, "generate_note_assistance", return_value="An answer."
        ) as generate:
            client = self.app.test_client()
            headers = {"Authorization": f"Bearer {self.token}"}
            request_body = {
                "action": "ask",
                "text": "A study note.",
                "question": "Explain this.",
            }

            for _ in range(30):
                response = client.post(
                    "/api/ai/note-assistant",
                    headers=headers,
                    json=request_body,
                )
                self.assertEqual(response.status_code, 200)

            exhausted_response = client.post(
                "/api/ai/note-assistant",
                headers=headers,
                json=request_body,
            )
            usage = db.session.get(AIUsage, self.user_id)

            self.assertEqual(exhausted_response.status_code, 402)
            self.assertEqual(exhausted_response.json["code"], "AI_CREDITS_EXHAUSTED")
            self.assertEqual(generate.call_count, 30)
            self.assertEqual(usage.free_questions_remaining, 0)
            self.assertEqual(usage.total_questions_used, 30)

    def test_in_progress_question_is_reserved_without_counting_as_used(self):
        with self.app.app_context():
            reservations = [
                reserve_ai_question(self.user_id) for _ in range(30)
            ]
            usage = db.session.get(AIUsage, self.user_id)
            extra_reservation = reserve_ai_question(self.user_id)

            self.assertTrue(all(reservations))
            self.assertIsNone(extra_reservation)
            self.assertEqual(usage.free_questions_remaining, 30)
            self.assertEqual(usage.total_questions_used, 0)
            self.assertEqual(usage.reserved_questions, 30)

            for _ in reservations:
                release_ai_question(self.user_id)
            self.assertEqual(usage.reserved_questions, 0)

    def test_expired_reservation_does_not_consume_quota(self):
        with self.app.app_context():
            reserve_ai_question(self.user_id)
            usage = db.session.get(AIUsage, self.user_id)
            usage.reservation_expires_at = datetime.now(timezone.utc) - timedelta(
                minutes=1
            )
            db.session.commit()

            next_reservation = reserve_ai_question(self.user_id)

            self.assertEqual(next_reservation["remaining_questions"], 30)
            self.assertEqual(usage.reserved_questions, 1)
            self.assertEqual(usage.total_questions_used, 0)
            release_ai_question(self.user_id)

    def test_completing_a_note_records_a_daily_streak_once(self):
        with self.app.app_context():
            skill = Skill(
                id="skill_streak_test",
                user_id=self.user_id,
                name="Streak test",
                progress_mode="auto",
                subtopics=[
                    {
                        "id": "note_streak_test",
                        "title": "First note",
                        "completed": False,
                        "status": "in_progress",
                        "content": "",
                    }
                ],
            )
            db.session.add(skill)
            db.session.commit()
            client = self.app.test_client()
            headers = {"Authorization": f"Bearer {self.token}"}
            body = {
                "subtopics": [
                    {
                        "id": "note_streak_test",
                        "title": "First note",
                        "completed": True,
                        "status": "mastered",
                        "content": "",
                    }
                ]
            }

            with patch.object(skill_controller, "_sync_skill_pages_and_notes"):
                first_response = client.put(
                    "/api/skills/skill_streak_test",
                    headers=headers,
                    json=body,
                )
                second_response = client.put(
                    "/api/skills/skill_streak_test",
                    headers=headers,
                    json=body,
                )

            activity_dates = [
                row.activity_date
                for row in StudyStreak.query.filter_by(user_id=self.user_id)
            ]
            streak_response = client.get(
                "/api/learning/streak",
                headers=headers,
            )
            self.assertEqual(first_response.status_code, 200)
            self.assertEqual(second_response.status_code, 200)
            self.assertEqual(len(activity_dates), 1)
            self.assertEqual(streak_response.status_code, 200)
            self.assertEqual(streak_response.json["streak"]["current_streak"], 1)
            self.assertEqual(
                calculate_streak_summary(
                    activity_dates,
                    today=activity_dates[0],
                )["current_streak"],
                1,
            )

    def test_captured_payment_adds_questions_only_once(self):
        key_secret = "test-razorpay-secret"
        order_id = "order_test"
        payment_id = "pay_test"
        plan = payment_controller.PLAN_CATALOG["questions_1000"]

        with self.app.app_context():
            payment = Payment(
                user_id=self.user_id,
                plan_id=plan["id"],
                questions=plan["questions"],
                amount_paise=plan["amount_paise"],
                currency=plan["currency"],
                status="created",
                razorpay_order_id=order_id,
            )
            db.session.add(payment)
            db.session.commit()
            signature = hmac.new(
                key_secret.encode(),
                f"{order_id}|{payment_id}".encode(),
                hashlib.sha256,
            ).hexdigest()

            with (
                patch.object(
                    payment_controller,
                    "_razorpay_credentials",
                    return_value=("test-key", key_secret),
                ),
                patch.object(
                    payment_controller,
                    "_razorpay_request",
                    return_value={
                        "order_id": order_id,
                        "status": "captured",
                        "amount": plan["amount_paise"],
                        "currency": plan["currency"],
                    },
                ),
            ):
                client = self.app.test_client()
                response_data = {
                    "razorpay_order_id": order_id,
                    "razorpay_payment_id": payment_id,
                    "razorpay_signature": signature,
                }
                headers = {"Authorization": f"Bearer {self.token}"}
                first_response = client.post(
                    "/api/payments/verify",
                    headers=headers,
                    json=response_data,
                )
                second_response = client.post(
                    "/api/payments/verify",
                    headers=headers,
                    json=response_data,
                )

            usage = db.session.get(AIUsage, self.user_id)
            self.assertEqual(first_response.status_code, 200)
            self.assertEqual(second_response.status_code, 200)
            self.assertEqual(usage.paid_questions_remaining, 1000)
            self.assertEqual(Payment.query.first().status, "paid")


if __name__ == "__main__":
    unittest.main()
