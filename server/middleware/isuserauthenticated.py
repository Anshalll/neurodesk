import secrets
from functools import wraps
import jwt
from flask import current_app, g, request, jsonify

from db.db import db
from models.users import AuthCredential, User


def _extract_bearer_token():
    auth_header = request.headers.get("Authorization", "")
    if not auth_header:
        return None
    parts = auth_header.split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip() or None
    return None


def get_authenticated_user():
    tokens = (
        _extract_bearer_token(),
        request.cookies.get(current_app.config["JWT_COOKIE_NAME"]),
    )
    tried_tokens = set()

    for token in tokens:
        if not token or token in tried_tokens:
            continue
        tried_tokens.add(token)

        try:
            payload = jwt.decode(
                token,
                current_app.config["JWT_SECRET_KEY"],
                algorithms=["HS256"],
                options={"require": ["exp", "iat", "sub", "ver"]},
            )
            user_id = int(payload["sub"])
            token_version = payload["ver"]
            if not isinstance(token_version, str):
                continue
        except (jwt.InvalidTokenError, TypeError, ValueError):
            continue

        user = db.session.get(User, user_id)
        if not user:
            continue
        credential = AuthCredential.query.filter_by(user_id=user.id).first()
        if (
            not credential
            or not credential.email_verified
            or not secrets.compare_digest(
                credential.token_version or "", token_version
            )
        ):
            continue

        g.current_user = user
        return user

    return None


def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not get_authenticated_user():
            return jsonify({"error": "Authentication required."}), 401
        return f(*args, **kwargs)

    return decorated_function