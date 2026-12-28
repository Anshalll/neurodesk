import unittest
from unittest.mock import Mock, patch

from flask import Flask

from controllers.auth_controller import auth_bp
from db.db import db
from models.users import AuthCredential, User


class GoogleAuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = Flask(__name__)
        cls.app.config.update(
            SQLALCHEMY_DATABASE_URI="sqlite://",
            SQLALCHEMY_TRACK_MODIFICATIONS=False,
            JWT_SECRET_KEY="test-jwt-secret",
            JWT_ACCESS_TOKEN_SECONDS=3600,
            JWT_COOKIE_NAME="access_token",
            JWT_COOKIE_SECURE=False,
            JWT_COOKIE_SAMESITE="Lax",
            GOOGLE_CLIENT_ID="test-google-client-id",
        )
        db.init_app(cls.app)
        cls.app.register_blueprint(auth_bp)

    def setUp(self):
        with self.app.app_context():
            db.drop_all()
            db.create_all()

    @staticmethod
    def _google_response(**overrides):
        claims = {
            "aud": "test-google-client-id",
            "iss": "https://accounts.google.com",
            "sub": "google-user-id",
            "email": "new.user@example.com",
            "email_verified": "true",
            "name": "New User",
        }
        claims.update(overrides)
        response = Mock(status_code=200)
        response.json.return_value = claims
        return response

    def test_creates_account_from_verified_google_identity(self):
        with self.app.app_context(), patch(
            "controllers.auth_controller.requests.get",
            return_value=self._google_response(),
        ) as verify_token:
            response = self.app.test_client().post(
                "/api/auth/google",
                json={"credential": "google-id-token"},
            )

            user = User.query.filter_by(email="new.user@example.com").one()
            credential = AuthCredential.query.filter_by(user_id=user.id).one()

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["user"]["id"], user.id)
            self.assertTrue(response.json["access_token"])
            self.assertTrue(credential.email_verified)
            self.assertTrue(credential.token_version)
            verify_token.assert_called_once_with(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": "google-id-token"},
                timeout=5,
            )

    def test_signs_in_existing_account_without_creating_a_duplicate(self):
        with self.app.app_context():
            existing_user = User(name="Existing Name", email="new.user@example.com")
            db.session.add(existing_user)
            db.session.flush()
            db.session.add(
                AuthCredential(
                    user_id=existing_user.id,
                    password_hash="existing-password-hash",
                    email_verified=True,
                    token_version="existing-session-version",
                )
            )
            db.session.commit()
            existing_user_id = existing_user.id

        with patch(
            "controllers.auth_controller.requests.get",
            return_value=self._google_response(),
        ):
            response = self.app.test_client().post(
                "/api/auth/google",
                json={"credential": "google-id-token"},
            )

        with self.app.app_context():
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["user"]["id"], existing_user_id)
            self.assertEqual(User.query.count(), 1)
            self.assertEqual(AuthCredential.query.count(), 1)
            self.assertEqual(
                User.query.one().name,
                "Existing Name",
            )

    def test_rejects_unverified_google_email_without_creating_user(self):
        with self.app.app_context(), patch(
            "controllers.auth_controller.requests.get",
            return_value=self._google_response(email_verified="false"),
        ):
            response = self.app.test_client().post(
                "/api/auth/google",
                json={"credential": "google-id-token"},
            )

            self.assertEqual(response.status_code, 401)
            self.assertEqual(User.query.count(), 0)
            self.assertEqual(AuthCredential.query.count(), 0)

    def test_rejects_token_issued_for_another_client(self):
        with self.app.app_context(), patch(
            "controllers.auth_controller.requests.get",
            return_value=self._google_response(aud="another-client-id"),
        ):
            response = self.app.test_client().post(
                "/api/auth/google",
                json={"credential": "google-id-token"},
            )

            self.assertEqual(response.status_code, 401)
            self.assertEqual(User.query.count(), 0)


if __name__ == "__main__":
    unittest.main()
