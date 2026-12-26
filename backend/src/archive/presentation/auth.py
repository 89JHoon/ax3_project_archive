from datetime import datetime, timedelta, timezone
from secrets import compare_digest

import jwt
from fastapi import Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)
audience = "ax3-admin"


def issue_token(
    request: Request,
    response: Response,
    auth: HTTPAuthorizationCredentials = Depends(bearer),
):
    settings = request.app.state.settings
    if (
        not settings.admin_key
        or not auth
        or not compare_digest(auth.credentials.encode(), settings.admin_key.encode())
    ):
        raise HTTPException(403, "관리 키를 확인해 주세요.")
    now = datetime.now(timezone.utc)
    payload = {
        "sub": "admin",
        "aud": audience,
        "iat": now,
        "exp": now + timedelta(minutes=30),
    }
    response.headers["Cache-Control"] = "no-store"
    return {
        "access_token": jwt.encode(payload, settings.jwt_secret, algorithm="HS256"),
        "token_type": "bearer",
    }


def admin(request: Request, auth: HTTPAuthorizationCredentials = Depends(bearer)):
    settings = request.app.state.settings
    if auth and settings.admin_key:
        try:
            claims = jwt.decode(
                auth.credentials,
                settings.jwt_secret,
                algorithms=["HS256"],
                audience=audience,
                options={"require": ["sub", "exp", "iat"]},
            )
            if claims["sub"] == "admin":
                return
        except jwt.InvalidTokenError:
            pass
    raise HTTPException(403, "관리자 인증이 필요해요.")
