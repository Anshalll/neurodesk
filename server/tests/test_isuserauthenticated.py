import unittest
from types import SimpleNamespace
from unittest.mock import patch

from flask import Flask, g

import middleware.isuserauthenticated as auth


class GetAuthenticatedUserTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config.update(
            JWT_SECRET_KEY="test-secret",
            JWT_COOKIE_NAME="access_token",
        )

    def test_invalid_bearer_falls_back_to_valid_cookie(self):
        user = SimpleNamespace(id=1)
        credential = SimpleNamespace(
            email_verified=True,
            token_version="cookie-version",
        )

        with (
            self.app.test_request_context(
                "/",
                headers={
                    "Authorization": "Bearer stale-token",
                    "Cookie": "access_token=cookie-token",
                },
            ),
            patch.object(auth.db.session, "get", return_value=user),
            patch.object(auth, "AuthCredential") as credential_model,
            patch.object(
                auth.jwt,
                "decode",
                side_effect=[
                    auth.jwt.InvalidTokenError("stale bearer"),
                    {"sub": "1", "ver": "cookie-version"},
                ],
            ) as decode,
        ):
            credential_model.query.filter_by.return_value.first.return_value = (
                credential
            )

            self.assertIs(auth.get_authenticated_user(), user)
            self.assertIs(g.current_user, user)
            self.assertEqual(decode.call_count, 2)


if __name__ == "__main__":
    unittest.main()
