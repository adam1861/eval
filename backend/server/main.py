from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import logging
import os
import re
import secrets
import socket
import smtplib
import ssl
import time
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

try:
    from dotenv import load_dotenv  # type: ignore
except Exception:  # pragma: no cover
    load_dotenv = None

from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Query, Request, Response, File, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from server.pipeline_runner import submit_generation_job
from server.recommender import LegacyEngines
from server.EFAIX_bot import ExtractedDoc, extract_text_to_doc, generate_bot_response
from server.supabase_storage import SupabaseStorageClient, SupabaseStorageError, parse_sb_uri
from server.storage import default_paths, get_store, iso_utc_now, new_id
from server.support_service import SupportTicketService
from server.chatbot_service import SupportChatbot


if load_dotenv is not None:
    repo_root = Path(__file__).resolve().parents[2]
    load_dotenv(repo_root / ".env", override=False)

APP = FastAPI(title="EFAIX Backend", version="0.1.0")
APP_STARTED_AT = datetime.now(timezone.utc)


def _split_csv(raw: str) -> List[str]:
    parts = [p.strip().rstrip("/") for p in (raw or "").split(",")]
    return [p for p in parts if p]


def _parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None


def _format_uptime(seconds: float) -> str:
    if seconds <= 0:
        return "—"
    total = int(seconds)
    days, rem = divmod(total, 86400)
    hours, rem = divmod(rem, 3600)
    minutes, _ = divmod(rem, 60)
    if days:
        return f"{days}d {hours}h"
    if hours:
        return f"{hours}h {minutes}m"
    return f"{minutes}m"


def _cors_origins() -> List[str]:
    # Allow operators to extend origins via env var without accidentally
    # overriding the defaults needed for Render + custom domains.
    raw = str(os.environ.get("EFAIX_CORS_ORIGINS") or "").strip()
    defaults = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://efaix.com",
        "https://www.efaix.com",
        "https://EFAIX.academy",
        "https://www.EFAIX.academy",
        "https://EFAIX-frontend.onrender.com",
    ]
    if not raw:
        return defaults
    merged = [*defaults, *_split_csv(raw)]
    # Preserve order while de-duping.
    seen: set[str] = set()
    out: List[str] = []
    for origin in merged:
        if origin in seen:
            continue
        seen.add(origin)
        out.append(origin)
    return out


def _cors_headers_for_request(request: Request) -> Dict[str, str]:
    origin = str(request.headers.get("origin") or "").strip().rstrip("/")
    if not origin:
        return {}
    allowed = _cors_origins()
    if "*" in allowed or origin in allowed:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Vary": "Origin",
        }
    return {}


def _sales_email_settings() -> Dict[str, Any]:
    host = str(os.environ.get("SALES_SMTP_HOST") or "").strip()
    user = str(os.environ.get("SALES_SMTP_USER") or "").strip()
    password = str(os.environ.get("SALES_SMTP_PASSWORD") or "").strip()
    if not host or not user or not password:
        raise HTTPException(status_code=503, detail="Sales email is not configured")
    raw_port = str(os.environ.get("SALES_SMTP_PORT") or "").strip()
    port = int(raw_port) if raw_port.isdigit() else 587
    from_email = str(os.environ.get("SALES_SMTP_FROM") or user).strip()
    to_email = "EFAIX.model@gmail.com"
    starttls = str(os.environ.get("SALES_SMTP_STARTTLS") or "true").strip().lower() in {"1", "true", "yes", "on"}
    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "from_email": from_email,
        "to_email": to_email,
        "starttls": starttls,
    }


def _safe_header(value: str) -> str:
    return re.sub(r"[\r\n]+", " ", str(value or "")).strip()


def _send_sales_email(payload: Dict[str, Any]) -> None:
    settings = _sales_email_settings()
    company = _safe_header(payload.get("company") or "")
    name = _safe_header(payload.get("full_name") or "")
    subject = _safe_header(f"EFAIX Enterprise Sales Request - {company or name or 'New Lead'}")

    lines = [
        "New EFAIX enterprise sales request",
        "",
        f"Name: {payload.get('full_name') or ''}",
        f"Email: {payload.get('email') or ''}",
        f"Company: {payload.get('company') or ''}",
        f"Role/Title: {payload.get('role') or ''}",
        f"Team size: {payload.get('team_size') or ''}",
        f"Country: {payload.get('country') or ''}",
        f"Phone: {payload.get('phone') or ''}",
        f"Timeline: {payload.get('timeline') or ''}",
        "",
        "Message:",
        str(payload.get("message") or ""),
    ]

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings["from_email"]
    msg["To"] = settings["to_email"]
    msg.set_content("\n".join(lines))

    host = settings["host"]
    port = settings["port"]
    user = settings["user"]
    password = settings["password"]

    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=ssl.create_default_context()) as server:
            server.login(user, password)
            server.send_message(msg)
        return

    with smtplib.SMTP(host, port) as server:
        server.ehlo()
        if settings["starttls"]:
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
        server.login(user, password)
        server.send_message(msg)


APP.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@APP.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    """Custom exception handler to ensure proper error responses with CORS headers."""
    headers = dict(exc.headers or {})
    headers.update(_cors_headers_for_request(request))
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )


@APP.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    # Ensure we always return a response (so CORS middleware can attach headers),
    # and avoid leaking internal details to clients.
    logging.getLogger("EFAIX").error("Unhandled server error on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers=_cors_headers_for_request(request),
    )


STORE = get_store(default_paths())
BACKEND_DIR = Path(__file__).resolve().parents[1]
ENGINES = LegacyEngines(BACKEND_DIR)
STORAGE = SupabaseStorageClient.from_env()

# Initialize support service if using Supabase backend
SUPPORT_SERVICE = None
if hasattr(STORE, "_rest"):
    try:
        SUPPORT_SERVICE = SupportTicketService(STORE._rest, STORAGE)  # type: ignore
    except Exception:
        pass  # Fallback to in-memory if Supabase not available

# Initialize chatbot service
CHATBOT = SupportChatbot()

SESSION_COOKIE = "EFAIX_session"

# Dashboard endpoints read recent responses for mastery/streak. Keep this bounded
# to keep first-load latency low on Supabase.
def _student_dashboard_response_limit() -> int:
    raw = str(os.environ.get("EFAIX_STUDENT_DASHBOARD_RESPONSE_LIMIT") or "").strip()
    try:
        n = int(raw) if raw else 800
    except Exception:
        n = 800
    return max(100, min(5000, n))

# Profile fields that can be updated by users via PUT /api/auth/me
UPDATABLE_PROFILE_FIELDS = ("fullName", "school", "country", "course_name")


def _env_bool(name: str, default: bool = False) -> bool:
    raw = str(os.environ.get(name) or "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "y", "on"}


def _auth_admin_lookup_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    if AUTH is None:
        return None
    if not getattr(getattr(AUTH, "_cfg", None), "service_role_key", None):
        return None
    if not email:
        return None
    try:
        resp = AUTH._request("GET", "admin/users", params={"email": email}, admin=True)  # type: ignore[attr-defined]
    except Exception:
        return None
    if resp.status_code >= 300:
        return None
    payload = resp.json() if resp.text.strip() else {}
    users: List[Dict[str, Any]] = []
    if isinstance(payload, dict):
        if isinstance(payload.get("users"), list):
            users = payload["users"]
        elif isinstance(payload.get("user"), dict):
            users = [payload["user"]]
    elif isinstance(payload, list):
        users = payload
    email_lower = str(email or "").strip().lower()
    for user in users:
        if str(user.get("email") or "").strip().lower() == email_lower:
            return user
    return None


def _superadmin_email_allowlist() -> set[str]:
    values = []
    raw = str(os.environ.get("EFAIX_SUPERADMIN_EMAILS") or "").strip()
    if raw:
        values.extend([v.strip().lower() for v in raw.split(",") if v.strip()])
    single = str(os.environ.get("EFAIX_SUPERADMIN_EMAIL") or "").strip().lower()
    if single:
        values.append(single)
    return set(values)


def _safe_store_snapshot() -> Dict[str, Any]:
    try:
        return STORE.load()
    except Exception as exc:
        msg = str(exc)
        if "Supabase table" in msg:
            logging.getLogger("EFAIX").warning("STORE.load failed due to missing tables, using empty snapshot.", exc_info=exc)
            return {"users": [], "sessions": []}
        raise


def _lookup_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    email_norm = str(email or "").strip().lower()
    if not email_norm:
        return None
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "_rest"):
        try:
            rows = STORE._rest.select_where("EFAIX_users", filters={"email": f"eq.{email_norm}"}, limit=1)  # type: ignore[attr-defined]
        except Exception as exc:
            msg = str(exc)
            if "Supabase table" in msg:
                raise HTTPException(status_code=503, detail="Apply backend/supabase/schema.sql in Supabase SQL editor.")
            raise
        if rows:
            uid = str((rows[0] or {}).get("id") or "").strip()
            if uid and hasattr(STORE, "get_user_profile"):
                try:
                    profile = STORE.get_user_profile(uid)
                    if isinstance(profile, dict):
                        return profile
                except Exception:
                    pass
            return rows[0]
        return None
    store = _safe_store_snapshot()
    return next((u for u in store.get("users", []) if str(u.get("email") or "").lower() == email_norm), None)


def _try_local_superadmin_login(email: str, password: str, response: Response) -> Optional[Dict[str, Any]]:
    user = _lookup_user_by_email(email)
    if not isinstance(user, dict):
        return None
    role = str(user.get("role") or "").strip().lower()
    if role != "superadmin":
        return None
    if not _verify_password(password, str(user.get("password_hash") or "")):
        return None

    token = secrets.token_urlsafe(32)
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "insert_session_token"):
        try:
            getattr(STORE, "insert_session_token")(token=token, user_id=str(user.get("id") or ""), created_at=iso_utc_now())
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create session", exc_info=exc)
            raise HTTPException(status_code=503, detail="Login failed (storage temporarily unavailable)")
    else:
        def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
            data.setdefault("sessions", []).append({"token": token, "user_id": user["id"], "created_at": iso_utc_now()})
            return data

        STORE.update(_apply)

    _set_session_cookie(response, token)
    STORE.audit(actor=user.get("id"), action="login", details={"auth": "fallback"})
    return {"user": _public_user(user), "access_token": token}

def _bootstrap_superadmin() -> None:
    if _env_bool("EFAIX_SUPERADMIN_BOOTSTRAP", default=True) is False:
        return
    email = str(os.environ.get("EFAIX_SUPERADMIN_EMAIL") or "").strip().lower()
    password = str(os.environ.get("EFAIX_SUPERADMIN_PASSWORD") or "")
    if not email or not password:
        logging.getLogger("EFAIX.auth").warning("Superadmin bootstrap skipped (missing email/password)")
        return
    full_name = str(os.environ.get("EFAIX_SUPERADMIN_NAME") or "EFAIX Superadmin").strip() or "EFAIX Superadmin"
    # Superadmin is plan-agnostic; keep a harmless default for storage.
    plan_level = "free"

    user_id = ""
    if AUTH is not None:
        try:
            created = AUTH.admin_create_user(
                email=email,
                password=password,
                email_confirm=True,
                user_metadata={"full_name": full_name, "role": "superadmin", "plan_level": plan_level},
            )
            if isinstance(created, dict):
                user_id = str(created.get("id") or (created.get("user") or {}).get("id") or "").strip()
        except SupabaseAuthError as exc:
            existing = _auth_admin_lookup_user_by_email(email)
            if isinstance(existing, dict):
                user_id = str(existing.get("id") or "").strip()
            else:
                logging.getLogger("EFAIX.auth").warning(
                    "Superadmin auth bootstrap failed: %s", str(exc)
                )

    store = STORE.load()
    existing_profile = next(
        (u for u in (store.get("users") or []) if str(u.get("email") or "").strip().lower() == email),
        None,
    )
    if existing_profile and not user_id:
        user_id = str(existing_profile.get("id") or "").strip()
    if not user_id:
        user_id = new_id("usr")

    profile = {
        "id": user_id,
        "fullName": full_name,
        "email": email,
        "password_hash": _hash_password(password),
        "role": "superadmin",
        "plan_level": plan_level,
        "school": "",
        "school_id": None,
        "country": "",
        "createdAt": iso_utc_now(),
        "learning_preferences": {},
    }

    try:
        if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "upsert_user_profile"):
            getattr(STORE, "upsert_user_profile")(profile)
        else:
            def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
                users = data.get("users", []) or []
                updated = False
                for idx, u in enumerate(users):
                    if str(u.get("id") or "") == user_id or str(u.get("email") or "").lower() == email:
                        users[idx] = {**u, **profile}
                        updated = True
                        break
                if not updated:
                    users.append(profile)
                data["users"] = users
                return data

            STORE.update(_apply)
    except Exception as exc:
        logging.getLogger("EFAIX.auth").warning("Superadmin bootstrap failed to persist profile", exc_info=exc)
        return
    logging.getLogger("EFAIX.auth").info("Superadmin bootstrap ensured for %s", email)


@APP.on_event("startup")
def _maybe_start_embedded_worker() -> None:
    """
    Render free plan does not support `type: worker` services.
    When EFAIX_EMBED_WORKER=1, start the job consumer in background threads inside this web process.
    """
    if not _env_bool("EFAIX_EMBED_WORKER", default=False):
        return
    use_worker = _env_bool("EFAIX_USE_WORKER", default=(getattr(STORE, "backend_kind", "") == "supabase"))
    if not use_worker:
        return
    if not hasattr(STORE, "claim_generation_job"):
        return
    try:
        from server.worker import start_embedded_worker

        start_embedded_worker(STORE, worker_id_prefix=f"api-{socket.gethostname() or 'worker'}")
    except Exception:
        # Never fail server startup due to background worker.
        return


@APP.on_event("startup")
def _bootstrap_superadmin_on_startup() -> None:
    try:
        _bootstrap_superadmin()
    except Exception:
        logging.getLogger("EFAIX.auth").warning("Superadmin bootstrap crashed", exc_info=True)


def _cookie_samesite() -> str:
    raw = str(os.environ.get("EFAIX_COOKIE_SAMESITE") or "lax").strip().lower()
    if raw not in {"lax", "strict", "none"}:
        return "lax"
    return raw


def _cookie_domain() -> Optional[str]:
    value = str(os.environ.get("EFAIX_COOKIE_DOMAIN") or "").strip()
    return value or None


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        httponly=True,
        samesite=_cookie_samesite(),
        secure=_env_bool("EFAIX_COOKIE_SECURE", default=False),
        domain=_cookie_domain(),
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, domain=_cookie_domain(), path="/")


def _session_token(
    request: Request,
    session: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE),
) -> Optional[str]:
    auth = str(request.headers.get("authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        token = auth.split(" ", 1)[1].strip()
        return token or session
    return session


try:
    from server.supabase_auth import SupabaseAuthClient, SupabaseAuthError
except Exception:  # pragma: no cover
    SupabaseAuthClient = None  # type: ignore[assignment]
    SupabaseAuthError = Exception  # type: ignore[assignment]

AUTH = SupabaseAuthClient.from_env() if SupabaseAuthClient is not None else None

AUTH_LOG = logging.getLogger("EFAIX.auth")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


@APP.get("/")
def root():
    return {
        "ok": True,
        "name": APP.title,
        "version": APP.version,
        "docs": "/docs",
        "openapi": "/openapi.json",
        "meta": "/api/system/meta",
    }


def _require_user(store: Dict[str, Any], session_token: Optional[str]) -> Dict[str, Any]:
    if AUTH is not None:
        token = str(session_token or "").strip()
        if not token:
            raise HTTPException(status_code=401, detail="Not authenticated")
        try:
            auth_user = AUTH.get_user(access_token=token)
        except SupabaseAuthError:
            raise HTTPException(status_code=401, detail="Invalid session")
        return _ensure_profile(store, auth_user)

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "get_user_by_session_token"):
        user = getattr(STORE, "get_user_by_session_token")(session_token)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid session")
        return user

    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = next((s for s in store.get("sessions", []) if s.get("token") == session_token), None)
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    user = next((u for u in store.get("users", []) if u.get("id") == session.get("user_id")), None)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid user")
    return user


def _maybe_user(store: Dict[str, Any], session_token: Optional[str]) -> Optional[Dict[str, Any]]:
    if AUTH is not None:
        token = str(session_token or "").strip()
        if not token:
            return None
        try:
            auth_user = AUTH.get_user(access_token=token)
        except SupabaseAuthError:
            return None
        return _ensure_profile(store, auth_user)

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "get_user_by_session_token"):
        try:
            return getattr(STORE, "get_user_by_session_token")(session_token)
        except Exception:
            return None

    if not session_token:
        return None
    session = next((s for s in store.get("sessions", []) if s.get("token") == session_token), None)
    if not session:
        return None
    return next((u for u in store.get("users", []) if u.get("id") == session.get("user_id")), None)


def _is_admin_or_superadmin(user: Dict[str, Any]) -> bool:
    """Check if user has admin or superadmin role."""
    role = str(user.get("role") or "").strip().lower()
    return role in {"admin", "superadmin"}


def _is_superadmin(user: Dict[str, Any]) -> bool:
    role = str(user.get("role") or "").strip().lower()
    return role == "superadmin"


def _normalize_plan_level(value: Any) -> str:
    plan = str(value or "").strip().lower()
    if plan == "school_basic":
        plan = "school"
    if plan in {"free", "pro", "school", "school_advanced"}:
        return plan
    return "free"


def _is_school_plan(plan: str) -> bool:
    return plan in {"school", "school_advanced"}


def _normalize_school_plan(value: Any) -> str:
    plan = _normalize_plan_level(value)
    return "school_advanced" if plan == "school_advanced" else "school"


def _user_plan_level(user: Dict[str, Any]) -> str:
    return _normalize_plan_level(user.get("plan_level") or user.get("planLevel") or "free")


def _has_school_access(user: Dict[str, Any]) -> bool:
    return _is_school_plan(_user_plan_level(user)) or _is_superadmin(user)


def _has_lms_access(user: Dict[str, Any]) -> bool:
    return _user_plan_level(user) == "school_advanced" or _is_superadmin(user)


def _user_school_id(user: Dict[str, Any]) -> Optional[str]:
    value = str(user.get("school_id") or user.get("schoolId") or "").strip()
    return value or None


def _school_id_for_user(store: Dict[str, Any], user_id: str) -> Optional[str]:
    uid = str(user_id or "").strip()
    if not uid:
        return None
    for u in (store.get("users") or []):
        if str((u or {}).get("id") or "") == uid:
            return _user_school_id(u)
    return None


def _school_plan_for_id(store: Dict[str, Any], school_id: Optional[str]) -> str:
    sid = str(school_id or "").strip()
    if not sid:
        return "school"
    for s in (store.get("schools") or []):
        if str((s or {}).get("id") or "") == sid:
            return _normalize_school_plan(s.get("plan_level") or s.get("planLevel"))
    return "school"


def _lookup_user_role(store: Dict[str, Any], user_id: str) -> str:
    uid = str(user_id or "").strip()
    if not uid:
        return ""
    for u in (store.get("users") or []):
        if str((u or {}).get("id") or "") == uid:
            return str((u or {}).get("role") or "").strip().lower()
    getter = getattr(STORE, "get_user_profile", None)
    if callable(getter):
        try:
            profile = getter(uid)
        except Exception:
            return ""
        if isinstance(profile, dict):
            return str(profile.get("role") or "").strip().lower()
    return ""


def _ensure_profile(
    store: Dict[str, Any],
    auth_user: Dict[str, Any],
    trusted_role: Optional[str] = None,
    trusted_plan_level: Optional[str] = None,
) -> Dict[str, Any]:
    uid = str(auth_user.get("id") or "").strip()
    email = str(auth_user.get("email") or "").strip().lower()
    meta = auth_user.get("user_metadata") if isinstance(auth_user.get("user_metadata"), dict) else {}

    if uid:
        getter = getattr(STORE, "get_user_profile", None)
        if callable(getter):
            try:
                fresh = getter(uid)
                if fresh:
                    return fresh
            except Exception:
                pass

    def _sanitize_role(value: Any) -> str:
        role = str(value or "").strip().lower()
        return role if role in {"admin", "teacher", "student", "superadmin"} else "student"

    def _sanitize_plan(value: Any) -> str:
        return _normalize_plan_level(value)

    full_name = str(meta.get("full_name") or meta.get("fullName") or meta.get("name") or "").strip()
    allowlisted_superadmin = email in _superadmin_email_allowlist()
    role = _sanitize_role(trusted_role) if trusted_role else _sanitize_role(meta.get("role") or ("superadmin" if allowlisted_superadmin else "student"))
    if not trusted_role and role != "student":
        role = "superadmin" if allowlisted_superadmin else "student"
    plan_level = _sanitize_plan(trusted_plan_level) if trusted_plan_level else _sanitize_plan(meta.get("plan_level") or meta.get("planLevel") or "free")
    if not trusted_plan_level and _is_school_plan(plan_level):
        plan_level = "free"
    school = str(meta.get("school") or "").strip()
    school_id = str(meta.get("school_id") or meta.get("schoolId") or "").strip() or None
    country = str(meta.get("country") or "").strip()
    created_at = str(auth_user.get("created_at") or iso_utc_now())

    existing = next((u for u in store.get("users", []) if str(u.get("id") or "") == uid), None)
    if existing:
        return existing

    if email:
        by_email = next((u for u in store.get("users", []) if str(u.get("email") or "").lower() == email), None)
        if by_email and not uid:
            return by_email

    profile = {
        "id": uid or new_id("usr"),
        "fullName": full_name or (email.split("@", 1)[0] if email else "User"),
        "email": email,
        "password_hash": "",
        "role": role,
        "plan_level": plan_level,
        "school": school,
        "school_id": school_id if _is_school_plan(plan_level) else None,
        "country": country,
        "createdAt": created_at,
        "learning_preferences": {},
        "photo_url": "",
        "practice_daily_count": 0,
        "practice_daily_reset": None,
        "bot_daily_count": 0,
        "bot_daily_reset": None,
    }

    # Supabase backend: avoid STORE.update() full rewrites; upsert the user row directly.
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "upsert_user_profile"):
        try:
            getattr(STORE, "upsert_user_profile")(profile)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to upsert user profile", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to sync profile (storage temporarily unavailable)")
        if not any(str(u.get("id") or "") == profile["id"] for u in (store.get("users") or [])):
            store.setdefault("users", []).append(profile)
        return profile

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", []) or []
        if not any(str(u.get("id") or "") == profile["id"] for u in users):
            users.append(profile)
        data["users"] = users
        data["_auth_profile_user"] = profile
        return data

    STORE.update(_apply)
    store.setdefault("users", []).append(profile)
    return profile


def _public_user(user: Dict[str, Any]) -> Dict[str, Any]:
    raw_photo = str(user.get("photo_url") or user.get("photoUrl") or "").strip()
    if raw_photo and raw_photo.startswith("sb://") and STORAGE is not None:
        try:
            bucket, key = parse_sb_uri(raw_photo)
            signed_url = STORAGE.create_signed_url(bucket=bucket, key=key, expires_in=PROFILE_PHOTO_SIGNED_URL_SECONDS)
            if signed_url:
                raw_photo = signed_url
            else:
                AUTH_LOG.warning(f"Failed to create signed URL for photo: {raw_photo}")
                raw_photo = ""
        except Exception as e:
            AUTH_LOG.warning(f"Error converting photo URL {raw_photo}: {e}")
            raw_photo = ""
    elif raw_photo and not raw_photo.startswith("http"):
        # If photo_url exists but is not a URL and not sb://, log it for debugging
        AUTH_LOG.debug(f"Photo URL is not in expected format: {raw_photo}")

    return {
        "id": user.get("id"),
        "fullName": user.get("fullName") or user.get("full_name") or user.get("name") or "",
        "full_name": user.get("fullName") or user.get("full_name") or user.get("name") or "",
        "email": user.get("email") or "",
        "role": user.get("role") or "student",
        "plan_level": user.get("plan_level") or user.get("planLevel") or "free",
        "school": user.get("school") or "",
        "school_id": user.get("school_id") or user.get("schoolId") or None,
        "country": user.get("country") or "",
        "course_name": user.get("course_name") or "",
        "learning_preferences": user.get("learning_preferences") or {},
        "createdAt": user.get("createdAt") or user.get("created_at") or "",
        "photo_url": raw_photo,
        "practice_daily_count": user.get("practice_daily_count") or user.get("practiceDailyCount") or 0,
        "practice_daily_reset": user.get("practice_daily_reset") or user.get("practiceDailyReset") or None,
        "bot_daily_count": user.get("bot_daily_count") or user.get("botDailyCount") or 0,
        "bot_daily_reset": user.get("bot_daily_reset") or user.get("botDailyReset") or None,
    }


def _today_utc_date_str() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _patch_user_fields(user_id: str, patch: Dict[str, Any]) -> None:
    if not user_id or not patch:
        return
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_user"):
        getattr(STORE, "patch_user")(user_id, patch)
        return

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", []) or []
        for idx, u in enumerate(users):
            if str(u.get("id") or "") != user_id:
                continue
            next_u = dict(u)
            next_u.update(patch)
            users[idx] = next_u
            data["users"] = users
            return data
        return data

    STORE.update(_apply)


def _enforce_daily_limit(
    *,
    user: Dict[str, Any],
    count_field: str,
    reset_field: str,
    limit: int,
    error_message: str,
) -> None:
    user_id = str(user.get("id") or "")
    today = _today_utc_date_str()
    current_reset = str(user.get(reset_field) or "").strip()
    current_count = int(user.get(count_field) or 0)

    if current_reset != today:
        current_count = 0
        current_reset = today

    if current_count >= limit:
        raise HTTPException(status_code=429, detail=error_message)

    _patch_user_fields(
        user_id,
        {
            count_field: current_count + 1,
            reset_field: current_reset,
        },
    )


def _require_full_bot_access(user: Dict[str, Any]) -> None:
    if _is_superadmin(user):
        return
    if _user_plan_level(user) == "free":
        raise HTTPException(status_code=403, detail="Upgrade to Pro to use EFAIXBot projects and saved conversations")


def _hash_password(password: str) -> str:
    # Local-dev only: PBKDF2 to avoid storing plaintext.
    import hashlib

    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256$120000${salt.hex()}${digest.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    import hashlib

    try:
        if stored.startswith("$2a$") or stored.startswith("$2b$") or stored.startswith("$2y$"):
            try:
                import bcrypt  # type: ignore
            except Exception:
                return False
            return bool(bcrypt.checkpw(password.encode("utf-8"), stored.encode("utf-8")))
        kind, iters, salt_hex, digest_hex = stored.split("$", 3)
        if kind != "pbkdf2_sha256":
            return False
        salt = bytes.fromhex(salt_hex)
        digest = bytes.fromhex(digest_hex)
        computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, int(iters))
        return secrets.compare_digest(computed, digest)
    except Exception:
        # Seed users may have empty password_hash; allow any password in that case.
        return stored == ""


@APP.get("/api/system/meta")
def system_meta():
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "read_config"):
        cfg = getattr(STORE, "read_config")() or {}
    else:
        store = STORE.load()
        cfg = store.get("config") or {}
    return {
        "generated_at": iso_utc_now(),
        "environment": cfg.get("environment") or {"name": "local"},
        "model_meta": cfg.get("model_meta") or {"mode": "pipeline"},
        "cerebras_api_key_configured": bool(str(os.environ.get("CEREBRAS_API_KEY") or "").strip()),
        "worker_mode": _env_bool("EFAIX_USE_WORKER", default=(getattr(STORE, "backend_kind", "") == "supabase")),
        "storage_backend": getattr(STORE, "backend_kind", "json"),
        "supabase_configured": bool(str(os.environ.get("SUPABASE_URL") or "").strip())
        and bool(str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()),
        "supabase_auth_configured": bool(str(os.environ.get("SUPABASE_URL") or "").strip())
        and bool(
            str(os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "").strip()
        ),
        "auth_backend": "supabase" if AUTH is not None else "local",
    }


@APP.get("/api/health")
def api_health():
    return {
        "status": "ok",
        "time": iso_utc_now(),
        "storage_backend": getattr(STORE, "backend_kind", "json"),
        "supabase_configured": bool(str(os.environ.get("SUPABASE_URL") or "").strip())
        and bool(str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()),
        "cerebras_api_key_configured": bool(str(os.environ.get("CEREBRAS_API_KEY") or "").strip()),
        "worker_mode": _env_bool("EFAIX_USE_WORKER", default=(getattr(STORE, "backend_kind", "") == "supabase")),
    }


@APP.get("/api/config")
def get_config(session: Optional[str] = Depends(_session_token)):
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "read_config"):
        return {"config": getattr(STORE, "read_config")() or {}}
    store = STORE.load()
    return {"config": store.get("config") or {}}


@APP.put("/api/config")
def put_config(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_config"):
        try:
            getattr(STORE, "patch_config")(body or {})
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to patch config", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to update config (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="update_config", details={"keys": list((body or {}).keys())})
        return {"config": STORE.load().get("config") or {}}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        cfg = data.get("config") or {}
        cfg.update(body or {})
        data["config"] = cfg
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="update_config", details={"keys": list((body or {}).keys())})
    return {"config": STORE.load().get("config") or {}}


@APP.post("/api/sales/contact")
def sales_contact(body: Dict[str, Any]):
    full_name = str(body.get("full_name") or body.get("fullName") or body.get("name") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    company = str(body.get("company") or "").strip()
    role = str(body.get("role") or body.get("title") or "").strip()
    team_size = str(body.get("team_size") or body.get("teamSize") or "").strip()
    country = str(body.get("country") or "").strip()
    phone = str(body.get("phone") or "").strip()
    timeline = str(body.get("timeline") or "").strip()
    message = str(body.get("message") or "").strip()

    if not full_name or not email or not company or not team_size:
        raise HTTPException(status_code=400, detail="Name, email, company, and team size are required")
    if not re.match(r"[^@]+@[^@]+\.[^@]+", email):
        raise HTTPException(status_code=400, detail="Email is invalid")

    payload = {
        "full_name": full_name,
        "email": email,
        "company": company,
        "role": role,
        "team_size": team_size,
        "country": country,
        "phone": phone,
        "timeline": timeline,
        "message": message,
    }

    try:
        _send_sales_email(payload)
    except HTTPException:
        raise
    except Exception as exc:
        logging.getLogger("EFAIX").error("Failed to send sales email", exc_info=exc)
        raise HTTPException(status_code=503, detail="Failed to send sales email")

    return {"ok": True}


@APP.post("/api/auth/signup")
def signup(body: Dict[str, Any], response: Response):
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")
    full_name = str(body.get("fullName") or body.get("full_name") or body.get("name") or "User").strip()
    # Public signup is student-only; admin/teacher are created by admins.
    role = "student"
    plan_level = str(body.get("plan_level") or body.get("planLevel") or "free").strip().lower()
    if plan_level not in {"free", "pro"}:
        plan_level = "free"

    if AUTH is not None:
        try:
            res = AUTH.sign_up(
                email=email,
                password=password,
                metadata={
                    "full_name": full_name,
                    "role": role,
                    "plan_level": plan_level,
                    "school": str(body.get("school") or ""),
                    "country": str(body.get("country") or ""),
                },
            )
        except SupabaseAuthError as e:
            raise HTTPException(status_code=400, detail=str(e))

        access_token = ""
        auth_user: Dict[str, Any] = {}
        if isinstance(res.get("session"), dict):
            access_token = str(res["session"].get("access_token") or "")
        if isinstance(res.get("user"), dict):
            auth_user = res["user"]

        if access_token:
            _set_session_cookie(response, access_token)

        store = STORE.load()
        profile = _ensure_profile(
            store,
            auth_user or {"email": email, "user_metadata": {"full_name": full_name, "role": role, "plan_level": plan_level}},
            trusted_plan_level=plan_level,
        )
        STORE.audit(actor=profile.get("id"), action="signup", details={"role": role, "plan_level": plan_level, "auth": "supabase"})
        return {
            "user": _public_user(profile),
            "needs_confirmation": not bool(access_token),
            "access_token": access_token or None,
        }

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        if any(str(u.get("email") or "").lower() == email for u in data.get("users", [])):
            raise HTTPException(status_code=409, detail="Email already exists")
        user = {
            "id": new_id("usr"),
            "fullName": full_name,
            "email": email,
            "password_hash": _hash_password(password),
            "role": role,
            "plan_level": plan_level,
            "school": str(body.get("school") or ""),
            "country": str(body.get("country") or ""),
            "createdAt": iso_utc_now(),
            "learning_preferences": {},
        }
        data.setdefault("users", []).append(user)
        token = secrets.token_urlsafe(32)
        data.setdefault("sessions", []).append({"token": token, "user_id": user["id"], "created_at": iso_utc_now()})
        data["_new_session_token"] = token
        data["_new_user"] = user
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "upsert_user_profile") and hasattr(STORE, "insert_session_token"):
        if any(str(u.get("email") or "").lower() == email for u in (STORE.load().get("users") or [])):
            raise HTTPException(status_code=409, detail="Email already exists")
        user = {
            "id": new_id("usr"),
            "fullName": full_name,
            "email": email,
            "password_hash": _hash_password(password),
            "role": role,
            "plan_level": plan_level,
            "school": str(body.get("school") or ""),
            "country": str(body.get("country") or ""),
            "createdAt": iso_utc_now(),
            "learning_preferences": {},
        }
        token = secrets.token_urlsafe(32)
        try:
            getattr(STORE, "upsert_user_profile")(user)
            getattr(STORE, "insert_session_token")(token=token, user_id=str(user.get("id") or ""), created_at=iso_utc_now())
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to signup (supabase store)", exc_info=exc)
            raise HTTPException(status_code=503, detail="Signup failed (storage temporarily unavailable)")
        _set_session_cookie(response, token)
        STORE.audit(actor=user.get("id"), action="signup", details={"role": role, "plan_level": plan_level, "auth": "local"})
        return {"user": _public_user(user), "access_token": token}

    try:
        STORE.update(_apply)
    except HTTPException:
        raise
    store = STORE.load()
    token = store.pop("_new_session_token", None)
    user = store.pop("_new_user", None)
    if token:
        _set_session_cookie(response, token)
    if user:
        STORE.audit(actor=user.get("id"), action="signup", details={"role": role})
        return {"user": _public_user(user), "access_token": token}
    raise HTTPException(status_code=500, detail="Signup failed")


@APP.post("/api/auth/login")
def login(body: Dict[str, Any], response: Response):
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    if AUTH is not None:
        try:
            res = AUTH.sign_in_with_password(email=email, password=password)
        except SupabaseAuthError as e:
            msg = str(e)
            fallback = _try_local_superadmin_login(email, password, response)
            if fallback:
                return fallback
            if "invalid" in msg.lower() or "credentials" in msg.lower():
                raise HTTPException(status_code=401, detail="Invalid credentials")
            raise HTTPException(status_code=400, detail=msg)
        access_token = str(res.get("access_token") or "").strip()
        if not access_token:
            raise HTTPException(status_code=401, detail="Invalid credentials")
        _set_session_cookie(response, access_token)
        try:
            auth_user = AUTH.get_user(access_token=access_token)
        except SupabaseAuthError:
            raise HTTPException(status_code=401, detail="Invalid session")
        try:
            store = _safe_store_snapshot()
            profile = _ensure_profile(store, auth_user)
        except Exception as exc:
            msg = str(exc)
            if "Supabase table" in msg:
                raise HTTPException(status_code=503, detail="Apply backend/supabase/schema.sql in Supabase SQL editor.")
            raise
        STORE.audit(actor=profile.get("id"), action="login", details={"auth": "supabase"})
        return {"user": _public_user(profile), "access_token": access_token}

    store = STORE.load()
    user = next((u for u in store.get("users", []) if str(u.get("email") or "").lower() == email), None)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not _verify_password(password, str(user.get("password_hash") or "")):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = secrets.token_urlsafe(32)

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("sessions", []).append({"token": token, "user_id": user["id"], "created_at": iso_utc_now()})
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "insert_session_token"):
        try:
            getattr(STORE, "insert_session_token")(token=token, user_id=str(user.get("id") or ""), created_at=iso_utc_now())
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create session", exc_info=exc)
            raise HTTPException(status_code=503, detail="Login failed (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="login", details={})
    _set_session_cookie(response, token)
    return {"user": _public_user(user), "access_token": token}


@APP.post("/api/auth/logout")
def logout(response: Response, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _maybe_user(store, session)

    if AUTH is not None:
        if session:
            try:
                AUTH.sign_out(access_token=session)
            except Exception:
                pass
        _clear_session_cookie(response)
        STORE.audit(actor=(user.get("id") if user else None), action="logout", details={"auth": "supabase"})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        if session:
            data["sessions"] = [s for s in data.get("sessions", []) if s.get("token") != session]
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_session_token"):
        try:
            if session:
                getattr(STORE, "delete_session_token")(token=session)
        except Exception:
            pass
    else:
        STORE.update(_apply)
    _clear_session_cookie(response)
    STORE.audit(actor=(user.get("id") if user else None), action="logout", details={})
    return {"ok": True}


@APP.get("/api/auth/me")
def me(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _maybe_user(store, session)
    
    # If using SupabaseStore, get fresh user profile to ensure photo_url is up-to-date
    if user and hasattr(STORE, "get_user_profile"):
        try:
            fresh_user = STORE.get_user_profile(str(user.get("id") or ""))
            if fresh_user:
                # Merge fresh data (especially photo_url) with cached user data
                user = {**user, **fresh_user}
        except Exception:
            # Fall back to cached user if get_user_profile fails
            pass
    
    return {"user": _public_user(user) if user else None}


@APP.post("/api/auth/session")
def set_session(body: Dict[str, Any], response: Response):
    """
    Helper for OAuth flows. Supports:
    - Implicit flow: client posts {access_token}
    - PKCE code flow: client posts {code, code_verifier} and server exchanges it
    """
    if AUTH is None:
        raise HTTPException(
            status_code=400,
            detail="Supabase auth not configured (set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env)",
        )
    code = str(body.get("code") or "").strip()
    code_verifier = str(body.get("code_verifier") or "").strip()
    access_token = str(body.get("access_token") or "").strip()

    if code:
        if not code_verifier:
            raise HTTPException(status_code=400, detail="code_verifier is required for PKCE code exchange")
        try:
            token_res = AUTH.exchange_code_for_session(code=code, code_verifier=code_verifier)
        except SupabaseAuthError as e:
            AUTH_LOG.warning("Supabase code exchange failed: %s", e)
            raise HTTPException(status_code=401, detail="OAuth code exchange failed")
        access_token = str(token_res.get("access_token") or "").strip()
        if not access_token:
            raise HTTPException(status_code=401, detail="OAuth code exchange failed (no access token)")

    if not access_token:
        raise HTTPException(status_code=400, detail="access_token or code is required")

    try:
        auth_user = AUTH.get_user(access_token=access_token)
    except SupabaseAuthError as e:
        msg = str(e)
        AUTH_LOG.warning("Supabase get_user failed: %s", msg)
        if "apikey" in msg.lower() or "api key" in msg.lower():
            raise HTTPException(status_code=401, detail="Supabase API key invalid (check SUPABASE_PUBLISHABLE_KEY)")
        if "bad_jwt" in msg.lower() or "invalid jwt" in msg.lower():
            raise HTTPException(status_code=401, detail="Invalid JWT (try signing in with Google again)")
        raise HTTPException(status_code=401, detail="Invalid access token")

    _set_session_cookie(response, access_token)
    store = STORE.load()
    profile = _ensure_profile(store, auth_user)
    STORE.audit(actor=profile.get("id"), action="login", details={"auth": "supabase", "method": "oauth"})
    return {"user": _public_user(profile), "access_token": access_token}


@APP.get("/api/auth/oauth/google/url")
def google_oauth_url(request: Request, redirect_to: Optional[str] = Query(default=None)):
    if AUTH is None:
        raise HTTPException(
            status_code=400,
            detail="Supabase auth not configured (set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env)",
        )
    origin = str(request.headers.get("origin") or "").strip()
    target = redirect_to or origin or "http://localhost:3000/"
    if not target.endswith("/"):
        target = target + "/"
    verifier = AUTH.new_code_verifier() if hasattr(AUTH, "new_code_verifier") else secrets.token_urlsafe(64)
    challenge = _b64url(hashlib.sha256(verifier.encode("utf-8")).digest())
    return {
        "url": AUTH.authorize_url(
            {
                "provider": "google",
                "redirect_to": target,
                "response_type": "code",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            }
        ),
        "code_verifier": verifier,
    }


@APP.put("/api/auth/me")
def update_me(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    user_id = user.get("id")

    if AUTH is not None:
        if body.get("password") and session:
            try:
                AUTH.update_user(access_token=session, updates={"password": str(body.get("password"))})
            except SupabaseAuthError as e:
                raise HTTPException(status_code=400, detail=str(e))

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_user"):
        patch: Dict[str, Any] = {}
        for field in UPDATABLE_PROFILE_FIELDS:
            if field in body:
                patch[field] = body[field]
        prefs_patch: Dict[str, Any] = {}
        if _user_plan_level(user) != "free":
            if "daily_goal_minutes" in body:
                prefs_patch["daily_goal_minutes"] = int(body.get("daily_goal_minutes") or 15)
            if "preferred_difficulty" in body:
                prefs_patch["preferred_difficulty"] = str(body.get("preferred_difficulty") or "medium")
            if "focus_topics" in body:
                raw = body.get("focus_topics")
                if isinstance(raw, str):
                    prefs_patch["focus_topics"] = [s.strip() for s in raw.split(",") if s.strip()]
                elif isinstance(raw, list):
                    prefs_patch["focus_topics"] = [str(s).strip() for s in raw if str(s).strip()]
        if prefs_patch:
            patch["learning_preferences"] = prefs_patch

        try:
            if patch:
                getattr(STORE, "patch_user")(str(user_id or ""), patch)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to patch profile", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to update profile (storage temporarily unavailable)")

        updated = None
        if hasattr(STORE, "get_user_profile"):
            try:
                updated = STORE.get_user_profile(str(user_id or ""))
            except Exception:
                updated = None
        STORE.audit(actor=user_id, action="update_profile", details={})
        return {"user": _public_user(updated or user) if (updated or user) else None}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", [])
        for idx, u in enumerate(users):
            if u.get("id") != user_id:
                continue
            u = dict(u)
            for field in UPDATABLE_PROFILE_FIELDS:
                if field in body:
                    u[field] = body[field]
            if _user_plan_level(user) != "free":
                prefs = u.get("learning_preferences") or {}
                if "daily_goal_minutes" in body:
                    prefs["daily_goal_minutes"] = int(body.get("daily_goal_minutes") or 15)
                if "preferred_difficulty" in body:
                    prefs["preferred_difficulty"] = str(body.get("preferred_difficulty") or "medium")
                if "focus_topics" in body:
                    raw = body.get("focus_topics")
                    if isinstance(raw, str):
                        prefs["focus_topics"] = [s.strip() for s in raw.split(",") if s.strip()]
                    elif isinstance(raw, list):
                        prefs["focus_topics"] = [str(s).strip() for s in raw if str(s).strip()]
                u["learning_preferences"] = prefs
            if body.get("password"):
                if AUTH is None:
                    u["password_hash"] = _hash_password(str(body.get("password")))
            users[idx] = u
            data["users"] = users
            data["_updated_user"] = u
            return data
        raise HTTPException(status_code=404, detail="User not found")

    STORE.update(_apply)
    updated = STORE.load().pop("_updated_user", None)
    STORE.audit(actor=user_id, action="update_profile", details={})
    return {"user": _public_user(updated) if updated else None}


# Maximum file size for profile photos (5MB).
MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024
# Minimum file size for profile photos (basic validation that file is not empty/corrupted).
MIN_PROFILE_PHOTO_BYTES = 100
# Allowed MIME types for profile photos.
ALLOWED_PHOTO_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp"}
# Mapping of file extensions to MIME types for profile photos.
EXT_TO_MIME = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp"}
# Signed URL TTL for profile photos (in seconds). Chosen to avoid frequent refreshes.
PROFILE_PHOTO_SIGNED_URL_SECONDS = int(os.environ.get("EFAIX_PROFILE_PHOTO_SIGNED_URL_SECONDS") or "604800")  # 7 days


@APP.post("/api/auth/me/photo")
async def upload_profile_photo(request: Request, session: Optional[str] = Depends(_session_token)):
    """Upload a profile photo for the current user."""
    try:
        store = STORE.load()
        user = _require_user(store, session)
        user_id = str(user.get("id") or "")

        try:
            form = await request.form()
        except Exception as e:
            AUTH_LOG.error(f"Failed to parse form data for user {user_id}: {e}")
            raise HTTPException(status_code=400, detail=f"Failed to parse form data: {e}")

        file = form.get("file")
        if not file:
            raise HTTPException(status_code=400, detail="No file provided")

        # Validate file type.
        content_type = str(getattr(file, "content_type", "") or "").lower()
        filename = str(getattr(file, "filename", "") or "photo.jpg")

        # Infer content type from filename if not provided.
        if not content_type or content_type == "application/octet-stream":
            ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
            content_type = EXT_TO_MIME.get(ext, "")

        if content_type not in ALLOWED_PHOTO_TYPES:
            raise HTTPException(status_code=400, detail=f"Invalid file type. Allowed: JPEG, PNG, GIF, WebP")

        # Read and validate file size.
        try:
            content = await file.read()
        except Exception as e:
            AUTH_LOG.error(f"Failed to read file for user {user_id}: {e}")
            raise HTTPException(status_code=400, detail=f"Failed to read file: {e}")

        if len(content) > MAX_PROFILE_PHOTO_BYTES:
            raise HTTPException(status_code=413, detail="File too large. Maximum size is 5MB")

        if len(content) < MIN_PROFILE_PHOTO_BYTES:
            raise HTTPException(status_code=400, detail="File is too small or empty")

        # Upload to Supabase Storage if configured.
        if STORAGE is None:
            AUTH_LOG.error(f"Storage not configured for photo upload by user {user_id}")
            raise HTTPException(status_code=500, detail="Storage not configured. Cannot upload profile photos.")

        # Validate that SUPABASE_URL is set before proceeding.
        supabase_url = str(os.environ.get("SUPABASE_URL") or "").strip().rstrip("/")
        if not supabase_url:
            AUTH_LOG.error(f"SUPABASE_URL not configured for photo upload by user {user_id}")
            raise HTTPException(status_code=500, detail="SUPABASE_URL not configured. Cannot upload profile photos.")

        # Use a consistent key so uploading a new photo replaces the old one.
        ext = filename.rsplit(".", 1)[-1] if "." in filename else "jpg"
        safe_ext = ext.lower() if ext.lower() in {"jpg", "jpeg", "png", "gif", "webp"} else "jpg"
        key = f"profiles/{user_id}/photo.{safe_ext}"

        try:
            sb_uri_value = STORAGE.upload_bytes(key=key, data=content, content_type=content_type)
            AUTH_LOG.info(f"Successfully uploaded photo for user {user_id} to {key}")
        except SupabaseStorageError as e:
            AUTH_LOG.error(f"Supabase storage error for user {user_id}: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to upload photo: {e}")
        except Exception as e:
            AUTH_LOG.error(f"Unexpected error uploading photo for user {user_id}: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to upload photo: {e}")

        # Store an sb:// reference in the DB and return a signed URL to the client.
        # This keeps the bucket private while still allowing the browser to load the image.
        photo_ref = sb_uri_value
        signed_url = ""
        if STORAGE is not None:
            try:
                bucket, signed_key = parse_sb_uri(photo_ref)
                signed_url = STORAGE.create_signed_url(
                    bucket=bucket,
                    key=signed_key,
                    expires_in=PROFILE_PHOTO_SIGNED_URL_SECONDS,
                )
            except Exception:
                signed_url = ""
        photo_url = signed_url or photo_ref

        # Update user profile with the photo URL using lightweight patch.
        # This avoids triggering a full database save which could fail if there are
        # invalid records in other tables (e.g., incomplete test records).
        if hasattr(STORE, "patch_user"):
            try:
                STORE.patch_user(user_id, {"photo_url": photo_ref})
                STORE.audit(actor=user_id, action="upload_profile_photo", details={})
                AUTH_LOG.info(f"Profile photo updated successfully for user {user_id}")
                
                # Get updated user profile
                if hasattr(STORE, "get_user_profile"):
                    updated = STORE.get_user_profile(user_id)
                else:
                    store = STORE.load()
                    updated = next((u for u in store.get("users", []) if u.get("id") == user_id), None)
                
                return {"user": _public_user(updated) if updated else None, "photo_url": photo_url}
            except Exception as e:
                AUTH_LOG.error(f"Failed to patch user profile for {user_id}: {e}", exc_info=True)
                # Fall back to full update
        
        # Fallback: use full update for non-Supabase stores
        def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
            users = data.get("users", [])
            for idx, u in enumerate(users):
                if u.get("id") != user_id:
                    continue
                u = dict(u)
                u["photo_url"] = photo_ref
                users[idx] = u
                data["users"] = users
                data["_updated_user"] = u
                return data
            raise HTTPException(status_code=404, detail="User not found")

        STORE.update(_apply)
        updated = STORE.load().pop("_updated_user", None)
        STORE.audit(actor=user_id, action="upload_profile_photo", details={})
        AUTH_LOG.info(f"Profile photo updated successfully for user {user_id}")
        return {"user": _public_user(updated) if updated else None, "photo_url": photo_url}
    except HTTPException:
        # Re-raise HTTP exceptions to preserve status codes and messages
        raise
    except Exception as e:
        # Catch any unexpected errors and log them
        AUTH_LOG.error(f"Unexpected error in upload_profile_photo: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@APP.delete("/api/auth/me/photo")
def delete_profile_photo(session: Optional[str] = Depends(_session_token)):
    """Delete the profile photo for the current user."""
    try:
        store = STORE.load()
        user = _require_user(store, session)
        user_id = str(user.get("id") or "")

        # Update user profile to clear the photo URL using lightweight patch.
        # This avoids triggering a full database save which could fail if there are
        # invalid records in other tables (e.g., incomplete test records).
        if hasattr(STORE, "patch_user"):
            try:
                STORE.patch_user(user_id, {"photo_url": ""})
                STORE.audit(actor=user_id, action="delete_profile_photo", details={})
                
                # Get updated user profile
                if hasattr(STORE, "get_user_profile"):
                    updated = STORE.get_user_profile(user_id)
                else:
                    store = STORE.load()
                    updated = next((u for u in store.get("users", []) if u.get("id") == user_id), None)
                
                return {"user": _public_user(updated) if updated else None}
            except Exception as e:
                AUTH_LOG.error(f"Failed to patch user profile for {user_id}: {e}", exc_info=True)
                # Fall back to full update
        
        # Fallback: use full update for non-Supabase stores
        def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
            users = data.get("users", [])
            for idx, u in enumerate(users):
                if u.get("id") != user_id:
                    continue
                u = dict(u)
                u["photo_url"] = ""
                users[idx] = u
                data["users"] = users
                data["_updated_user"] = u
                return data
            raise HTTPException(status_code=404, detail="User not found")

        STORE.update(_apply)
        updated = STORE.load().pop("_updated_user", None)
        STORE.audit(actor=user_id, action="delete_profile_photo", details={})
        return {"user": _public_user(updated) if updated else None}
    except HTTPException:
        # Re-raise HTTP exceptions to preserve status codes and messages
        raise
    except Exception as e:
        # Catch any unexpected errors and log them
        AUTH_LOG.error(f"Unexpected error in delete_profile_photo: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@APP.get("/api/users")
def list_users(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    actor_school_id = str(user.get("school_id") or user.get("schoolId") or "").strip() or None
    restrict_school = user.get("role") == "admin" and not _is_superadmin(user)
    if restrict_school and not actor_school_id:
        raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
    users = store.get("users", []) or []
    filtered: List[Dict[str, Any]] = []
    for u in users:
        if not isinstance(u, dict):
            continue
        if restrict_school:
            target_school = str(u.get("school_id") or u.get("schoolId") or "").strip() or None
            if target_school != actor_school_id:
                continue
        filtered.append(u)

    student_ids: set[str] = set()
    created_at_by_student_id: Dict[str, Optional[str]] = {}
    for u in filtered:
        if str(u.get("role") or "") != "student":
            continue
        uid = str(u.get("id") or "").strip()
        if not uid:
            continue
        student_ids.add(uid)
        created_at_by_student_id[uid] = str(u.get("createdAt") or u.get("created_at") or "") or None

    signals_by_student_id = _compute_student_signals(
        store,
        student_ids=student_ids,
        created_at_by_student_id=created_at_by_student_id,
    )

    out: List[Dict[str, Any]] = []
    for u in filtered:
        public = _public_user(u)
        if str(public.get("role") or "") == "student":
            uid = str(public.get("id") or "").strip()
            sig = signals_by_student_id.get(uid) or {}
            public["last_active_at"] = sig.get("last_active_at")
            public["risk"] = sig.get("risk")
        out.append(public)
    return {"users": out}


@APP.post("/api/users")
def create_user(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")

    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    full_name = str(body.get("full_name") or body.get("fullName") or body.get("name") or "User").strip()
    role = str(body.get("role") or "student").strip().lower()
    if role not in {"admin", "teacher", "student", "superadmin"}:
        role = "student"
    if role == "superadmin" and not _is_superadmin(actor):
        raise HTTPException(status_code=403, detail="Superadmin only")

    actor_school_id = str(actor.get("school_id") or actor.get("schoolId") or "").strip() or None
    requested_plan = str(body.get("plan_level") or body.get("planLevel") or "school").strip().lower()
    if requested_plan not in {"free", "pro", "school", "school_advanced"}:
        requested_plan = "school"

    if not _is_superadmin(actor):
        if role not in {"teacher", "student"}:
            raise HTTPException(status_code=403, detail="School admins can only create teachers or students")
        if not actor_school_id:
            raise HTTPException(status_code=400, detail="School admin is missing a school assignment")
        school_id = actor_school_id
        requested_plan = _school_plan_for_id(store, school_id)
    else:
        school_id = str(body.get("school_id") or body.get("schoolId") or "").strip() or None
        if role == "superadmin":
            if requested_plan not in {"free", "pro"}:
                requested_plan = "pro"
            school_id = None
        else:
            if requested_plan in {"free", "pro"} and role != "student":
                raise HTTPException(status_code=400, detail="Free/Pro plans are limited to student accounts")
            if _is_school_plan(requested_plan) and not school_id:
                raise HTTPException(status_code=400, detail="school_id is required for school plan users")
            if school_id:
                requested_plan = _school_plan_for_id(store, school_id)

    if AUTH is not None:
        try:
            res = AUTH.admin_create_user(
                email=email,
                password=password,
                email_confirm=True,
                user_metadata={
                    "full_name": full_name,
                    "role": role,
                    "plan_level": requested_plan,
                    "school_id": school_id,
                    "school": str(body.get("school") or ""),
                    "country": str(body.get("country") or ""),
                },
            )
        except SupabaseAuthError as e:
            raise HTTPException(status_code=400, detail=str(e))
        created_auth_user = res.get("user") if isinstance(res.get("user"), dict) else res
        store = STORE.load()
        profile = _ensure_profile(
            store,
            created_auth_user or {"email": email, "user_metadata": {"full_name": full_name, "plan_level": requested_plan, "school_id": school_id}},
            trusted_role=role,
            trusted_plan_level=requested_plan,
        )
        STORE.audit(actor=actor.get("id"), action="user_created", details={"user_id": profile.get("id"), "auth": "supabase"})
        return {"user": _public_user(profile)}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        if any(str(u.get("email") or "").lower() == email for u in data.get("users", [])):
            raise HTTPException(status_code=409, detail="Email already exists")
        user = {
            "id": new_id("usr"),
            "fullName": full_name,
            "email": email,
            "password_hash": _hash_password(password),
            "role": role,
            "plan_level": requested_plan,
            "school": str(body.get("school") or ""),
            "school_id": school_id,
            "country": str(body.get("country") or ""),
            "createdAt": iso_utc_now(),
            "learning_preferences": {},
        }
        data.setdefault("users", []).append(user)
        data["_created_user"] = user
        return data

    STORE.update(_apply)
    created = STORE.load().pop("_created_user", None)
    STORE.audit(actor=actor.get("id"), action="user_created", details={"user_id": created.get("id") if created else None})
    return {"user": _public_user(created) if created else None}


@APP.put("/api/users/{user_id}")
def update_user(user_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")
    actor_is_superadmin = _is_superadmin(actor)
    target_user = next((u for u in (store.get("users") or []) if str(u.get("id") or "") == str(user_id)), None)
    if not actor_is_superadmin and actor.get("role") == "admin":
        actor_school_id = _user_school_id(actor)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        if target_user and _user_school_id(target_user) != actor_school_id:
            raise HTTPException(status_code=403, detail="Cannot modify users outside your school")
    if ("plan_level" in body or "planLevel" in body or "school_id" in body or "schoolId" in body) and not actor_is_superadmin:
        raise HTTPException(status_code=403, detail="Superadmin only")
    if "role" in body:
        requested_role = str(body.get("role") or "").strip().lower()
        if requested_role == "superadmin" and not actor_is_superadmin:
            raise HTTPException(status_code=403, detail="Superadmin only")
        if not actor_is_superadmin:
            target_role = _lookup_user_role(store, user_id)
            if target_role == "superadmin":
                raise HTTPException(status_code=403, detail="Superadmin only")

    requested_plan = None
    if "plan_level" in body or "planLevel" in body:
        requested_plan = str(body.get("plan_level") or body.get("planLevel") or "").strip().lower()
        if requested_plan not in {"free", "pro", "school", "school_advanced"}:
            raise HTTPException(status_code=400, detail="Invalid plan_level")
    target_role = None
    if "role" in body:
        target_role = str(body.get("role") or "").strip().lower()
    elif target_user:
        target_role = str(target_user.get("role") or "").strip().lower()
    school_id_provided = "school_id" in body or "schoolId" in body
    requested_school_id = None
    if school_id_provided:
        requested_school_id = str(body.get("school_id") or body.get("schoolId") or "").strip() or None

    effective_school_id = requested_school_id if school_id_provided else _user_school_id(target_user or {})
    if effective_school_id and target_role != "superadmin":
        requested_plan = _school_plan_for_id(store, effective_school_id)

    if requested_plan in {"free", "pro"} and target_role and target_role not in {"student", "superadmin"}:
        raise HTTPException(status_code=400, detail="Free/Pro plans are limited to student accounts")
    if requested_plan and _is_school_plan(requested_plan) and not effective_school_id and target_role != "superadmin":
        raise HTTPException(status_code=400, detail="school_id is required for school plan users")
    if school_id_provided and requested_school_id is None and requested_plan is None:
        existing_plan = _user_plan_level(target_user or {})
        if _is_school_plan(existing_plan):
            raise HTTPException(status_code=400, detail="plan_level is required when removing a school assignment")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_user"):
        patch: Dict[str, Any] = {}
        if "role" in body:
            role = str(body.get("role") or "").strip().lower()
            if role in {"admin", "teacher", "student", "superadmin"}:
                patch["role"] = role
        if requested_plan:
            patch["plan_level"] = requested_plan
            if not _is_school_plan(requested_plan) and not school_id_provided:
                patch["school_id"] = None
        if school_id_provided:
            patch["school_id"] = requested_school_id
        # 'status' is not persisted in Supabase schema; accept the request but ignore it.
        try:
            if patch:
                getattr(STORE, "patch_user")(user_id, patch)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to patch user", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to update user (storage temporarily unavailable)")
        updated = None
        if hasattr(STORE, "get_user_profile"):
            try:
                updated = STORE.get_user_profile(str(user_id or ""))
            except Exception:
                updated = None
        STORE.audit(actor=actor.get("id"), action="user_updated", details={"user_id": user_id})
        return {"user": _public_user(updated) if updated else None}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", []) or []
        for idx, u in enumerate(users):
            if u.get("id") != user_id:
                continue
            u = dict(u)
            if "role" in body:
                role = str(body.get("role") or "").strip().lower()
                if role in {"admin", "teacher", "student", "superadmin"}:
                    u["role"] = role
            if requested_plan:
                u["plan_level"] = requested_plan
                if not _is_school_plan(requested_plan) and not school_id_provided:
                    u["school_id"] = None
            if school_id_provided:
                u["school_id"] = requested_school_id
            if "status" in body:
                u["status"] = str(body.get("status") or "")
            users[idx] = u
            data["users"] = users
            data["_updated_user"] = u
            return data
        raise HTTPException(status_code=404, detail="User not found")

    STORE.update(_apply)
    updated = STORE.load().pop("_updated_user", None)
    STORE.audit(actor=actor.get("id"), action="user_updated", details={"user_id": user_id})
    return {"user": _public_user(updated) if updated else None}


@APP.delete("/api/users/{user_id}")
def delete_user(user_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")
    if actor.get("role") == "admin" and not _is_superadmin(actor):
        actor_school_id = _user_school_id(actor)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        target_user = next((u for u in (store.get("users") or []) if str(u.get("id") or "") == str(user_id)), None)
        if target_user and _user_school_id(target_user) != actor_school_id:
            raise HTTPException(status_code=403, detail="Cannot delete users outside your school")

    if AUTH is not None and re.fullmatch(r"[0-9a-fA-F-]{32,36}", str(user_id or "")):
        try:
            AUTH.admin_delete_user(user_id=user_id)
        except Exception:
            pass

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_user_record"):
        try:
            getattr(STORE, "delete_user_record")(user_id)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to delete user", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to delete user (storage temporarily unavailable)")
        STORE.audit(actor=actor.get("id"), action="user_deleted", details={"user_id": user_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", []) or []
        if not any(u.get("id") == user_id for u in users):
            raise HTTPException(status_code=404, detail="User not found")
        data["users"] = [u for u in users if u.get("id") != user_id]
        data["sessions"] = [s for s in (data.get("sessions") or []) if s.get("user_id") != user_id]
        data["assignments"] = [a for a in (data.get("assignments") or []) if a.get("student_id") != user_id]
        data["quiz_sessions"] = [s for s in (data.get("quiz_sessions") or []) if s.get("user_id") != user_id]
        return data

    STORE.update(_apply)
    STORE.audit(actor=actor.get("id"), action="user_deleted", details={"user_id": user_id})
    return {"ok": True}


@APP.post("/api/users/bulk")
def bulk_users(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")
    action = str(body.get("action") or "").strip().lower()
    user_ids = [str(x) for x in (body.get("user_ids") or []) if str(x).strip()]
    if not action or not user_ids:
        raise HTTPException(status_code=400, detail="Invalid bulk request")
    role = str(body.get("role") or "").strip().lower()
    actor_is_superadmin = _is_superadmin(actor)
    if actor.get("role") == "admin" and not actor_is_superadmin:
        actor_school_id = _user_school_id(actor)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        for uid in user_ids:
            target_school = _school_id_for_user(store, uid)
            if target_school != actor_school_id:
                raise HTTPException(status_code=403, detail="Cannot modify users outside your school")
    if action == "role":
        if role == "superadmin" and not actor_is_superadmin:
            raise HTTPException(status_code=403, detail="Superadmin only")
        if not actor_is_superadmin:
            for uid in user_ids:
                if _lookup_user_role(store, uid) == "superadmin":
                    raise HTTPException(status_code=403, detail="Superadmin only")

    if getattr(STORE, "backend_kind", "") == "supabase":
        if action == "role" and role in {"admin", "teacher", "student", "superadmin"} and hasattr(STORE, "patch_user"):
            for uid in user_ids:
                try:
                    getattr(STORE, "patch_user")(uid, {"role": role})
                except Exception:
                    continue
            STORE.audit(actor=actor.get("id"), action="bulk_users", details={"action": action, "count": len(user_ids)})
            return {"ok": True}

        if action == "delete" and hasattr(STORE, "delete_user_record"):
            actor_id = str(actor.get("id") or "")
            deleted = 0
            failed: List[Dict[str, str]] = []
            for uid in user_ids:
                uid = str(uid or "").strip()
                if not uid:
                    continue
                # Avoid accidentally deleting the currently logged in admin.
                if actor_id and uid == actor_id:
                    failed.append({"user_id": uid, "error": "Cannot delete the currently authenticated user"})
                    continue

                if AUTH is not None and re.fullmatch(r"[0-9a-fA-F-]{32,36}", uid):
                    try:
                        AUTH.admin_delete_user(user_id=uid)
                    except Exception:
                        pass

                try:
                    getattr(STORE, "delete_user_record")(uid)
                    deleted += 1
                except Exception as exc:
                    failed.append({"user_id": uid, "error": str(exc)[:240]})

            STORE.audit(
                actor=actor.get("id"),
                action="bulk_users",
                details={"action": action, "requested": len(user_ids), "deleted": deleted, "failed": len(failed)},
            )
            return {"ok": len(failed) == 0, "deleted": deleted, "failed": failed}

        # 'status' actions are not persisted in Supabase schema; accept but ignore.
        STORE.audit(actor=actor.get("id"), action="bulk_users", details={"action": action, "count": len(user_ids)})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users = data.get("users", [])
        actor_id = str(actor.get("id") or "")

        if action == "delete":
            delete_ids = set([uid for uid in user_ids if uid and uid != actor_id])
            data["users"] = [u for u in users if str(u.get("id") or "") not in delete_ids]
            data["sessions"] = [s for s in (data.get("sessions") or []) if str((s or {}).get("user_id") or "") not in delete_ids]
            data["assignments"] = [
                a for a in (data.get("assignments") or []) if str((a or {}).get("student_id") or "") not in delete_ids
            ]
            data["quiz_sessions"] = [
                s for s in (data.get("quiz_sessions") or []) if str((s or {}).get("user_id") or "") not in delete_ids
            ]
            return data

        status_map = {"activate": "active", "invite": "invited", "suspend": "suspended"}
        for idx, u in enumerate(users):
            if str(u.get("id") or "") not in user_ids:
                continue
            if action == "role" and role in {"admin", "teacher", "student", "superadmin"}:
                u = dict(u)
                u["role"] = role
                users[idx] = u
            if action in status_map:
                u = dict(u)
                u["status"] = status_map[action]
                users[idx] = u
            if action == "status" and "status" in body:
                u = dict(u)
                u["status"] = str(body.get("status") or "")
                users[idx] = u
        data["users"] = users
        return data

    STORE.update(_apply)
    STORE.audit(actor=actor.get("id"), action="bulk_users", details={"action": action, "count": len(user_ids)})
    return {"ok": True}


@APP.get("/api/audit")
def audit(limit: int = Query(default=6, ge=1, le=100), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    _require_user(store, session)
    audit_logs = (store.get("audit") or [])[:limit]
    users = store.get("users") or []
    user_name_by_id: Dict[str, str] = {}
    for u in users:
        uid = str(u.get("id") or "").strip()
        if not uid:
            continue
        user_name_by_id[uid] = str(u.get("fullName") or u.get("full_name") or u.get("email") or "").strip()

    logs = []
    for row in audit_logs:
        details_raw = row.get("details")
        if details_raw is None:
            details_raw = row.get("details_text")
        details: Dict[str, Any] = {}
        if isinstance(details_raw, dict):
            details = details_raw
        elif isinstance(details_raw, str) and details_raw.strip():
            try:
                details = json.loads(details_raw)
            except Exception:
                details = {}
        actor_id = str(row.get("actor_id") or "").strip()
        target_type = "system"
        if "user_id" in details:
            target_type = "user"
        elif "class_id" in details:
            target_type = "class"
        elif "school_id" in details:
            target_type = "school"
        elif "test_id" in details:
            target_type = "test"
        elif "course_id" in details:
            target_type = "course"
        logs.append(
            {
                "id": row.get("id"),
                "created_at": row.get("ts"),
                "action": row.get("action"),
                "actor_id": actor_id or None,
                "actor_name": user_name_by_id.get(actor_id) or None,
                "target_type": target_type,
                "details": details,
            }
        )
    return {"logs": logs}


@APP.get("/api/superadmin/overview")
def superadmin_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Superadmin only")

    users = store.get("users") or []
    schools = store.get("schools") or []
    tests = store.get("tests") or []
    quiz_sessions = store.get("quiz_sessions") or []
    sessions = store.get("sessions") or []
    audit_logs = store.get("audit") or []
    cfg = store.get("config") or {}

    now = datetime.now(timezone.utc)
    cutoff_30d = now - timedelta(days=30)
    cutoff_24h = now - timedelta(hours=24)

    plan_counts = {"free_users": 0, "pro_users": 0, "school_basic": 0, "school_advanced": 0}
    for u in users:
        plan = str(u.get("plan_level") or "free").lower()
        if plan == "pro":
            plan_counts["pro_users"] += 1
        elif plan == "free":
            plan_counts["free_users"] += 1
    for s in schools:
        plan = str(s.get("plan_level") or "school").lower()
        if plan == "school_advanced":
            plan_counts["school_advanced"] += 1
        else:
            plan_counts["school_basic"] += 1

    active_subscriptions = (
        plan_counts["pro_users"] + plan_counts["school_basic"] + plan_counts["school_advanced"]
    )

    active_user_ids: set[str] = set()
    failed_logins = 0
    for row in audit_logs:
        ts = _parse_ts(row.get("ts"))
        if not ts:
            continue
        action = str(row.get("action") or "").lower()
        if action == "login" and ts >= cutoff_30d:
            actor_id = str(row.get("actor_id") or "").strip()
            if actor_id:
                active_user_ids.add(actor_id)
        if "login_failed" in action and ts >= cutoff_24h:
            failed_logins += 1

    completed_quizzes_30d = 0
    for sess in quiz_sessions:
        updated = _parse_ts(sess.get("updatedAt") or sess.get("updated_at") or sess.get("completed_at"))
        if not updated or updated < cutoff_30d:
            continue
        done = sess.get("done")
        status = str(sess.get("status") or "").lower()
        if bool(done) or status in {"completed", "done"}:
            completed_quizzes_30d += 1

    active_sessions = 0
    for sess in sessions:
        created = _parse_ts(sess.get("created_at") or sess.get("createdAt"))
        if created and created >= cutoff_24h:
            active_sessions += 1

    user_name_by_id: Dict[str, str] = {}
    for u in users:
        uid = str(u.get("id") or "").strip()
        if not uid:
            continue
        user_name_by_id[uid] = str(u.get("fullName") or u.get("full_name") or u.get("email") or "").strip()

    recent_audit: List[Dict[str, Any]] = []
    sorted_audit = sorted(
        audit_logs,
        key=lambda row: _parse_ts(row.get("ts")) or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    for row in sorted_audit[:6]:
        actor_id = str(row.get("actor_id") or "").strip()
        recent_audit.append(
            {
                "id": row.get("id"),
                "action": row.get("action"),
                "actor": user_name_by_id.get(actor_id) or None,
                "ts": row.get("ts"),
            }
        )

    lms_courses_count = 0
    try:
        lms_courses_count = len(_lms_rest().select_all("EFAIX_lms_courses"))
    except Exception:
        lms_courses_count = 0

    eval_courses_count = 0
    rest = getattr(STORE, "_rest", None)
    if rest is not None and hasattr(rest, "select_all"):
        try:
            eval_courses_count = len(rest.select_all("EFAIX_courses"))
        except Exception:
            eval_courses_count = 0

    meta = system_meta()
    api_health = "healthy" if meta.get("supabase_configured") else "degraded"
    uptime = _format_uptime((now - APP_STARTED_AT).total_seconds())

    feature_flags = cfg.get("feature_flags") or {}
    admin_permissions = cfg.get("admin_permissions") or {}
    gamification_cfg = cfg.get("gamification") or {}

    total_schools = max(1, len(schools))
    features = [
        {
            "id": "gamification",
            "name": "Gamification",
            "enabled": bool(feature_flags.get("gamification", gamification_cfg.get("enabled", False))),
            "usage": 100 if feature_flags.get("gamification", gamification_cfg.get("enabled", False)) else 0,
        },
        {
            "id": "reports",
            "name": "Reports",
            "enabled": bool(feature_flags.get("reports", True)),
            "usage": 100 if feature_flags.get("reports", True) else 0,
        },
        {
            "id": "assignments",
            "name": "Teacher Assignments",
            "enabled": bool(cfg.get("teacher_can_assign", True)),
            "usage": 100 if cfg.get("teacher_can_assign", True) else 0,
        },
        {
            "id": "admin_users",
            "name": "Admin User Management",
            "enabled": bool(admin_permissions.get("can_manage_users", True)),
            "usage": 100 if admin_permissions.get("can_manage_users", True) else 0,
        },
        {
            "id": "admin_classes",
            "name": "Admin Class Management",
            "enabled": bool(admin_permissions.get("can_manage_classes", True)),
            "usage": 100 if admin_permissions.get("can_manage_classes", True) else 0,
        },
        {
            "id": "admin_tests",
            "name": "Admin Test Management",
            "enabled": bool(admin_permissions.get("can_manage_tests", True)),
            "usage": 100 if admin_permissions.get("can_manage_tests", True) else 0,
        },
        {
            "id": "lms_advanced",
            "name": "LMS Advanced",
            "enabled": plan_counts["school_advanced"] > 0,
            "usage": int(round(100 * (plan_counts["school_advanced"] / total_schools))),
        },
    ]

    return {
        "totals": {
            "institutions": len(schools),
            "users": len(users),
            "courses": lms_courses_count + eval_courses_count,
            "evaluations": len(tests),
            "active_subscriptions": active_subscriptions,
        },
        "plans": plan_counts,
        "system": {
            "uptime": uptime,
            "errors_24h": 0,
            "api_health": api_health,
            "storage_used": meta.get("storage_backend"),
        },
        "revenue": {
            "mrr": None,
            "arr": None,
            "active_subs": active_subscriptions,
            "upgrades_this_month": 0,
        },
        "analytics": {
            "active_users_30d": len(active_user_ids),
            "engagement_rate": (len(active_user_ids) / max(1, len(users))) if users else 0,
            "tests_completed_30d": completed_quizzes_30d,
        },
        "features": features,
        "security": {
            "failed_logins_24h": failed_logins,
            "active_sessions": active_sessions,
            "sso_enabled": False,
            "last_backup": None,
            "recent_audit": recent_audit,
        },
        "config": {
            "environment": (cfg.get("environment") or {}).get("name") if isinstance(cfg.get("environment"), dict) else None,
            "model_mode": (cfg.get("model_meta") or {}).get("mode") if isinstance(cfg.get("model_meta"), dict) else None,
            "gamification_enabled": bool(gamification_cfg.get("enabled")) if isinstance(gamification_cfg, dict) else None,
            "daily_question_cap": (gamification_cfg or {}).get("daily_question_cap") if isinstance(gamification_cfg, dict) else None,
            "xp_base": (gamification_cfg or {}).get("xp_base") if isinstance(gamification_cfg, dict) else None,
        },
    }


@APP.get("/api/schools")
def list_schools(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Superadmin only")
    return {"schools": store.get("schools") or []}


@APP.post("/api/schools")
def create_school(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Superadmin only")
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="School name is required")
    plan_level = _normalize_school_plan(body.get("plan_level") or body.get("planLevel") or "school")
    school = {
        "id": new_id("sch"),
        "name": name,
        "status": "active",
        "plan_level": plan_level,
        "createdAt": iso_utc_now(),
        "updatedAt": iso_utc_now(),
    }

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "insert_school"):
        try:
            getattr(STORE, "insert_school")(school)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create school", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to create school (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="school_created", details={"school_id": school.get("id")})
        return {"school": school}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("schools", []).append(school)
        data["_created_school"] = school
        return data

    STORE.update(_apply)
    created = STORE.load().pop("_created_school", None)
    STORE.audit(actor=user.get("id"), action="school_created", details={"school_id": created.get("id") if created else None})
    return {"school": created}


@APP.delete("/api/schools/{school_id}")
def delete_school(school_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Superadmin only")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_school"):
        try:
            getattr(STORE, "delete_school")(school_id)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to delete school", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to delete school (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="school_deleted", details={"school_id": school_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        schools = data.get("schools") or []
        if not any(str(s.get("id") or "") == str(school_id) for s in schools):
            raise HTTPException(status_code=404, detail="School not found")
        data["schools"] = [s for s in schools if str(s.get("id") or "") != str(school_id)]
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="school_deleted", details={"school_id": school_id})
    return {"ok": True}


@APP.put("/api/schools/{school_id}")
def update_school(school_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Superadmin only")

    admin_id_provided = "admin_id" in body or "adminId" in body
    admin_id = None
    plan_level = None
    if "plan_level" in body or "planLevel" in body:
        plan_level = _normalize_school_plan(body.get("plan_level") or body.get("planLevel") or "school")
    if admin_id_provided:
        admin_id = body.get("admin_id") or body.get("adminId")
        admin_id = str(admin_id).strip() if admin_id else None
        if admin_id:
            # Verify the admin user exists and has 'admin' role
            users = store.get("users") or []
            admin_user = next((u for u in users if str(u.get("id") or "") == admin_id), None)
            if not admin_user:
                raise HTTPException(status_code=400, detail="Admin user not found")
            if str(admin_user.get("role") or "").lower() != "admin":
                raise HTTPException(status_code=400, detail="User must have admin role to be assigned as school admin")
            # Check if this admin is already assigned to another school
            schools = store.get("schools") or []
            for s in schools:
                if str(s.get("id") or "") != str(school_id) and str(s.get("admin_id") or s.get("adminId") or "") == admin_id:
                    raise HTTPException(status_code=400, detail="This admin is already assigned to another school")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_school"):
        try:
            # Get the current school to find previous admin if any
            schools = store.get("schools") or []
            current_school = next((s for s in schools if str(s.get("id") or "") == str(school_id)), None)
            previous_admin_id = str(current_school.get("admin_id") or current_school.get("adminId") or "").strip() if current_school else None
            previous_plan = _normalize_school_plan(current_school.get("plan_level") or current_school.get("planLevel")) if current_school else "school"

            patch: Dict[str, Any] = {}
            if admin_id_provided:
                patch["admin_id"] = admin_id
            if plan_level:
                patch["plan_level"] = plan_level
            getattr(STORE, "patch_school")(school_id, patch)
            
            # Clear previous admin's school_id if they're being replaced
            if admin_id_provided and previous_admin_id and previous_admin_id != admin_id and hasattr(STORE, "patch_user"):
                getattr(STORE, "patch_user")(previous_admin_id, {"school_id": None})
            
            # Update the new admin user's school_id to match
            if admin_id_provided and admin_id and hasattr(STORE, "patch_user"):
                getattr(STORE, "patch_user")(admin_id, {"school_id": school_id})
            if plan_level and plan_level != previous_plan and hasattr(STORE, "patch_user"):
                store_snapshot = STORE.load()
                for u in (store_snapshot.get("users") or []):
                    if _user_school_id(u) != str(school_id):
                        continue
                    if str(u.get("role") or "").lower() == "superadmin":
                        continue
                    getattr(STORE, "patch_user")(str(u.get("id") or ""), {"plan_level": plan_level})
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to update school", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to update school (storage temporarily unavailable)")
        STORE.audit(
            actor=user.get("id"),
            action="school_updated",
            details={"school_id": school_id, "admin_id": admin_id, "plan_level": plan_level},
        )
        # Reload and return updated school
        store = STORE.load()
        schools = store.get("schools") or []
        updated = next((s for s in schools if str(s.get("id") or "") == str(school_id)), None)
        return {"school": updated}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        schools = data.get("schools") or []
        found = False
        previous_admin_id = None
        previous_plan = None
        
        for idx, s in enumerate(schools):
            if str(s.get("id") or "") == str(school_id):
                previous_admin_id = str(s.get("admin_id") or s.get("adminId") or "").strip() or None
                s = dict(s)
                if admin_id_provided:
                    s["admin_id"] = admin_id
                    s["adminId"] = admin_id
                if plan_level:
                    previous_plan = _normalize_school_plan(s.get("plan_level") or s.get("planLevel") or "school")
                    s["plan_level"] = plan_level
                s["updatedAt"] = iso_utc_now()
                schools[idx] = s
                data["_updated_school"] = s
                found = True
                break
        if not found:
            raise HTTPException(status_code=404, detail="School not found")
        data["schools"] = schools
        
        # Clear previous admin's school_id if they're being replaced
        if admin_id_provided and previous_admin_id and previous_admin_id != admin_id:
            users = data.get("users") or []
            for idx, u in enumerate(users):
                if str(u.get("id") or "") == previous_admin_id:
                    u = dict(u)
                    u["school_id"] = None
                    u["schoolId"] = None
                    users[idx] = u
                    break
            data["users"] = users
        
        # Update the new admin user's school_id to match
        if admin_id_provided and admin_id:
            users = data.get("users") or []
            for idx, u in enumerate(users):
                if str(u.get("id") or "") == admin_id:
                    u = dict(u)
                    u["school_id"] = school_id
                    u["schoolId"] = school_id
                    users[idx] = u
                    break
            data["users"] = users

        if plan_level and plan_level != previous_plan:
            users = data.get("users") or []
            for idx, u in enumerate(users):
                if _user_school_id(u) != str(school_id):
                    continue
                if str(u.get("role") or "").lower() == "superadmin":
                    continue
                u = dict(u)
                u["plan_level"] = plan_level
                users[idx] = u
            data["users"] = users
        
        return data

    STORE.update(_apply)
    updated = STORE.load().pop("_updated_school", None)
    STORE.audit(actor=user.get("id"), action="school_updated", details={"school_id": school_id, "admin_id": admin_id})
    return {"school": updated}


@APP.get("/api/classes")
def list_classes(
    school_id: Optional[str] = Query(default=None),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_user(store, session)
    role = str(user.get("role") or "").strip().lower()
    classes = store.get("classes") or []
    actor_school_id = _user_school_id(user)

    if role == "teacher":
        classes = [c for c in classes if str(user.get("id") or "") in (c.get("teachers") or [])]
        if actor_school_id:
            classes = [c for c in classes if (c.get("school_id") or c.get("schoolId")) == actor_school_id]
        return {"classes": classes}

    if role == "admin" and not _is_superadmin(user):
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        classes = [c for c in classes if (c.get("school_id") or c.get("schoolId")) == actor_school_id]
        return {"classes": classes}

    if role == "superadmin":
        if school_id:
            classes = [c for c in classes if str(c.get("school_id") or c.get("schoolId") or "") == str(school_id)]
        return {"classes": classes}

    raise HTTPException(status_code=403, detail="Forbidden")


@APP.post("/api/classes")
def create_class(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")
    name = str(body.get("name") or "New Class").strip()
    actor_school_id = _user_school_id(actor)
    if not _is_superadmin(actor):
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        school_id = actor_school_id
    else:
        school_id = str(body.get("school_id") or body.get("schoolId") or "").strip() or None
        if not school_id:
            raise HTTPException(status_code=400, detail="school_id is required")

    # Supabase backend: avoid STORE.update() full rewrites; do a lightweight insert.
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "insert_class"):
        cls = {
            "id": new_id("cls"),
            "name": name,
            "school_id": school_id,
            "teachers": [],
            "students": [],
            "createdAt": iso_utc_now(),
        }
        try:
            getattr(STORE, "insert_class")(cls)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create class", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to create class (storage temporarily unavailable)")
        STORE.audit(actor=actor.get("id"), action="class_created", details={"class_id": cls.get("id")})
        return {"class": cls}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        cls = {
            "id": new_id("cls"),
            "name": name,
            "school_id": school_id,
            "teachers": [],
            "students": [],
            "createdAt": iso_utc_now(),
        }
        data.setdefault("classes", []).append(cls)
        data["_created_class"] = cls
        return data

    STORE.update(_apply)
    created = STORE.load().pop("_created_class", None)
    STORE.audit(actor=actor.get("id"), action="class_created", details={"class_id": created.get("id") if created else None})
    return {"class": created}


@APP.delete("/api/classes/{class_id}")
def delete_class(class_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")
    if not _is_superadmin(actor):
        actor_school_id = _user_school_id(actor)
        cls = next((c for c in (store.get("classes") or []) if str(c.get("id") or "") == str(class_id)), None)
        if not cls or (cls.get("school_id") or cls.get("schoolId")) != actor_school_id:
            raise HTTPException(status_code=403, detail="Forbidden")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_class"):
        try:
            getattr(STORE, "delete_class")(class_id)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to delete class", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to delete class (storage temporarily unavailable)")
        STORE.audit(actor=actor.get("id"), action="class_deleted", details={"class_id": class_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data["classes"] = [c for c in data.get("classes", []) if c.get("id") != class_id]
        data["assignments"] = [a for a in data.get("assignments", []) if a.get("class_id") != class_id]
        return data

    STORE.update(_apply)
    STORE.audit(actor=actor.get("id"), action="class_deleted", details={"class_id": class_id})
    return {"ok": True}


@APP.post("/api/classes/{action}")
def mutate_class(action: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    actor = _require_user(store, session)
    if not _is_admin_or_superadmin(actor):
        raise HTTPException(status_code=403, detail="Admin only")

    if action not in {"assign-teacher", "remove-teacher", "assign-student", "remove-student"}:
        raise HTTPException(status_code=404, detail="Unknown class action")
    class_id = str(body.get("class_id") or "")
    teacher_id = str(body.get("teacher_id") or "")
    student_id = str(body.get("student_id") or "")
    cls = next((c for c in (store.get("classes") or []) if str(c.get("id") or "") == class_id), None)
    if not cls:
        raise HTTPException(status_code=404, detail="Class not found")
    class_school_id = str(cls.get("school_id") or cls.get("schoolId") or "").strip() or None
    if not _is_superadmin(actor):
        actor_school_id = _user_school_id(actor)
        if not actor_school_id or class_school_id != actor_school_id:
            raise HTTPException(status_code=403, detail="Forbidden")

    if action in {"assign-teacher", "remove-teacher"} and teacher_id:
        teacher = next((u for u in (store.get("users") or []) if str(u.get("id") or "") == teacher_id), None)
        if not teacher or str(teacher.get("role") or "") != "teacher":
            raise HTTPException(status_code=400, detail="Teacher not found")
        if not _has_school_access(teacher):
            raise HTTPException(status_code=403, detail="Teacher must belong to a school plan")
        if class_school_id and _user_school_id(teacher) != class_school_id:
            raise HTTPException(status_code=403, detail="Teacher must belong to the same school as the class")

    if action in {"assign-student", "remove-student"} and student_id:
        student = next((u for u in (store.get("users") or []) if str(u.get("id") or "") == student_id), None)
        if not student or str(student.get("role") or "") != "student":
            raise HTTPException(status_code=400, detail="Student not found")
        if not _has_school_access(student):
            raise HTTPException(status_code=403, detail="Student must belong to a school plan")
        if class_school_id and _user_school_id(student) != class_school_id:
            raise HTTPException(status_code=403, detail="Student must belong to the same school as the class")

    if getattr(STORE, "backend_kind", "") == "supabase":
        try:
            if action == "assign-teacher" and teacher_id and hasattr(STORE, "add_class_teacher"):
                getattr(STORE, "add_class_teacher")(class_id=class_id, user_id=teacher_id)
            elif action == "remove-teacher" and teacher_id and hasattr(STORE, "remove_class_teacher"):
                getattr(STORE, "remove_class_teacher")(class_id=class_id, user_id=teacher_id)
            elif action == "assign-student" and student_id and hasattr(STORE, "add_class_student"):
                getattr(STORE, "add_class_student")(class_id=class_id, user_id=student_id)
            elif action == "remove-student" and student_id and hasattr(STORE, "remove_class_student"):
                getattr(STORE, "remove_class_student")(class_id=class_id, user_id=student_id)
            else:
                pass
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to mutate class", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to update class (storage temporarily unavailable)")
        STORE.audit(actor=actor.get("id"), action=f"class_{action}", details={"class_id": class_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        classes = data.get("classes", [])
        for idx, c in enumerate(classes):
            if c.get("id") != class_id:
                continue
            c = dict(c)
            if action == "assign-teacher" and teacher_id:
                c["teachers"] = sorted(set([*(c.get("teachers") or []), teacher_id]))
            if action == "remove-teacher" and teacher_id:
                c["teachers"] = [t for t in (c.get("teachers") or []) if t != teacher_id]
            if action == "assign-student" and student_id:
                c["students"] = sorted(set([*(c.get("students") or []), student_id]))
            if action == "remove-student" and student_id:
                c["students"] = [s for s in (c.get("students") or []) if s != student_id]
            classes[idx] = c
            data["classes"] = classes
            return data
        raise HTTPException(status_code=404, detail="Class not found")

    STORE.update(_apply)
    STORE.audit(actor=actor.get("id"), action=f"class_{action}", details={"class_id": class_id})
    return {"ok": True}


@APP.get("/api/classes/health")
def classes_health(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    role = str(user.get("role") or "").strip().lower()
    classes = store.get("classes") or []
    if role == "teacher":
        teacher_id = str(user.get("id") or "")
        classes = [c for c in classes if teacher_id in (c.get("teachers") or [])]
    elif role == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        classes = [c for c in classes if (c.get("school_id") or c.get("schoolId")) == actor_school_id]
    elif role not in {"admin", "superadmin", "teacher"}:
        return {"classes": {}}

    student_ids: set[str] = set()
    for c in classes or []:
        for sid in c.get("students") or []:
            sid_s = str(sid).strip()
            if sid_s:
                student_ids.add(sid_s)

    users_by_id = {str(u.get("id") or ""): u for u in (store.get("users") or []) if isinstance(u, dict)}
    created_at_by_student_id: Dict[str, Optional[str]] = {}
    for sid in student_ids:
        u = users_by_id.get(sid) or {}
        created_at_by_student_id[sid] = str(u.get("createdAt") or u.get("created_at") or "") or None

    signals_by_student_id = _compute_student_signals(
        store,
        student_ids=student_ids,
        created_at_by_student_id=created_at_by_student_id,
    )

    out: Dict[str, Any] = {}
    for c in classes or []:
        cid = c.get("id")
        mastery_vals: List[float] = []
        at_risk = 0
        last_active_at: Optional[str] = None
        last_dt: Optional[datetime] = None
        for sid in c.get("students") or []:
            sid_s = str(sid)
            sig = signals_by_student_id.get(sid_s) or {}
            overall = sig.get("overall")
            if isinstance(overall, (int, float)):
                mastery_vals.append(float(overall))
            risk = sig.get("risk") if isinstance(sig.get("risk"), dict) else None
            if risk and str(risk.get("label") or "") == "high":
                at_risk += 1

            dt = _parse_dt(sig.get("last_active_at"))
            if dt:
                dt_utc = dt.astimezone(timezone.utc)
                if last_dt is None or dt_utc > last_dt:
                    last_dt = dt_utc
                    last_active_at = dt_utc.isoformat().replace("+00:00", "Z")
        avg_mastery = round(sum(mastery_vals) / len(mastery_vals), 1) if mastery_vals else None
        struggling_percent = int(round((at_risk / max(1, len(c.get("students") or []))) * 100))
        out[cid] = {
            "name": c.get("name"),
            "students": len(c.get("students") or []),
            "avg_mastery": avg_mastery,
            "struggling_percent": struggling_percent,
            "last_activity_at": last_active_at,
        }
    return {"classes": out}


@APP.get("/api/classes/{class_id}/analytics")
def class_analytics(class_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    role = str(user.get("role") or "").strip().lower()
    cls = next((c for c in store.get("classes", []) if c.get("id") == class_id), None)
    if not cls:
        raise HTTPException(status_code=404, detail="Class not found")
    if role == "teacher":
        teacher_id = str(user.get("id") or "")
        if teacher_id not in (cls.get("teachers") or []):
            raise HTTPException(status_code=403, detail="Teacher not assigned to this class")
    elif role == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        if (cls.get("school_id") or cls.get("schoolId")) != actor_school_id:
            raise HTTPException(status_code=403, detail="Forbidden")
    elif role not in {"admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Forbidden")
    student_ids = {str(sid).strip() for sid in (cls.get("students") or []) if str(sid or "").strip()}
    users_by_id = {str(u.get("id") or ""): u for u in (store.get("users") or []) if isinstance(u, dict)}
    created_at_by_student_id: Dict[str, Optional[str]] = {}
    for sid in student_ids:
        u = users_by_id.get(sid) or {}
        created_at_by_student_id[sid] = str(u.get("createdAt") or u.get("created_at") or "") or None

    signals_by_student_id = _compute_student_signals(
        store,
        student_ids=student_ids,
        created_at_by_student_id=created_at_by_student_id,
    )

    mastery_vals: List[float] = []
    for sid in student_ids:
        overall = (signals_by_student_id.get(sid) or {}).get("overall")
        if isinstance(overall, (int, float)):
            mastery_vals.append(float(overall))
    avg_mastery = round(sum(mastery_vals) / len(mastery_vals), 1) if mastery_vals else None
    return {
        "class": {"id": class_id, "name": cls.get("name")},
        "analytics": {"mastery_trend": [{"date": iso_utc_now(), "avg_mastery": avg_mastery}]},
    }


@APP.get("/api/courses")
def list_courses(session: Optional[str] = Depends(_session_token)):
    """List all courses for the authenticated user."""
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "list_courses"):
        user = _require_user({"users": []}, session)
        user_id = str(user.get("id") or "")
        _require_full_bot_access(user)
        courses = STORE.list_courses(user_id)
        return {"courses": courses}

    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    _require_full_bot_access(user)
    
    if hasattr(STORE, "list_courses"):
        courses = STORE.list_courses(user_id)
        return {"courses": courses}
    
    # Fallback for non-Supabase stores (not implemented in JSON store)
    return {"courses": []}


@APP.post("/api/courses")
def create_course(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """Create a new course."""
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_course"):
        user = _require_user({"users": []}, session)
        user_id = str(user.get("id") or "")
        _require_full_bot_access(user)
        name = str(body.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Course name is required")
        if len(name) > 200:
            raise HTTPException(status_code=400, detail="Course name must be at most 200 characters")
        course = STORE.create_course(user_id, name)
        STORE.audit(actor=user_id, action="course_created", details={"course_id": course.get("id"), "name": name})
        return {"course": course}

    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    _require_full_bot_access(user)
    
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Course name is required")
    if len(name) > 200:
        raise HTTPException(status_code=400, detail="Course name must be at most 200 characters")
    
    if hasattr(STORE, "create_course"):
        course = STORE.create_course(user_id, name)
        STORE.audit(actor=user_id, action="course_created", details={"course_id": course.get("id"), "name": name})
        return {"course": course}
    
    # Fallback for non-Supabase stores (not implemented in JSON store)
    raise HTTPException(status_code=501, detail="Course feature not available with current storage backend")


@APP.put("/api/courses/{course_id}")
def update_course(course_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """Update a course name."""
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "update_course"):
        user = _require_user({"users": []}, session)
        user_id = str(user.get("id") or "")
        _require_full_bot_access(user)
        name = str(body.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Course name is required")
        if len(name) > 200:
            raise HTTPException(status_code=400, detail="Course name must be at most 200 characters")
        course = STORE.update_course(course_id, user_id, name)
        STORE.audit(actor=user_id, action="course_updated", details={"course_id": course_id, "name": name})
        return {"course": course}

    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    _require_full_bot_access(user)
    
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Course name is required")
    if len(name) > 200:
        raise HTTPException(status_code=400, detail="Course name must be at most 200 characters")
    
    if hasattr(STORE, "update_course"):
        course = STORE.update_course(course_id, user_id, name)
        STORE.audit(actor=user_id, action="course_updated", details={"course_id": course_id, "name": name})
        return {"course": course}
    
    raise HTTPException(status_code=501, detail="Course feature not available with current storage backend")


@APP.delete("/api/courses/{course_id}")
def delete_course(course_id: str, session: Optional[str] = Depends(_session_token)):
    """Delete a course and optionally its quizzes."""
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_course"):
        user = _require_user({"users": []}, session)
        user_id = str(user.get("id") or "")
        _require_full_bot_access(user)
        STORE.delete_course(course_id, user_id)
        STORE.audit(actor=user_id, action="course_deleted", details={"course_id": course_id})
        return {"success": True}

    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    _require_full_bot_access(user)
    
    if hasattr(STORE, "delete_course"):
        STORE.delete_course(course_id, user_id)
        STORE.audit(actor=user_id, action="course_deleted", details={"course_id": course_id})
        return {"success": True}
    
    raise HTTPException(status_code=501, detail="Course feature not available with current storage backend")


@APP.get("/api/courses/{course_id}/quizzes")
def list_course_quizzes(course_id: str, session: Optional[str] = Depends(_session_token)):
    """List all quizzes in a course."""
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "list_course_quizzes"):
        user = _require_user({"users": []}, session)
        user_id = str(user.get("id") or "")
        _require_full_bot_access(user)
        quizzes = STORE.list_course_quizzes(course_id, user_id)
        return {"tests": quizzes}

    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    _require_full_bot_access(user)
    
    if hasattr(STORE, "list_course_quizzes"):
        quizzes = STORE.list_course_quizzes(course_id, user_id)
        return {"tests": quizzes}
    
    # Fallback: filter tests by course_id
    tests = store.get("tests") or []
    visible = [t for t in tests if t.get("ownerId") == user_id and t.get("courseId") == course_id]
    return {"tests": visible}


@APP.get("/api/tests")
def list_tests(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    role = user.get("role")
    tests = store.get("tests") or []
    if _is_admin_or_superadmin(user):
        if role == "admin" and not _is_superadmin(user):
            actor_school_id = _user_school_id(user)
            if not actor_school_id:
                raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
            users_by_id = {str(u.get("id") or ""): u for u in (store.get("users") or []) if isinstance(u, dict)}
            visible = [
                t
                for t in tests
                if _user_school_id(users_by_id.get(str(t.get("ownerId") or "")) or {}) == actor_school_id
            ]
        else:
            visible = tests
    elif role == "teacher":
        visible = [t for t in tests if t.get("ownerId") == user.get("id")]
    else:
        # Students typically only see their own practice tests in this endpoint.
        visible = [t for t in tests if t.get("ownerId") == user.get("id") and t.get("kind") == "practice"]
    return {"tests": visible}


@APP.get("/api/tests/my-tests")
def my_tests(session: Optional[str] = Depends(_session_token)):
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "list_user_tests"):
        user = _require_user({"users": []}, session)
        tests = getattr(STORE, "list_user_tests")(str(user.get("id") or ""))
        return {"tests": tests}

    store = STORE.load()
    user = _require_user(store, session)
    tests = [t for t in (store.get("tests") or []) if t.get("ownerId") == user.get("id")]
    return {"tests": tests}


def _test_update(test_id: str, patch: Dict[str, Any]) -> None:
    # SupabaseStore.update() rewrites many tables; for high-frequency pipeline updates
    # (logs/progress) this can stall the API. Prefer a lightweight per-test patch.
    if hasattr(STORE, "patch_test"):
        try:
            getattr(STORE, "patch_test")(test_id, patch)
            return
        except Exception:
            # Fall back to legacy store update.
            if getattr(STORE, "backend_kind", "") == "supabase":
                return
            pass

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        tests = data.get("tests") or []
        for idx, t in enumerate(tests):
            if t.get("id") != test_id:
                continue
            updated = dict(t)
            updated.update(patch)
            tests[idx] = updated
            data["tests"] = tests
            return data
        return data

    STORE.update(_apply)


@APP.post("/api/tests")
def create_test(body: Dict[str, Any], background: BackgroundTasks, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)

    # For deploys using the background worker queue we must not accept a per-request API key
    # because it would need to be stored/replayed across processes. Require server env key.
    api_key = str(body.get("apiKey") or body.get("api_key") or "").strip()
    server_api_key = str(os.environ.get("CEREBRAS_API_KEY") or "").strip()
    use_worker = _env_bool("EFAIX_USE_WORKER", default=(getattr(STORE, "backend_kind", "") == "supabase"))
    if use_worker and not server_api_key:
        raise HTTPException(status_code=400, detail="Server is missing CEREBRAS_API_KEY (required for background worker mode)")
    if not use_worker and not api_key and not server_api_key:
        raise HTTPException(status_code=400, detail="Missing API key (or set CEREBRAS_API_KEY on the server)")

    files_list = body.get("files") if isinstance(body.get("files"), list) else []
    has_files = bool(body.get("pdfBase64")) or bool(files_list)
    if not has_files:
        raise HTTPException(status_code=400, detail="Missing course file(s)")
    
    # Validate file count limit
    MAX_FILES = 10
    if len(files_list) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Maximum {MAX_FILES} files allowed")

    title = str(body.get("title") or "Untitled Test")
    question_limit = int(body.get("questionLimit") or body.get("limit") or 10)
    model = str(body.get("model") or "qwen-3-32b")
    kind = str(body.get("kind") or "practice")
    comment = str(body.get("comment") or "")
    quiz_language = body.get("quizLanguage") or body.get("quiz_language")
    question_type = _normalize_question_type(body.get("questionType") or body.get("question_type"))
    mcq_ratio = _normalize_mcq_ratio(body.get("mcqRatio") or body.get("mcq_ratio"))
    question_type, mcq_ratio = _resolve_question_mix(question_type, mcq_ratio)
    duration_minutes = _extract_duration_minutes(body)
    payload = dict(body)
    payload["questionType"] = question_type
    payload["mcqRatio"] = mcq_ratio
    if not payload.get("apiKey") and not payload.get("api_key") and server_api_key:
        payload["apiKey"] = server_api_key

    plan_level = _user_plan_level(user)
    if kind != "practice" and not _is_school_plan(plan_level) and user.get("role") != "superadmin":
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    if kind == "practice" and plan_level == "free":
        _enforce_daily_limit(
            user=user,
            count_field="practice_daily_count",
            reset_field="practice_daily_reset",
            limit=2,
            error_message="Free plan is limited to 2 practice generations per day",
        )

    # Extract optional course_id
    course_id = body.get("courseId") or body.get("course_id") or None
    
    test_id = new_id("tst")
    job_id = new_id("job")
    job_dir = STORE.jobs_dir / job_id

    test = {
        "id": test_id,
        "jobId": job_id,
        "title": title,
        "kind": kind,
        "status": "processing",
        "questionLimit": question_limit,
        "questionType": question_type,
        "mcqRatio": mcq_ratio,
        "createdAt": iso_utc_now(),
        "ownerId": user.get("id"),
        "courseId": course_id,
        "ownerName": user.get("fullName") or user.get("email"),
        "comment": comment,
        "model": model,
        "quizLanguage": str(quiz_language).lower().strip() if quiz_language else None,
        "durationMinutes": duration_minutes,
        "quality": None,
        "error": None,
        "paths": None,
    }

    # Write the test row without rewriting unrelated tables when running on Supabase.
    if hasattr(STORE, "insert_test"):
        try:
            getattr(STORE, "insert_test")(test)
        except Exception as exc:
            # Supabase store should never fall back to legacy load()->save() rewrites; fail fast instead.
            if getattr(STORE, "backend_kind", "") == "supabase":
                logging.getLogger("EFAIX").error("Failed to insert test into Supabase", exc_info=exc)
                raise HTTPException(status_code=503, detail="Failed to create test (storage temporarily unavailable)")

            def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
                data.setdefault("tests", []).append(test)
                return data

            STORE.update(_apply)
    else:
        def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
            data.setdefault("tests", []).append(test)
            return data
        STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="test_created", details={"test_id": test_id, "kind": kind})

    # Persist course file references immediately so Retry can reuse uploads even if generation fails early.
    # (For older flows, these refs may be the only durable link to the original course materials.)
    source_uris: List[str] = []
    source_names: List[str] = []
    bucket_default = str(os.environ.get("EFAIX_STORAGE_BUCKET") or "EFAIX-artifacts").strip()
    for item in files_list:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or item.get("filename") or "upload.bin")
        sb_uri_val = str(item.get("sb_uri") or item.get("uri") or item.get("sbUri") or "").strip()
        key = str(item.get("key") or item.get("object_key") or "").strip()
        bucket = str(item.get("bucket") or item.get("bucket_id") or item.get("bucketId") or bucket_default).strip()
        if sb_uri_val and sb_uri_val.startswith("sb://"):
            try:
                parse_sb_uri(sb_uri_val)
            except Exception:
                continue
            source_uris.append(sb_uri_val)
            source_names.append(name)
            continue
        if key:
            source_uris.append(f"sb://{bucket}/{key.lstrip('/')}")
            source_names.append(name)

    if source_uris:
        test["sourceFiles"] = source_uris
        test["sourceFileNames"] = source_names
        _test_update(test_id, {"sourceFiles": source_uris, "sourceFileNames": source_names})

    if use_worker and hasattr(STORE, "enqueue_generation_job"):
        job_files: List[Dict[str, Any]] = []
        for item in files_list:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or item.get("filename") or "upload.bin")
            bucket = str(item.get("bucket") or item.get("bucket_id") or bucket_default).strip()
            key = str(item.get("key") or item.get("object_key") or "").strip()
            sb_uri = str(item.get("sb_uri") or item.get("uri") or "").strip()
            if sb_uri and sb_uri.startswith("sb://"):
                # Store as bucket/key for worker downloads.
                try:
                    bkt, obj_key = parse_sb_uri(sb_uri)
                    job_files.append({"bucket": bkt, "key": obj_key, "name": name})
                except Exception:
                    continue
            elif key:
                job_files.append({"bucket": bucket, "key": key, "name": name})

        # Backward compatibility: if the client still posts base64 files, upload them to Supabase Storage
        # so the separate worker service can access them.
        if not job_files and STORAGE is not None:
            owner_id = str(user.get("id") or "").strip()
            prefix = f"courses/{owner_id}/{job_id}".strip("/")

            def _content_type_for(filename: str) -> str:
                low = filename.lower()
                if low.endswith(".pdf"):
                    return "application/pdf"
                if low.endswith(".pptx"):
                    return "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                if low.endswith(".docx"):
                    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                return "application/octet-stream"

            max_bytes = int(float(os.environ.get("EFAIX_MAX_UPLOAD_BYTES") or 10_000_000))
            candidates: List[Dict[str, str]] = []
            for item in files_list:
                if not isinstance(item, dict):
                    continue
                b64 = str(item.get("base64") or "").strip()
                if not b64:
                    continue
                candidates.append({"name": str(item.get("name") or "upload.bin"), "base64": b64})
            pdf_b64 = str(body.get("pdfBase64") or "").strip()
            if pdf_b64:
                candidates.append({"name": str(body.get("pdfName") or "course.pdf"), "base64": pdf_b64})

            for c in candidates:
                try:
                    raw = base64.b64decode(c["base64"], validate=True)
                except Exception:
                    continue
                if len(raw) > max_bytes:
                    raise HTTPException(status_code=413, detail="Uploaded course file is too large. Please upload via Supabase Storage.")
                safe_name = str(c["name"]).replace("/", "_").replace("\\", "_")
                sb = STORAGE.upload_bytes(key=f"{prefix}/{safe_name}", data=raw, content_type=_content_type_for(safe_name))
                bkt, obj_key = parse_sb_uri(sb)
                job_files.append({"bucket": bkt, "key": obj_key, "name": c["name"]})

        # If we had to upload base64 content above, ensure we still persist durable course refs for Retry.
        if job_files and not source_uris:
            source_uris = [f"sb://{str(f.get('bucket') or '').strip()}/{str(f.get('key') or '').lstrip('/')}" for f in job_files if f.get("bucket") and f.get("key")]
            source_names = [str(f.get("name") or "upload.bin") for f in job_files if f.get("bucket") and f.get("key")]
            if source_uris:
                test["sourceFiles"] = source_uris
                test["sourceFileNames"] = source_names
                _test_update(test_id, {"sourceFiles": source_uris, "sourceFileNames": source_names})

        if not job_files:
            raise HTTPException(
                status_code=400,
                detail="Missing course file references. Upload files via Supabase Storage (recommended) or provide pdfBase64/files.base64 when storage is configured.",
            )

        queue_id = new_id("gen")
        raw_bank = body.get("rawBankQuestions") or body.get("raw_bank_questions")
        raw_bank = int(raw_bank) if raw_bank is not None else _default_raw_bank_questions(question_limit=question_limit, kind=kind)
        raw_bank = max(raw_bank, int(question_limit or 1), 20 if str(kind).strip().lower() == "practice" else 60)
        params = {
            "kind": kind,
            "model": model,
            "include_difficulty": bool(body.get("includeDifficulty", True)),
            "quiz_language": str(quiz_language).strip().lower() if quiz_language else None,
            "question_limit": question_limit,
            "raw_bank_questions": raw_bank,
            "question_review_max": body.get("questionReviewMax") or body.get("question_review_max"),
            "duration_minutes": duration_minutes,
            "question_type": question_type,
            "mcq_ratio": mcq_ratio,
        }

        # Basic backpressure: limit queued/running jobs per user.
        if hasattr(STORE, "count_active_generation_jobs"):
            try:
                active = getattr(STORE, "count_active_generation_jobs")(owner_id=str(user.get("id") or ""))
                if int(active) >= 3:
                    raise HTTPException(status_code=429, detail="Too many generation jobs in progress. Please wait and retry.")
            except HTTPException:
                raise
            except Exception:
                pass

        try:
            getattr(STORE, "enqueue_generation_job")(
                queue_id=queue_id,
                test_id=test_id,
                job_id=job_id,
                owner_id=str(user.get("id") or ""),
                params=params,
                files=job_files,
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to enqueue generation job", exc_info=exc)
            if _env_bool("EFAIX_WORKER_FALLBACK", default=True):
                try:
                    submit_generation_job(
                        job_id=job_id,
                        job_dir=job_dir,
                        payload=payload,
                        test_id=test_id,
                        on_update=_test_update,
                    )
                except Exception as fallback_exc:
                    logging.getLogger("EFAIX").error("Fallback generation failed", exc_info=fallback_exc)
                    _test_update(test_id, {"status": "failed", "error": "Failed to start quiz generation job"})
                    raise HTTPException(status_code=503, detail="Failed to start quiz generation (please retry)")
                return {"test": test, "fallback": True}
            _test_update(test_id, {"status": "failed", "error": "Failed to start quiz generation job"})
            raise HTTPException(status_code=503, detail="Failed to start quiz generation (please retry)")
        # If the request still sent base64, the worker can fall back to existing uploads via job_dir.
        # We intentionally avoid storing that base64 into the DB to keep the API lightweight.
    else:
        submit_generation_job(job_id=job_id, job_dir=job_dir, payload=payload, test_id=test_id, on_update=_test_update)

    return {"test": test}


@APP.post("/api/uploads/course-files")
async def upload_course_files(
    files: List[UploadFile] = File(...),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_user(store, session)
    if STORAGE is None:
        raise HTTPException(status_code=500, detail="Storage not configured")

    max_files = int(os.environ.get("EFAIX_MAX_UPLOAD_FILES") or 10)
    if len(files) > max_files:
        raise HTTPException(status_code=400, detail=f"Maximum {max_files} files allowed")
    max_bytes = int(float(os.environ.get("EFAIX_MAX_UPLOAD_BYTES") or 10_000_000))

    owner_id = str(user.get("id") or "").strip()
    if not owner_id:
        raise HTTPException(status_code=400, detail="Missing user id")

    prefix = f"courses/{owner_id}/{new_id('upload')}"
    uploaded: List[Dict[str, Any]] = []
    for upload in files:
        filename = str(upload.filename or "file")
        content_type = str(upload.content_type or "application/octet-stream")
        content = await upload.read()
        if not content:
            continue
        if len(content) > max_bytes:
            raise HTTPException(status_code=413, detail="Uploaded file is too large")
        safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", filename)
        key = f"{prefix}/{safe_name}"
        sb_uri = STORAGE.upload_bytes(key=key, data=content, content_type=content_type)
        bucket, obj_key = parse_sb_uri(sb_uri)
        uploaded.append(
            {
                "bucket": bucket,
                "key": obj_key,
                "name": filename,
                "size_bytes": len(content),
                "content_type": content_type,
                "sb_uri": sb_uri,
            }
        )

    if not uploaded:
        raise HTTPException(status_code=400, detail="No files uploaded")
    return {"files": uploaded}


@APP.delete("/api/tests/{test_id}")
def delete_test(test_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    role = user.get("role")
    tests = store.get("tests") or []
    match = next((t for t in tests if t.get("id") == test_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Test not found")
    if not _is_admin_or_superadmin(user) and match.get("ownerId") != user.get("id"):
        raise HTTPException(status_code=403, detail="Forbidden")
    if role == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        owner_school_id = _school_id_for_user(store, str(match.get("ownerId") or ""))
        if owner_school_id != actor_school_id:
            raise HTTPException(status_code=403, detail="Cannot delete tests outside your school")

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_test"):
        try:
            getattr(STORE, "delete_test")(test_id)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to delete test", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to delete test (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="test_deleted", details={"test_id": test_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data["tests"] = [t for t in (data.get("tests") or []) if t.get("id") != test_id]
        data["assignments"] = [a for a in (data.get("assignments") or []) if a.get("test_id") != test_id]
        data["quiz_sessions"] = [s for s in (data.get("quiz_sessions") or []) if s.get("test_id") != test_id]
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="test_deleted", details={"test_id": test_id})
    return {"ok": True}


@APP.get("/api/tests/{test_id}/assigned-classes")
def test_assigned_classes(test_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _has_school_access(user):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    class_ids = sorted(set([a.get("class_id") for a in (store.get("assignments") or []) if a.get("test_id") == test_id]))
    classes_by_id = {c.get("id"): c for c in (store.get("classes") or [])}
    if user.get("role") == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        class_ids = [
            cid
            for cid in class_ids
            if (classes_by_id.get(cid) or {}).get("school_id") == actor_school_id
        ]
    classes = []
    for cid in class_ids:
        c = classes_by_id.get(cid) or {}
        classes.append({"class_id": cid, "class_name": c.get("name") or "Class", "name": c.get("name") or "Class"})
    return {"classes": classes}


@APP.get("/api/tests/{test_id}/quiz")
def get_quiz(
    test_id: str,
    format: str = Query(default="json"),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    _require_user(store, session)
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    if str(test.get("status") or "").lower().startswith("processing"):
        raise HTTPException(status_code=409, detail="Test is still processing")
    if str(test.get("status") or "").lower().startswith("failed"):
        raise HTTPException(status_code=409, detail=str(test.get("error") or "Test failed"))

    quiz_json_path = (test.get("paths") or {}).get("quiz_json")
    quiz_pdf_path = (test.get("paths") or {}).get("quiz_pdf")

    if format == "pdf":
        if not quiz_pdf_path:
            # Lazy PDF generation: build a PDF only when requested.
            if not quiz_json_path:
                raise HTTPException(status_code=404, detail="Quiz PDF not available")

            from pipeline.config import PYTHON_EXE, SCRIPT_PATHS

            job_id = str(test.get("jobId") or "")
            job_dir = (STORE.jobs_dir / job_id) if job_id else None
            if job_dir is None:
                raise HTTPException(status_code=500, detail="Job directory not available for PDF generation")
            job_dir.mkdir(parents=True, exist_ok=True)

            # Resolve quiz JSON locally (download if stored in Supabase Storage).
            quiz_json_local = job_dir / "quiz.json"
            if str(quiz_json_path).startswith("sb://"):
                if STORAGE is None:
                    raise HTTPException(status_code=500, detail="Supabase Storage not configured on server")
                try:
                    bucket, key = parse_sb_uri(str(quiz_json_path))
                    raw = STORAGE.download_bytes(bucket=bucket, key=key)
                except (ValueError, SupabaseStorageError) as exc:
                    raise HTTPException(status_code=502, detail=f"Failed to load quiz from storage: {exc}") from exc
                quiz_json_local.write_bytes(raw)
            else:
                local_path = Path(str(quiz_json_path))
                if not local_path.exists():
                    raise HTTPException(status_code=404, detail="Quiz JSON file missing (regenerate the quiz)")
                if local_path.resolve() != quiz_json_local.resolve():
                    try:
                        quiz_json_local.write_bytes(local_path.read_bytes())
                    except Exception:
                        quiz_json_local = local_path
                else:
                    quiz_json_local = local_path

            pdf_local = job_dir / "quiz.pdf"
            try:
                import subprocess

                cmd = [
                    PYTHON_EXE,
                    str(SCRIPT_PATHS["quiz_to_pdf"]),
                    "-i",
                    str(quiz_json_local),
                    "-o",
                    str(pdf_local),
                    "--limit",
                    str(int(test.get("questionLimit") or 100)),
                ]
                subprocess.run(cmd, cwd=str(job_dir), capture_output=True, text=True, check=True)
            except subprocess.CalledProcessError as exc:
                msg = (exc.stderr or "").strip() or (exc.stdout or "").strip() or "PDF generation failed"
                raise HTTPException(status_code=500, detail=msg) from exc
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"PDF generation failed: {exc}") from exc

            if not pdf_local.exists():
                raise HTTPException(status_code=500, detail="PDF generation failed (output missing)")

            # Persist the PDF path for future requests (upload to Supabase Storage when configured).
            persisted_pdf: str = str(pdf_local)
            if STORAGE is not None:
                try:
                    persisted_pdf = STORAGE.upload_bytes(
                        key=f"tests/{test_id}/quiz.pdf",
                        data=pdf_local.read_bytes(),
                        content_type="application/pdf",
                    )
                except Exception:
                    persisted_pdf = str(pdf_local)

            def _patch(data: Dict[str, Any]) -> Dict[str, Any]:
                tests = data.get("tests") or []
                for idx, t in enumerate(tests):
                    if t.get("id") != test_id:
                        continue
                    t = dict(t)
                    paths = dict(t.get("paths") or {})
                    paths["quiz_pdf"] = persisted_pdf
                    t["paths"] = paths
                    tests[idx] = t
                    break
                data["tests"] = tests
                return data

            _test_update(test_id, {"paths": {"quiz_pdf": persisted_pdf}})
            quiz_pdf_path = persisted_pdf

        if str(quiz_pdf_path).startswith("sb://"):
            if STORAGE is None:
                raise HTTPException(status_code=500, detail="Supabase Storage not configured on server")
            try:
                bucket, key = parse_sb_uri(str(quiz_pdf_path))
                raw = STORAGE.download_bytes(bucket=bucket, key=key)
            except (ValueError, SupabaseStorageError) as exc:
                raise HTTPException(status_code=502, detail=f"Failed to load PDF from storage: {exc}") from exc
            return Response(
                content=raw,
                media_type="application/pdf",
                headers={"Content-Disposition": f'attachment; filename="{test_id}.pdf"'},
            )
        file_path = Path(str(quiz_pdf_path))
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Quiz PDF file missing (regenerate the quiz)")
        return FileResponse(path=str(file_path), media_type="application/pdf", filename=f"{test_id}.pdf")

    if not quiz_json_path:
        raise HTTPException(status_code=404, detail="Quiz JSON not available")
    if str(quiz_json_path).startswith("sb://"):
        if STORAGE is None:
            raise HTTPException(status_code=500, detail="Supabase Storage not configured on server")
        try:
            bucket, key = parse_sb_uri(str(quiz_json_path))
            raw = STORAGE.download_bytes(bucket=bucket, key=key)
        except (ValueError, SupabaseStorageError) as exc:
            raise HTTPException(status_code=502, detail=f"Failed to load quiz from storage: {exc}") from exc
        return JSONResponse(content=json.loads(raw.decode("utf-8")))
    file_path = Path(str(quiz_json_path))
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Quiz JSON file missing (regenerate the quiz)")
    return JSONResponse(content=json.loads(file_path.read_text(encoding="utf-8")))


@APP.get("/api/tests/{test_id}/mastery-report")
def mastery_report(
    test_id: str,
    student_id: Optional[str] = Query(default=None),
    format: str = Query(default="json"),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_user(store, session)
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")

    sid = student_id or (user.get("id") if user.get("role") == "student" else None)
    if not sid:
        raise HTTPException(status_code=400, detail="student_id is required")

    student = next((u for u in (store.get("users") or []) if u.get("id") == sid), None)
    if user.get("role") == "student" and str(user.get("id") or "") != str(sid):
        raise HTTPException(status_code=403, detail="Forbidden")
    if user.get("role") == "teacher":
        teacher_id = str(user.get("id") or "")
        allowed_students = {
            str(sid)
            for c in (store.get("classes") or [])
            if teacher_id in (c.get("teachers") or [])
            for sid in (c.get("students") or [])
        }
        if str(sid) not in allowed_students:
            raise HTTPException(status_code=403, detail="Teacher not assigned to this student")
    if user.get("role") == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        if _user_school_id(student or {}) != actor_school_id:
            raise HTTPException(status_code=403, detail="Forbidden")
    responses = _responses_for_test(store, test_id=test_id, user_id=sid)
    agg = _aggregate_concept_mastery(responses)
    concept_avg = agg.get("concept_avg") or {}
    concept_incorrect = agg.get("incorrect") or {}
    sorted_concepts = sorted(concept_avg.items(), key=lambda kv: kv[1])

    # Compute richer per-concept stats (attempts/correct/incorrect/accuracy).
    per_concept: Dict[str, Dict[str, Any]] = {}
    last_dt: Optional[datetime] = None
    for item in responses:
        evaluation = item.get("evaluation") or {}
        mastery = item.get("mastery") or {}
        metrics = evaluation.get("metrics") or {}
        concept = _concept_from_position(str(evaluation.get("position") or ""))
        entry = per_concept.setdefault(concept, {"attempts": 0, "correct": 0, "incorrect": 0, "mastery_sum": 0.0, "mastery_n": 0})
        entry["attempts"] += 1
        if metrics.get("is_correct") is True:
            entry["correct"] += 1
        elif metrics.get("is_correct") is False:
            entry["incorrect"] += 1
        score = mastery.get("mastery_score")
        if isinstance(score, (int, float)):
            entry["mastery_sum"] += float(score)
            entry["mastery_n"] += 1
        ts = str(item.get("ts") or "").strip()
        if ts:
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(timezone.utc)
                if last_dt is None or dt > last_dt:
                    last_dt = dt
            except Exception:
                pass

    strengths = [name for name, score in sorted_concepts[-4:] if score >= 70]
    weaknesses = [name for name, score in sorted_concepts[:4] if score < 65]

    correct = 0
    for item in responses:
        metrics = (item.get("evaluation") or {}).get("metrics") or {}
        if metrics.get("is_correct") is True:
            correct += 1
    limit = int(test.get("questionLimit") or 0) or max(1, len(responses))
    percent = int(round((correct / max(1, limit)) * 100))
    answered = int(len(responses))
    incorrect = max(0, answered - correct)
    accuracy_percent = int(round((correct / max(1, answered)) * 100)) if answered else 0

    # Question-level breakdown + timing/difficulty aggregates.
    question_breakdown: List[Dict[str, Any]] = []
    difficulty_rollup: Dict[str, Dict[str, int]] = {}
    pacing_counts: Dict[str, int] = {"fast": 0, "on_time": 0, "slow": 0}
    time_sum = 0.0
    time_n = 0
    ratio_sum = 0.0
    ratio_n = 0

    for item in responses:
        evaluation = item.get("evaluation") or {}
        mastery = item.get("mastery") or {}
        metrics = evaluation.get("metrics") or {}
        notes = evaluation.get("notes") or {}

        position = str(evaluation.get("position") or item.get("position") or "").strip()
        concept = _concept_from_position(position)
        difficulty = str(evaluation.get("difficulty") or "unknown").strip().lower() or "unknown"

        is_correct = metrics.get("is_correct")
        time_taken = evaluation.get("time_taken_seconds")
        expected_time = evaluation.get("expected_time_seconds")
        time_ratio = metrics.get("time_ratio")
        pacing = str(notes.get("pacing") or "").strip().lower()
        if pacing in pacing_counts:
            pacing_counts[pacing] += 1

        mastery_score = mastery.get("mastery_score")
        if isinstance(time_taken, (int, float)):
            time_sum += float(time_taken)
            time_n += 1
        if isinstance(time_ratio, (int, float)):
            ratio_sum += float(time_ratio)
            ratio_n += 1

        diff_entry = difficulty_rollup.setdefault(difficulty, {"attempts": 0, "correct": 0})
        diff_entry["attempts"] += 1
        if is_correct is True:
            diff_entry["correct"] += 1

        question_breakdown.append(
            {
                "ts": item.get("ts"),
                "question_id": evaluation.get("question_id"),
                "position": position,
                "concept": concept,
                "difficulty": difficulty,
                "question": evaluation.get("question"),
                "student_answer": evaluation.get("student_answer"),
                "correct_answer": evaluation.get("correct_answer"),
                "is_correct": is_correct,
                "similarity": metrics.get("text_similarity"),
                "time_taken_seconds": time_taken,
                "expected_time_seconds": expected_time,
                "time_ratio": time_ratio,
                "pacing": pacing or None,
                "mastery_score": mastery_score,
            }
        )

    question_breakdown.sort(key=lambda r: str(r.get("ts") or ""))

    difficulty_stats: List[Dict[str, Any]] = []
    for diff, stats in difficulty_rollup.items():
        attempts = int(stats.get("attempts") or 0)
        ok = int(stats.get("correct") or 0)
        difficulty_stats.append(
            {
                "difficulty": diff,
                "attempts": attempts,
                "correct": ok,
                "incorrect": max(0, attempts - ok),
                "accuracy_percent": int(round((ok / max(1, attempts)) * 100)) if attempts else 0,
            }
        )
    difficulty_stats.sort(key=lambda r: (-int(r.get("attempts") or 0), str(r.get("difficulty") or "")))

    timing_summary = {
        "avg_time_taken_seconds": round(time_sum / time_n, 2) if time_n else None,
        "avg_time_ratio": round(ratio_sum / ratio_n, 3) if ratio_n else None,
        "pacing_counts": pacing_counts,
        "samples": int(len(question_breakdown)),
    }

    concept_stats = []
    for concept, entry in per_concept.items():
        attempts = int(entry.get("attempts") or 0)
        c_ok = int(entry.get("correct") or 0)
        c_bad = int(entry.get("incorrect") or 0)
        mastery_n = int(entry.get("mastery_n") or 0)
        mastery_avg = (float(entry.get("mastery_sum") or 0.0) / mastery_n) if mastery_n else concept_avg.get(concept)
        concept_stats.append(
            {
                "concept": concept,
                "avg_mastery": round(float(mastery_avg), 1) if isinstance(mastery_avg, (int, float)) else None,
                "attempts": attempts,
                "correct": c_ok,
                "incorrect": c_bad,
                "accuracy_percent": int(round((c_ok / max(1, attempts)) * 100)) if attempts else 0,
            }
        )
    concept_stats.sort(key=lambda r: ((r.get("avg_mastery") if isinstance(r.get("avg_mastery"), (int, float)) else 101), -int(r.get("incorrect") or 0), -int(r.get("attempts") or 0)))

    misconceptions = [
        {"concept": c, "incorrect": int(concept_incorrect.get(c) or 0), "avg_mastery": round(float(v), 1)}
        for c, v in sorted_concepts
        if int(concept_incorrect.get(c) or 0) > 0
    ]
    misconceptions.sort(key=lambda m: (-int(m.get("incorrect") or 0), float(m.get("avg_mastery") or 0)))
    misconceptions = misconceptions[:6]

    recommendations: List[Dict[str, Any]] = []
    for row in concept_stats[:6]:
        concept = str(row.get("concept") or "")
        avg_m = row.get("avg_mastery")
        wrong = int(row.get("incorrect") or 0)
        if concept and (wrong > 0 or (isinstance(avg_m, (int, float)) and avg_m < 70)):
            if wrong >= 2:
                reason = f"{wrong} incorrect answers"
            elif isinstance(avg_m, (int, float)) and avg_m < 65:
                reason = f"low mastery ({avg_m}%)"
            elif isinstance(avg_m, (int, float)):
                reason = f"mastery {avg_m}%"
            else:
                reason = "needs practice"
            recommendations.append(
                {
                    "concept": concept,
                    "reason": reason,
                    "action": "Practice this concept with a short focused session",
                }
            )
    recommendations = recommendations[:4]

    report = {
        "test": {"id": test_id, "title": test.get("title") or "Test"},
        "student": {"id": sid, "name": (student or {}).get("fullName") or (student or {}).get("email") or "Student"},
        "score": correct,
        "percent": percent,
        "limit": limit,
        "answered": answered,
        "incorrect": incorrect,
        "accuracy_percent": accuracy_percent,
        "overall_mastery": agg.get("overall"),
        "last_activity_at": last_dt.isoformat().replace("+00:00", "Z") if last_dt else None,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "concept_mastery": [{"concept": c, "avg_mastery": round(v, 1)} for c, v in sorted_concepts],
        "concept_stats": concept_stats,
        "question_breakdown": question_breakdown,
        "timing_summary": timing_summary,
        "difficulty_stats": difficulty_stats,
        "misconceptions": misconceptions,
        "recommendations": recommendations,
        "generated_at": iso_utc_now(),
    }

    if format == "json":
        return report
    if format == "html":
        html = f"<html><body><pre>{json.dumps(report, indent=2, ensure_ascii=False)}</pre></body></html>"
        return Response(content=html, media_type="text/html")
    if format == "pdf":
        try:
            from reportlab.lib import colors
            from reportlab.lib.pagesizes import letter
            from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
            from reportlab.lib.units import inch
            from reportlab.platypus import (
                PageBreak,
                Paragraph,
                SimpleDocTemplate,
                Spacer,
                Table,
                TableStyle,
            )
            from xml.sax.saxutils import escape as _xml_escape
        except Exception as exc:
            raise HTTPException(status_code=501, detail=f"PDF support unavailable: {exc}") from exc

        from server.pdf_branding import draw_EFAIX_header, header_spacer_height

        out_path = STORE.jobs_dir / (test.get("jobId") or "unknown") / f"mastery_{sid}.pdf"
        out_path.parent.mkdir(parents=True, exist_ok=True)

        top_margin = header_spacer_height()
        doc = SimpleDocTemplate(
            str(out_path),
            pagesize=letter,
            leftMargin=0.75 * inch,
            rightMargin=0.75 * inch,
            topMargin=top_margin,
            bottomMargin=0.75 * inch,
            title=f"EFAIX Mastery Report - {report['test']['title']}",
        )

        styles = getSampleStyleSheet()
        styles.add(ParagraphStyle(name="SmallMuted", parent=styles["BodyText"], fontSize=9, textColor=colors.HexColor("#64748B"), leading=12))
        styles.add(ParagraphStyle(name="SectionTitle", parent=styles["Heading2"], spaceBefore=14, spaceAfter=8, textColor=colors.HexColor("#0F172A")))
        styles.add(ParagraphStyle(name="KPI", parent=styles["Heading1"], fontSize=18, leading=20, spaceAfter=0, textColor=colors.HexColor("#0F172A")))
        styles.add(ParagraphStyle(name="KPILabel", parent=styles["BodyText"], fontSize=9, leading=11, textColor=colors.HexColor("#64748B")))

        def _on_page(canv, d):
            draw_EFAIX_header(
                canv,
                d,
                title="Mastery Report",
                subtitle=f"{report['test']['title']} • {report['student']['name']}",
            )

        story = []

        # KPI row
        score_text = f"{report.get('percent', 0)}%"
        accuracy_text = f"{report.get('accuracy_percent', 0)}%"
        overall_mastery = report.get("overall_mastery")
        mastery_text = f"{round(float(overall_mastery), 1)}%" if isinstance(overall_mastery, (int, float)) else "—"
        time_s = (report.get("timing_summary") or {}).get("avg_time_taken_seconds")
        time_text = f"{round(float(time_s), 1)}s" if isinstance(time_s, (int, float)) else "—"

        kpi = Table(
            [
                [Paragraph(score_text, styles["KPI"]), Paragraph(accuracy_text, styles["KPI"]), Paragraph(mastery_text, styles["KPI"]), Paragraph(time_text, styles["KPI"])],
                [Paragraph("Score", styles["KPILabel"]), Paragraph("Accuracy", styles["KPILabel"]), Paragraph("Avg Mastery", styles["KPILabel"]), Paragraph("Avg Time / Q", styles["KPILabel"])],
            ],
            colWidths=[(doc.width) / 4.0] * 4,
        )
        kpi.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 1), colors.HexColor("#F7F9FF")),
                    ("BOX", (0, 0), (-1, 1), 1, colors.HexColor("#E5ECFF")),
                    ("INNERGRID", (0, 0), (-1, 1), 0.5, colors.HexColor("#E5ECFF")),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 10),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                ]
            )
        )
        story.append(kpi)
        story.append(Spacer(1, 0.2 * inch))

        # Summary table
        timing = report.get("timing_summary") or {}
        pacing = timing.get("pacing_counts") or {}
        diff_stats = report.get("difficulty_stats") or []
        diff_line = "—"
        if diff_stats:
            parts = []
            for drow in diff_stats[:3]:
                parts.append(f"{drow.get('difficulty')}: {drow.get('accuracy_percent')}% ({drow.get('correct')}/{drow.get('attempts')})")
            diff_line = " • ".join([p for p in parts if p and "None" not in p])

        summary_rows = [
            ["Test", str(report["test"]["title"])],
            ["Student", str(report["student"]["name"])],
            ["Answered", f"{report.get('answered', 0)} / {report.get('limit', 0)}"],
            ["Correct / Incorrect", f"{report.get('score', 0)} / {report.get('incorrect', 0)}"],
            ["Last activity", str(report.get("last_activity_at") or "—")],
            ["Pacing", f"fast {int(pacing.get('fast') or 0)}, on-time {int(pacing.get('on_time') or 0)}, slow {int(pacing.get('slow') or 0)}"],
            ["Difficulty", diff_line],
        ]
        summary = Table(summary_rows, colWidths=[doc.width * 0.28, doc.width * 0.72])
        summary.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#E5ECFF")),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#EEF2FF")),
                    ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F8FAFF")),
                    ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (1, 0), (1, -1), colors.HexColor("#111827")),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 10),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(summary)
        story.append(Spacer(1, 0.25 * inch))

        # Strengths / weaknesses
        story.append(Paragraph("Highlights", styles["SectionTitle"]))
        strengths_text = ", ".join(report.get("strengths") or []) or "—"
        weaknesses_text = ", ".join(report.get("weaknesses") or []) or "—"
        highlights = Table(
            [
                [Paragraph("<b>Strengths</b>", styles["BodyText"]), Paragraph("<b>Areas to Improve</b>", styles["BodyText"])],
                [Paragraph(strengths_text, styles["BodyText"]), Paragraph(weaknesses_text, styles["BodyText"])],
            ],
            colWidths=[doc.width / 2.0, doc.width / 2.0],
        )
        highlights.setStyle(
            TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#E5ECFF")),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#EEF2FF")),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F7F9FF")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(highlights)

        # Concept mastery table
        story.append(Paragraph("Concept Mastery", styles["SectionTitle"]))
        concept_rows = [["Concept", "Mastery", "Attempts", "Correct", "Incorrect", "Accuracy"]]
        for row in (report.get("concept_stats") or [])[:24]:
            concept = str(row.get("concept") or "General")
            avg = row.get("avg_mastery")
            concept_rows.append(
                [
                    Paragraph(concept, styles["BodyText"]),
                    f"{avg}%" if isinstance(avg, (int, float)) else "—",
                    str(int(row.get("attempts") or 0)),
                    str(int(row.get("correct") or 0)),
                    str(int(row.get("incorrect") or 0)),
                    f"{int(row.get('accuracy_percent') or 0)}%",
                ]
            )
        concept_table = Table(concept_rows, colWidths=[doc.width * 0.38, doc.width * 0.12, doc.width * 0.12, doc.width * 0.12, doc.width * 0.12, doc.width * 0.14])
        concept_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B5FFF")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5ECFF")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
                + [
                    ("BACKGROUND", (0, r), (-1, r), colors.HexColor("#F8FAFF") if r % 2 == 0 else colors.white)
                    for r in range(1, len(concept_rows))
                ]
            )
        )
        story.append(concept_table)

        # Question breakdown + misconceptions + next steps
        qb = report.get("question_breakdown") or []
        misconceptions = report.get("misconceptions") or []
        recs = report.get("recommendations") or []
        if qb or misconceptions or recs:
            story.append(PageBreak())

        if qb:
            story.append(Paragraph("Question Breakdown (Sample)", styles["SectionTitle"]))
            qb_rows = [["#", "Question", "Concept", "Diff", "Result", "Mastery", "Time"]]
            for idx, q in enumerate(qb[:18], start=1):
                concept = str(q.get("concept") or "General")
                question = str(q.get("question") or "").strip()
                diff = str(q.get("difficulty") or "—")
                res = "Correct" if q.get("is_correct") is True else "Wrong" if q.get("is_correct") is False else "—"
                mastery = q.get("mastery_score")
                mastery_txt = f"{round(float(mastery), 1)}%" if isinstance(mastery, (int, float)) else "—"
                time_taken = q.get("time_taken_seconds")
                time_txt = f"{round(float(time_taken), 1)}s" if isinstance(time_taken, (int, float)) else "—"
                qb_rows.append(
                    [
                        str(idx),
                        Paragraph(_xml_escape(question) if question else "—", styles["BodyText"]),
                        Paragraph(_xml_escape(concept), styles["BodyText"]),
                        diff,
                        res,
                        mastery_txt,
                        time_txt,
                    ]
                )
            qb_table = Table(
                qb_rows,
                colWidths=[
                    doc.width * 0.06,
                    doc.width * 0.30,
                    doc.width * 0.22,
                    doc.width * 0.10,
                    doc.width * 0.10,
                    doc.width * 0.10,
                    doc.width * 0.09,
                    doc.width * 0.09,
                ],
            )
            qb_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5FF")),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5ECFF")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("FONTSIZE", (0, 0), (-1, -1), 9),
                        ("LEFTPADDING", (0, 0), (-1, -1), 6),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(qb_table)
            story.append(Spacer(1, 0.2 * inch))

        if misconceptions:
            story.append(Paragraph("Misconceptions (Most Incorrect)", styles["SectionTitle"]))
            mc_rows = [["Concept", "Incorrect", "Avg Mastery"]]
            for mrow in misconceptions[:10]:
                mc_rows.append([Paragraph(str(mrow.get("concept") or ""), styles["BodyText"]), str(int(mrow.get("incorrect") or 0)), f"{mrow.get('avg_mastery')}%"])
            mc = Table(mc_rows, colWidths=[doc.width * 0.7, doc.width * 0.15, doc.width * 0.15])
            mc.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5FF")),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5ECFF")),
                        ("LEFTPADDING", (0, 0), (-1, -1), 8),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                        ("TOPPADDING", (0, 0), (-1, -1), 6),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ]
                )
            )
            story.append(mc)
            story.append(Spacer(1, 0.2 * inch))

        if recs:
            story.append(Paragraph("Recommended Next Steps", styles["SectionTitle"]))
            for rec in recs[:8]:
                concept = str(rec.get("concept") or "")
                action = str(rec.get("action") or "")
                reason = str(rec.get("reason") or "")
                story.append(Paragraph(f"• <b>{concept}</b> — {action} <font color='#64748B'>({reason})</font>", styles["BodyText"]))
                story.append(Spacer(1, 0.06 * inch))

        doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
        return FileResponse(path=str(out_path), media_type="application/pdf", filename=f"mastery_{test_id}_{sid}.pdf")

    raise HTTPException(status_code=400, detail="Unsupported format")


@APP.post("/api/tests/{test_id}/rerun")
def rerun_test(
    test_id: str,
    body: Dict[str, Any],
    session: Optional[str] = Depends(_session_token),
):
    import shutil

    store = STORE.load()
    user = _require_user(store, session)
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    if not _is_admin_or_superadmin(user) and test.get("ownerId") != user.get("id"):
        raise HTTPException(status_code=403, detail="Forbidden")
    if user.get("role") == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        owner_school_id = _school_id_for_user(store, str(test.get("ownerId") or ""))
        if owner_school_id != actor_school_id:
            raise HTTPException(status_code=403, detail="Cannot rerun tests outside your school")

    api_key = str(body.get("apiKey") or body.get("api_key") or "").strip()
    server_api_key = str(os.environ.get("CEREBRAS_API_KEY") or "").strip()
    use_worker = _env_bool("EFAIX_USE_WORKER", default=(getattr(STORE, "backend_kind", "") == "supabase"))
    if use_worker and not server_api_key:
        raise HTTPException(status_code=400, detail="Server is missing CEREBRAS_API_KEY (required for background worker mode)")
    if not use_worker and not api_key and not server_api_key:
        raise HTTPException(status_code=400, detail="Missing API key (or set CEREBRAS_API_KEY on the server)")

    old_job_id = str(test.get("jobId") or "")
    old_dir = STORE.jobs_dir / old_job_id if old_job_id else None
    new_job_id = new_id("job")
    new_dir = STORE.jobs_dir / new_job_id
    new_dir.mkdir(parents=True, exist_ok=True)

    copied = 0
    if old_dir and old_dir.exists():
        for path in old_dir.iterdir():
            if path.is_file() and path.suffix.lower() in {".pdf", ".pptx", ".docx"}:
                shutil.copy2(path, new_dir / path.name)
                copied += 1

    if not use_worker:
        if copied == 0 and old_job_id and hasattr(STORE, "list_generation_job_files_for_job") and STORAGE is not None:
            try:
                files = getattr(STORE, "list_generation_job_files_for_job")(job_id=old_job_id)
            except Exception:
                files = []

            if isinstance(files, list):
                for f in files:
                    if not isinstance(f, dict):
                        continue
                    bucket = str(f.get("bucket") or "").strip()
                    key = str(f.get("object_key") or f.get("key") or "").strip()
                    if not bucket or not key:
                        continue
                    try:
                        data = STORAGE.download_bytes(bucket=bucket, key=key)
                    except (ValueError, SupabaseStorageError) as exc:
                        raise HTTPException(status_code=409, detail=f"Failed to reuse original course files: {exc}") from exc
                    filename = str(f.get("filename") or Path(key).name or "upload.bin")
                    new_dir.joinpath(filename).write_bytes(data)
                    copied += 1

        if copied == 0:
            uris = test.get("sourceFiles") or test.get("source_files") or []
            if not isinstance(uris, list):
                uris = []
            if uris and STORAGE is not None:
                for uri in uris:
                    try:
                        bucket, key = parse_sb_uri(str(uri))
                        data = STORAGE.download_bytes(bucket=bucket, key=key)
                    except (ValueError, SupabaseStorageError) as exc:
                        raise HTTPException(status_code=409, detail=f"Failed to reuse original course files: {exc}") from exc
                    filename = Path(str(key)).name or "upload.bin"
                    new_dir.joinpath(filename).write_bytes(data)
                    copied += 1

        if copied == 0:
            raise HTTPException(
                status_code=409,
                detail="Cannot rerun: missing course files. Recreate the quiz by uploading the course again.",
            )

    patch = {
        "jobId": new_job_id,
        "status": "processing",
        "error": None,
        "paths": None,
        "model": str(body.get("model") or test.get("model") or "qwen-3-32b"),
        "quizLanguage": (str(body.get("quizLanguage") or test.get("quizLanguage") or "").strip().lower() or None),
    }
    _test_update(test_id, patch)
    STORE.audit(actor=user.get("id"), action="test_rerun", details={"test_id": test_id})

    if use_worker and hasattr(STORE, "enqueue_generation_job"):
        if hasattr(STORE, "count_active_generation_jobs"):
            try:
                active = getattr(STORE, "count_active_generation_jobs")(owner_id=str(test.get("ownerId") or ""))
                if int(active) >= 3:
                    raise HTTPException(status_code=429, detail="Too many generation jobs in progress. Please wait and retry.")
            except HTTPException:
                raise
            except Exception:
                pass

        # Prefer reusing the original course file references from Supabase.
        job_files: List[Dict[str, Any]] = []
        if hasattr(STORE, "list_generation_job_files_for_job") and old_job_id:
            try:
                files = getattr(STORE, "list_generation_job_files_for_job")(job_id=old_job_id)
                for f in files or []:
                    bucket = str(f.get("bucket") or "").strip()
                    key = str(f.get("object_key") or "").strip()
                    if bucket and key:
                        job_files.append({"bucket": bucket, "key": key, "name": f.get("filename")})
            except Exception:
                job_files = []

        # If we only have local copies, upload them now so the separate worker service can access them.
        if not job_files and STORAGE is not None and old_dir and old_dir.exists():
            prefix = f"courses/{str(test.get('ownerId') or user.get('id') or '').strip()}/{new_job_id}"
            for path in old_dir.iterdir():
                if not (path.is_file() and path.suffix.lower() in {".pdf", ".pptx", ".docx"}):
                    continue
                try:
                    data = path.read_bytes()
                    ct = (
                        "application/pdf"
                        if path.suffix.lower() == ".pdf"
                        else "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                        if path.suffix.lower() == ".pptx"
                        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        if path.suffix.lower() == ".docx"
                        else "application/octet-stream"
                    )
                    sb = STORAGE.upload_bytes(key=f"{prefix}/{path.name}", data=data, content_type=ct)
                    bucket, key = parse_sb_uri(sb)
                    job_files.append({"bucket": bucket, "key": key, "name": path.name})
                except Exception:
                    continue

        if not job_files:
            raise HTTPException(
                status_code=400,
                detail="Cannot rerun: missing course file references. Recreate the quiz by uploading the course again.",
            )

        queue_id = new_id("gen")
        question_type = _normalize_question_type(test.get("questionType") or test.get("question_type"))
        mcq_ratio = _normalize_mcq_ratio(test.get("mcqRatio") or test.get("mcq_ratio"))
        question_type, mcq_ratio = _resolve_question_mix(question_type, mcq_ratio)
        params = {
            "kind": str(test.get("kind") or "practice"),
            "model": patch["model"],
            "include_difficulty": True,
            "quiz_language": patch["quizLanguage"],
            "question_limit": int(test.get("questionLimit") or test.get("limit") or 10),
            "raw_bank_questions": _default_raw_bank_questions(
                question_limit=int(test.get("questionLimit") or test.get("limit") or 10),
                kind=str(test.get("kind") or "practice"),
            ),
            "question_review_max": body.get("questionReviewMax"),
            "duration_minutes": test.get("durationMinutes") or test.get("duration_minutes"),
            "question_type": question_type,
            "mcq_ratio": mcq_ratio,
        }
        getattr(STORE, "enqueue_generation_job")(
            queue_id=queue_id,
            test_id=test_id,
            job_id=new_job_id,
            owner_id=str(test.get("ownerId") or user.get("id") or ""),
            params=params,
            files=job_files,
        )
        return {"ok": True, "queued": True}

    rerun_payload = {
        "apiKey": api_key,
        "model": patch["model"],
        "quizLanguage": patch["quizLanguage"],
        "kind": test.get("kind") or "practice",
        "questionLimit": test.get("questionLimit") or test.get("limit") or 10,
        "rawBankQuestions": _default_raw_bank_questions(
            question_limit=int(test.get("questionLimit") or test.get("limit") or 10),
            kind=str(test.get("kind") or "practice"),
        ),
        "includeDifficulty": True,
        "questionType": question_type,
        "mcqRatio": mcq_ratio,
    }

    submit_generation_job(
        job_id=new_job_id,
        job_dir=new_dir,
        payload=rerun_payload,
        test_id=test_id,
        on_update=_test_update,
    )
    return {"ok": True, "queued": False}


@APP.post("/api/tests/assign")
def assign_test(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "teacher":
        raise HTTPException(status_code=403, detail="Teacher only")
    if not _has_school_access(user):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    cfg = store.get("config") or {}
    if not bool(cfg.get("teacher_can_assign", True)):
        raise HTTPException(status_code=403, detail="Teacher assignments require admin approval")
    test_id = str(body.get("test_id") or "")
    class_id = str(body.get("class_id") or "")
    due_date = body.get("due_date") or body.get("dueDate")
    if not test_id or not class_id:
        raise HTTPException(status_code=400, detail="test_id and class_id required")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    cls = next((c for c in (store.get("classes") or []) if c.get("id") == class_id), None)
    if not test or not cls:
        raise HTTPException(status_code=404, detail="Test or class not found")
    class_school_id = str(cls.get("school_id") or cls.get("schoolId") or "").strip() or None
    if class_school_id:
        test_owner_school_id = _school_id_for_user(store, str(test.get("ownerId") or ""))
        if test_owner_school_id and test_owner_school_id != class_school_id:
            raise HTTPException(status_code=403, detail="Cannot assign tests across schools")
    teacher_school_id = _user_school_id(user)
    if class_school_id and teacher_school_id and class_school_id != teacher_school_id:
        raise HTTPException(status_code=403, detail="Teacher cannot assign tests outside their school")
    if str(user.get("id") or "") not in [str(t) for t in (cls.get("teachers") or [])]:
        raise HTTPException(status_code=403, detail="Teacher not assigned to this class")

    def _normalize_due_date(value: Any) -> Optional[str]:
        raw = str(value or "").strip()
        if not raw:
            return None
        m = re.match(r"^(\d{4}-\d{2}-\d{2})", raw)
        if not m:
            return None
        candidate = m.group(1)
        try:
            date.fromisoformat(candidate)
            return candidate
        except Exception:
            return None

    # Supabase backend: insert assignments directly (avoid STORE.update rewrite).
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_assignments_for_class"):
        try:
            # Get course name from the teacher's profile or from the test
            course_name = user.get("course_name") or test.get("course_name") or ""
            created = getattr(STORE, "create_assignments_for_class")(
                test_id=test_id,
                class_id=class_id,
                student_ids=[str(s) for s in (cls.get("students") or [])],
                due_date=_normalize_due_date(due_date),
                course_name=course_name,
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to assign test", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to assign test (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="test_assigned", details={"test_id": test_id, "class_id": class_id})
        return {"assignments": created}

    created: List[Dict[str, Any]] = []

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        users_by_id = {u.get("id"): u for u in (data.get("users") or [])}
        # Get course name from the current user (the teacher assigning the test)
        assigning_user = users_by_id.get(user.get("id")) or {}
        course_name = assigning_user.get("course_name") or test.get("course_name") or ""
        for student_id in cls.get("students") or []:
            student = users_by_id.get(student_id) or {}
            a = {
                "id": new_id("asg"),
                "test_id": test_id,
                "class_id": class_id,
                "class_name": cls.get("name") or "Class",
                "course_name": course_name,
                "student_id": student_id,
                "student_name": student.get("fullName") or student.get("email") or "Student",
                "status": "not_started",
                "dueDate": due_date,
                "createdAt": iso_utc_now(),
                "progress": 0,
                "finalScore": None,
            }
            data.setdefault("assignments", []).append(a)
            created.append(a)
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="test_assigned", details={"test_id": test_id, "class_id": class_id})
    return {"assignments": created}


@APP.post("/api/tests/approve")
def approve_test(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    if not _has_school_access(user):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    test_id = str(body.get("test_id") or "")
    class_id = str(body.get("class_id") or "")
    if not test_id or not class_id:
        raise HTTPException(status_code=400, detail="test_id and class_id required")
    if not _is_superadmin(user):
        cls = next((c for c in (store.get("classes") or []) if c.get("id") == class_id), None)
        if not cls or (cls.get("school_id") or cls.get("schoolId")) != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Forbidden")

    # Supabase backend: patch test + insert assignments directly (avoid STORE.update rewrite).
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_assignments_for_class"):
        cls = next((c for c in (store.get("classes") or []) if c.get("id") == class_id), None)
        if not cls:
            raise HTTPException(status_code=404, detail="Class not found")
        test_obj = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
        if not test_obj:
            raise HTTPException(status_code=404, detail="Test not found")
        try:
            # Get course name from test owner (the teacher who created the test)
            users_by_id = {u.get("id"): u for u in (store.get("users") or [])}
            test_owner = users_by_id.get(test_obj.get("owner_id"))
            course_name = (test_owner.get("course_name") if test_owner else None) or test_obj.get("course_name") or ""
            _test_update(test_id, {"status": "approved"})
            getattr(STORE, "create_assignments_for_class")(
                test_id=test_id,
                class_id=class_id,
                student_ids=[str(s) for s in (cls.get("students") or [])],
                due_date=None,
                course_name=course_name,
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to approve test", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to approve test (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="test_approved", details={"test_id": test_id, "class_id": class_id})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        tests = data.get("tests") or []
        cls = next((c for c in (data.get("classes") or []) if c.get("id") == class_id), None)
        if not cls:
            raise HTTPException(status_code=404, detail="Class not found")
        found = False
        test_obj = None
        for idx, t in enumerate(tests):
            if t.get("id") != test_id:
                continue
            t = dict(t)
            t["status"] = "approved"
            tests[idx] = t
            test_obj = t
            found = True
            break
        if not found:
            raise HTTPException(status_code=404, detail="Test not found")
        data["tests"] = tests

        users_by_id = {u.get("id"): u for u in (data.get("users") or [])}
        # Get course name from test owner (the teacher who created the test)
        test_owner = users_by_id.get(test_obj.get("owner_id")) if test_obj else None
        course_name = (test_owner.get("course_name") if test_owner else None) or (test_obj.get("course_name") if test_obj else None) or ""
        for student_id in cls.get("students") or []:
            student = users_by_id.get(student_id) or {}
            data.setdefault("assignments", []).append(
                {
                    "id": new_id("asg"),
                    "test_id": test_id,
                    "class_id": class_id,
                    "class_name": cls.get("name") or "Class",
                    "course_name": course_name,
                    "student_id": student_id,
                    "student_name": student.get("fullName") or student.get("email") or "Student",
                    "status": "not_started",
                    "createdAt": iso_utc_now(),
                    "progress": 0,
                    "finalScore": None,
                }
            )
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="test_approved", details={"test_id": test_id, "class_id": class_id})
    return {"ok": True}


@APP.get("/api/assignments/my-assignments")
def my_assignments(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        return {"assignments": []}
    if not _is_school_plan(_user_plan_level(user)):
        return {"assignments": []}
    tests_by_id = {t.get("id"): t for t in (store.get("tests") or [])}
    users_by_id = {u.get("id"): u for u in (store.get("users") or [])}
    assignments = []
    for a in store.get("assignments") or []:
        if a.get("student_id") != user.get("id"):
            continue
        test = tests_by_id.get(a.get("test_id")) or {}
        # Get teacher's current course_name from test owner
        teacher = users_by_id.get(test.get("ownerId")) or {}
        teacher_course = teacher.get("course_name") or ""
        # Use assignment course_name if set, otherwise use teacher's current course_name
        course_name = a.get("course_name") or teacher_course or ""
        assignment_data = {"id": a.get("id"), **a, "test": test, "course_name": course_name}
        assignments.append(assignment_data)
    return {"assignments": assignments}


@APP.delete("/api/assignments/{assignment_id}")
def delete_assignment(assignment_id: str, session: Optional[str] = Depends(_session_token)):
    """Delete an assignment. Only the student who owns the assignment can delete it."""
    store = STORE.load()
    user = _require_user(store, session)
    
    # Only students can delete assignments
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Only students can delete assignments")
    
    # Find the assignment
    assignment = next((a for a in store.get("assignments", []) if a.get("id") == assignment_id), None)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    
    # Check authorization - only the student who owns the assignment can delete it
    if assignment.get("student_id") != user.get("id"):
        raise HTTPException(status_code=403, detail="Not authorized to delete this assignment")
    
    # Delete the assignment and related quiz sessions
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "delete_assignment_and_sessions"):
        try:
            getattr(STORE, "delete_assignment_and_sessions")(assignment_id=assignment_id)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to delete assignment", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to delete assignment (storage temporarily unavailable)")
        STORE.audit(
            actor=user.get("id"),
            action="assignment_deleted",
            details={"assignment_id": assignment_id, "test_id": assignment.get("test_id")},
        )
        return {"ok": True, "message": "Assignment deleted successfully"}

    def _delete(data: Dict[str, Any]) -> Dict[str, Any]:
        data["assignments"] = [a for a in data.get("assignments", []) if a.get("id") != assignment_id]
        # Also clean up quiz sessions related to this assignment
        data["quiz_sessions"] = [s for s in data.get("quiz_sessions", []) if s.get("assignment_id") != assignment_id]
        return data
    
    STORE.update(_delete)
    STORE.audit(
        actor=user.get("id"),
        action="assignment_deleted",
        details={"assignment_id": assignment_id, "test_id": assignment.get("test_id")}
    )
    return {"ok": True, "message": "Assignment deleted successfully"}


@APP.get("/api/assignments/results")
def assignment_results(class_id: Optional[str] = Query(default=None), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") not in {"teacher", "admin", "superadmin"}:
        return {"assignments": []}
    if not _has_school_access(user):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    teacher_id = str(user.get("id") or "")
    allowed_class_ids: Optional[set[str]] = None
    if user.get("role") == "teacher":
        allowed_class_ids = {
            str(c.get("id") or "")
            for c in (store.get("classes") or [])
            if teacher_id and teacher_id in [str(t) for t in (c.get("teachers") or [])]
        }
    elif user.get("role") == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        allowed_class_ids = {
            str(c.get("id") or "")
            for c in (store.get("classes") or [])
            if (c.get("school_id") or c.get("schoolId")) == actor_school_id
        }
    if class_id is not None:
        class_id = str(class_id or "")
        if not class_id:
            raise HTTPException(status_code=400, detail="class_id must be a non-empty string")
        if allowed_class_ids is not None and class_id not in allowed_class_ids:
            raise HTTPException(status_code=403, detail="Teacher not assigned to this class")

    # When a class is specified, include assigned tests even if no one has completed yet.
    include_incomplete = class_id is not None

    # Group assignments by test.
    tests_by_id = {t.get("id"): t for t in (store.get("tests") or [])}
    grouped: Dict[str, Dict[str, Any]] = {}
    completed_rows: List[Dict[str, Any]] = []
    for a in store.get("assignments") or []:
        a_class_id = str(a.get("class_id") or a.get("classId") or "")
        if class_id is not None and a_class_id != class_id:
            continue
        if allowed_class_ids is not None and a_class_id and a_class_id not in allowed_class_ids:
            continue
        if not include_incomplete and a.get("status") != "completed":
            continue
        tid = a.get("test_id")
        if not tid:
            continue
        entry = grouped.setdefault(tid, {"test": tests_by_id.get(tid) or {"id": tid}, "results": []})
        # Aggregate some helpful metadata without breaking older clients.
        entry.setdefault("assignedCount", 0)
        entry.setdefault("completedCount", 0)
        entry["assignedCount"] = int(entry.get("assignedCount") or 0) + 1
        entry.setdefault("classId", a_class_id or None)
        entry.setdefault("className", a.get("class_name") or a.get("className") or None)
        if a.get("status") != "completed":
            continue
        entry["completedCount"] = int(entry.get("completedCount") or 0) + 1

        completed_rows.append(
            {
                "test_id": tid,
                "student_id": str(a.get("student_id") or ""),
                "student_name": a.get("student_name"),
                "percent": a.get("finalScore"),
                "classId": a_class_id or None,
                "className": a.get("class_name") or a.get("className") or None,
            }
        )

    pairs = {(row.get("test_id") or "", row.get("student_id") or "") for row in completed_rows}
    pairs = {(tid, sid) for tid, sid in pairs if tid and sid}
    responses_by_pair: Dict[tuple[str, str], List[Dict[str, Any]]] = {pair: [] for pair in pairs}
    if pairs:
        for sess in store.get("quiz_sessions") or []:
            tid = str(sess.get("test_id") or "")
            sid = str(sess.get("user_id") or "")
            key = (tid, sid)
            if key not in responses_by_pair:
                continue
            for item in sess.get("responses") or []:
                if isinstance(item, dict):
                    responses_by_pair[key].append(item)

    agg_by_pair: Dict[tuple[str, str], Dict[str, Any]] = {}
    for row in completed_rows:
        tid = str(row.get("test_id") or "")
        sid = str(row.get("student_id") or "")
        if not tid or not sid:
            continue
        entry = grouped.get(tid)
        if not entry:
            continue
        key = (tid, sid)
        agg = agg_by_pair.get(key)
        if agg is None:
            agg = _aggregate_concept_mastery(responses_by_pair.get(key) or [])
            agg_by_pair[key] = agg
        concept_avg = agg.get("concept_avg") or {}
        sorted_concepts = sorted(concept_avg.items(), key=lambda kv: kv[1])
        weaknesses = [name for name, score in sorted_concepts[:3] if score < 65]
        strengths = [name for name, score in sorted_concepts[-3:] if score >= 70]
        entry["results"].append(
            {
                "studentId": sid,
                "studentName": row.get("student_name"),
                "percent": row.get("percent"),
                "strengths": strengths,
                "weaknesses": weaknesses,
                "classId": row.get("classId"),
                "className": row.get("className"),
            }
        )
    return {"assignments": list(grouped.values())}


@APP.post("/api/requests/test")
def request_test(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    message = str((body or {}).get("message") or "").strip()

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_test_request"):
        try:
            getattr(STORE, "create_test_request")(
                student_id=str(user.get("id") or ""),
                message=message,
                student_name=user.get("fullName") or user.get("email") or "Student",
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create test request", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to create request (storage temporarily unavailable)")
        STORE.audit(actor=user.get("id"), action="test_request_created", details={"message": message})
        return {"ok": True}

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("test_requests", []).insert(
            0,
            {
                "id": new_id("req"),
                "student_id": user.get("id"),
                "student_name": user.get("fullName") or user.get("email") or "Student",
                "message": message,
                "createdAt": iso_utc_now(),
                "status": "open",
            },
        )
        return data

    STORE.update(_apply)
    STORE.audit(actor=user.get("id"), action="test_request_created", details={"message": message})
    return {"ok": True}


def _concept_from_position(position: str) -> str:
    parts = [p.strip() for p in str(position or "").replace("\\", "/").split("/") if p.strip()]
    return parts[-1] if parts else "General"


def _iter_user_responses(store: Dict[str, Any], *, user_id: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for sess in store.get("quiz_sessions") or []:
        if sess.get("user_id") != user_id:
            continue
        for item in sess.get("responses") or []:
            if isinstance(item, dict):
                out.append(item)
    return out


def _responses_for_test(store: Dict[str, Any], *, test_id: str, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for sess in store.get("quiz_sessions") or []:
        if sess.get("test_id") != test_id:
            continue
        if user_id and sess.get("user_id") != user_id:
            continue
        for item in sess.get("responses") or []:
            if isinstance(item, dict):
                out.append(item)
    return out


def _aggregate_concept_mastery(responses: Iterable[Dict[str, Any]]) -> Dict[str, Any]:
    sum_by_concept: Dict[str, float] = {}
    count_by_concept: Dict[str, int] = {}
    confidence_sum = 0.0
    confidence_count = 0
    incorrect: Dict[str, int] = {}

    for item in responses:
        evaluation = item.get("evaluation") or {}
        mastery = item.get("mastery") or {}
        concept = _concept_from_position(str(evaluation.get("position") or item.get("position") or ""))

        score = mastery.get("mastery_score")
        if isinstance(score, (int, float)):
            sum_by_concept[concept] = sum_by_concept.get(concept, 0.0) + float(score)
            count_by_concept[concept] = count_by_concept.get(concept, 0) + 1

        metrics = evaluation.get("metrics") or {}
        c = metrics.get("confidence")
        if isinstance(c, (int, float)):
            confidence_sum += float(c)
            confidence_count += 1

        if metrics.get("is_correct") is False:
            incorrect[concept] = incorrect.get(concept, 0) + 1

    concept_avg = {
        concept: (sum_by_concept[concept] / count_by_concept[concept])
        for concept in sum_by_concept.keys()
        if count_by_concept.get(concept)
    }
    overall = round(sum(concept_avg.values()) / len(concept_avg), 1) if concept_avg else None
    confidence = round(confidence_sum / confidence_count, 3) if confidence_count else None
    return {"concept_avg": concept_avg, "overall": overall, "confidence": confidence, "incorrect": incorrect}


def _compute_student_signals(
    store: Dict[str, Any],
    *,
    student_ids: set[str],
    created_at_by_student_id: Dict[str, Optional[str]],
) -> Dict[str, Dict[str, Any]]:
    """
    Compute per-student mastery/risk signals efficiently.

    This avoids repeated O(N_sessions) scans per student by scanning quiz sessions once and
    accumulating concept-level sums/counts (so overall mastery remains concept-weighted).
    """

    sum_by_user: Dict[str, Dict[str, float]] = {}
    count_by_user: Dict[str, Dict[str, int]] = {}
    last_dt_by_user: Dict[str, datetime] = {}
    has_response: set[str] = set()

    student_ids_str = {str(sid) for sid in student_ids if str(sid or "").strip()}
    if not student_ids_str:
        return {}

    for sess in store.get("quiz_sessions") or []:
        uid = str(sess.get("user_id") or "")
        if uid not in student_ids_str:
            continue
        for item in sess.get("responses") or []:
            if not isinstance(item, dict):
                continue
            has_response.add(uid)
            evaluation = item.get("evaluation") or {}
            mastery = item.get("mastery") or {}
            concept = _concept_from_position(str(evaluation.get("position") or item.get("position") or ""))

            score = mastery.get("mastery_score")
            if isinstance(score, (int, float)):
                user_sum = sum_by_user.get(uid)
                if user_sum is None:
                    user_sum = {}
                    sum_by_user[uid] = user_sum
                    count_by_user[uid] = {}
                user_sum[concept] = user_sum.get(concept, 0.0) + float(score)
                user_count = count_by_user[uid]
                user_count[concept] = user_count.get(concept, 0) + 1

            dt = _parse_dt(item.get("ts"))
            if dt:
                dt_utc = dt.astimezone(timezone.utc)
                prev = last_dt_by_user.get(uid)
                if prev is None or dt_utc > prev:
                    last_dt_by_user[uid] = dt_utc

    out: Dict[str, Dict[str, Any]] = {}
    for sid in student_ids_str:
        sums = sum_by_user.get(sid) or {}
        counts = count_by_user.get(sid) or {}
        concept_avgs = [sums[c] / counts[c] for c in sums.keys() if counts.get(c)]
        overall = round(sum(concept_avgs) / len(concept_avgs), 1) if concept_avgs else None
        last_dt = last_dt_by_user.get(sid)
        last_active_at = last_dt.isoformat().replace("+00:00", "Z") if last_dt else None
        created_at = created_at_by_student_id.get(sid)
        risk = _risk_from_student_signals(
            overall_mastery=(float(overall) if isinstance(overall, (int, float)) else None),
            last_active_at=last_active_at,
            created_at=str(created_at or "") if created_at is not None else None,
        )
        out[sid] = {"overall": overall, "last_active_at": last_active_at, "risk": risk, "has_response": sid in has_response}
    return out


def _parse_dt(value: Any) -> Optional[datetime]:
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except Exception:
        return None


def _last_active_at_from_responses(responses: List[Dict[str, Any]]) -> Optional[str]:
    last_dt: Optional[datetime] = None
    for r in responses:
        dt = _parse_dt(r.get("ts"))
        if not dt:
            continue
        dt_utc = dt.astimezone(timezone.utc)
        if last_dt is None or dt_utc > last_dt:
            last_dt = dt_utc
    if not last_dt:
        return None
    return last_dt.isoformat().replace("+00:00", "Z")


def _risk_from_student_signals(
    *, overall_mastery: Optional[float], last_active_at: Optional[str], created_at: Optional[str]
) -> Optional[Dict[str, Any]]:
    """
    Risk is a lightweight heuristic:
    - Based primarily on overall mastery (0-100).
    - Inactivity can bump the risk up one level.
    """
    created_dt = _parse_dt(created_at) if created_at else None
    if overall_mastery is None:
        # No mastery yet: treat as risk only if the account is old enough to be concerning.
        if not created_dt:
            return None
        age_days = int((datetime.now(timezone.utc) - created_dt.astimezone(timezone.utc)).total_seconds() // 86400)
        if age_days >= 14:
            return {"label": "high", "score": 90}
        if age_days >= 7:
            return {"label": "medium", "score": 70}
        return None

    mastery = float(overall_mastery)
    score = int(round(max(0.0, min(100.0, 100.0 - mastery))))
    if mastery < 60:
        label = "high"
    elif mastery < 75:
        label = "medium"
    else:
        label = "low"

    dt = _parse_dt(last_active_at) if last_active_at else None
    if dt:
        days_inactive = int((datetime.now(timezone.utc) - dt.astimezone(timezone.utc)).total_seconds() // 86400)
        if days_inactive >= 14:
            if label == "low":
                label = "medium"
                score = min(100, score + 10)
            elif label == "medium":
                label = "high"
                score = min(100, score + 10)
    return {"label": label, "score": score}


def _expected_time_for_difficulty(difficulty: str) -> float:
    d = str(difficulty or "").lower().strip()
    if d in {"easy"}:
        return 18.0
    if d in {"hard", "very_hard"}:
        return 35.0
    return 25.0


def _load_quiz_json(test: Dict[str, Any]) -> Dict[str, Any]:
    path = (test.get("paths") or {}).get("quiz_json")
    if not path:
        raise HTTPException(status_code=404, detail="Quiz JSON not available")
    if str(path).startswith("sb://"):
        if STORAGE is None:
            raise HTTPException(status_code=500, detail="Supabase Storage not configured on server")
        try:
            bucket, key = parse_sb_uri(str(path))
            raw = STORAGE.download_bytes(bucket=bucket, key=key)
        except (ValueError, SupabaseStorageError) as exc:
            raise HTTPException(status_code=502, detail=f"Failed to load quiz from storage: {exc}") from exc
        return json.loads(raw.decode("utf-8"))

    file_path = Path(str(path))
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Quiz JSON file missing (regenerate the quiz)")
    return json.loads(file_path.read_text(encoding="utf-8"))


def _pick_first_question(quiz: Dict[str, Any]) -> Dict[str, Any]:
    q, pos = ENGINES.first_question(quiz=quiz)
    if not q:
        raise HTTPException(status_code=409, detail="No question available")
    return {"question": q, "position": pos}


def _parse_iso_utc(value: Any) -> Optional[datetime]:
    if not value:
        return None
    raw = str(value).strip()
    if not raw:
        return None
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_optional_positive_int(value: Any, *, max_value: Optional[int] = None) -> Optional[int]:
    if value is None:
        return None
    raw = str(value).strip()
    if not raw:
        return None
    try:
        parsed = int(float(raw))
    except (TypeError, ValueError):
        return None
    if parsed <= 0:
        return None
    if max_value is not None and parsed > max_value:
        return max_value
    return parsed


def _extract_duration_minutes(body: Dict[str, Any]) -> Optional[int]:
    goals = body.get("goals") if isinstance(body.get("goals"), dict) else {}
    candidates = [
        body.get("durationMinutes"),
        body.get("duration_minutes"),
        body.get("time_limit_minutes"),
        goals.get("duration_minutes"),
        goals.get("time_limit_minutes"),
    ]
    for cand in candidates:
        minutes = _parse_optional_positive_int(cand, max_value=24 * 60)
        if minutes is not None:
            return minutes
    return None


def _normalize_question_type(raw: Any, *, default: str = "mcq") -> str:
    value = str(raw or "").strip().lower()
    if value in {"mcq", "qcm", "multiple_choice", "multiple-choice", "choice"}:
        return "mcq"
    if value in {"open", "open_ended", "open-ended", "text", "freeform"}:
        return "open"
    if value in {"mixed", "mix", "hybrid", "combo"}:
        return "mixed"
    return default


def _normalize_mcq_ratio(raw: Any) -> Optional[int]:
    if raw is None:
        return None
    try:
        ratio = int(float(raw))
    except (TypeError, ValueError):
        return None
    return max(0, min(100, ratio))


def _resolve_question_mix(question_type: str, mcq_ratio: Optional[int]) -> tuple[str, Optional[int]]:
    if question_type == "open":
        return "open", 0
    if question_type == "mixed":
        ratio = 50 if mcq_ratio is None else mcq_ratio
        return "mixed", max(0, min(100, ratio))
    return "mcq", 100 if mcq_ratio is None else max(0, min(100, mcq_ratio))


def _default_raw_bank_questions(*, question_limit: int, kind: str) -> int:
    q = max(1, int(question_limit or 1))
    k = str(kind or "practice").strip().lower()
    if k == "practice":
        return min(120, max(20, q * 3))
    return min(200, max(60, q * 3))


def _test_duration_minutes(test: Dict[str, Any]) -> Optional[int]:
    return _parse_optional_positive_int(test.get("durationMinutes") or test.get("duration_minutes"), max_value=24 * 60)


def _session_time_limit_seconds(sess: Dict[str, Any], test: Dict[str, Any]) -> Optional[int]:
    direct = sess.get("timeLimitSeconds") or sess.get("time_limit_seconds")
    seconds = _parse_optional_positive_int(direct, max_value=24 * 60 * 60)
    if seconds is not None:
        return seconds
    minutes = _test_duration_minutes(test)
    return minutes * 60 if minutes is not None else None


def _compute_expires_at(started_at: str, time_limit_seconds: int) -> Optional[str]:
    started_dt = _parse_iso_utc(started_at)
    if started_dt is None:
        return None
    return (started_dt + timedelta(seconds=time_limit_seconds)).isoformat().replace("+00:00", "Z")


def _session_is_expired(sess: Dict[str, Any], test: Dict[str, Any]) -> bool:
    time_limit_seconds = _session_time_limit_seconds(sess, test)
    if time_limit_seconds is None:
        return False
    started_at = sess.get("startedAt") or sess.get("started_at")
    started_dt = _parse_iso_utc(started_at)
    if started_dt is None:
        return False
    return datetime.now(timezone.utc) >= started_dt + timedelta(seconds=time_limit_seconds)


def _finalize_session(
    *,
    sess: Dict[str, Any],
    assignment_id: Optional[str] = None,
    expired: bool = False,
) -> None:
    now_ts = iso_utc_now()
    now_dt = datetime.now(timezone.utc)
    started_dt = _parse_iso_utc(sess.get("startedAt") or sess.get("started_at")) or now_dt
    time_spent_seconds = max(0, int((now_dt - started_dt).total_seconds()))

    sess_id = str(sess.get("id") or "")
    answered = int(sess.get("answered") or 0)
    limit = int(sess.get("limit") or 10)
    score = int(sess.get("score") or 0)

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "finalize_quiz_session"):
        STORE.finalize_quiz_session(
            session_id=sess_id,
            expired=bool(expired),
            completed_at=now_ts,
            time_spent_seconds=time_spent_seconds,
            answered=answered,
            limit=limit,
            score=score,
            assignment_id=assignment_id,
        )
        return

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        sessions = data.get("quiz_sessions") or []
        for idx, s in enumerate(sessions):
            if str(s.get("id") or "") != sess_id:
                continue
            s = dict(s)
            s["updatedAt"] = now_ts
            s["done"] = True
            s["expired"] = bool(expired)
            s["timeSpentSeconds"] = time_spent_seconds
            sessions[idx] = s
            data["quiz_sessions"] = sessions
            break

        if assignment_id:
            assignments = data.get("assignments") or []
            for aidx, a in enumerate(assignments):
                if str(a.get("id") or "") != str(assignment_id):
                    continue
                a = dict(a)
                a["progress"] = int(round((answered / max(1, limit)) * 100))
                a["status"] = "completed"
                a["finalScore"] = int(round((score / max(1, limit)) * 100))
                assignments[aidx] = a
                data["assignments"] = assignments
                break

        return data

    STORE.update(_apply)


def _session_start_payload(*, sess: Dict[str, Any], test_id: str, limit: int) -> Dict[str, Any]:
    answered = int(sess.get("answered") or 0)
    current = sess.get("current") or {}
    return {
        "done": bool(sess.get("done")),
        "expired": bool(sess.get("expired")),
        "test_id": test_id,
        "question": current.get("question"),
        "totalQuestions": limit,
        "questionNumber": answered + 1,
        "answered": answered,
        "remaining": max(0, limit - max(1, answered + 1)),
        "limit": limit,
        "score": int(sess.get("score") or 0),
        "startedAt": sess.get("startedAt"),
        "timeLimitSeconds": sess.get("timeLimitSeconds"),
        "expiresAt": sess.get("expiresAt"),
    }


def _best_evidence_snippet(evidence: List[str], *, correct_answer: str) -> str:
    correct = str(correct_answer or "").strip().lower()
    best = ""
    best_score = (-1, -1)  # (contains_correct, length)
    for item in evidence or []:
        snippet = str(item or "").strip()
        if not snippet:
            continue
        contains = 1 if (correct and correct in snippet.lower()) else 0
        score = (contains, len(snippet))
        if score > best_score:
            best_score = score
            best = snippet
    return best


def _find_question_evidence(quiz: Any, *, question_id: str, correct_answer: str) -> str:
    """
    Return the best source-evidence snippet for a given question id/text.
    Traverses the quiz tree and carries forward the nearest source_evidence list.
    """
    target = str(question_id or "").strip()
    if not target:
        return ""

    def _evidence_from_mini_concepts(node_dict: Dict[str, Any]) -> List[str]:
        mini_concepts = node_dict.get("mini_concepts") or node_dict.get("miniConcepts")
        if not isinstance(mini_concepts, list):
            return []
        out: List[str] = []
        for mc in mini_concepts:
            if not isinstance(mc, dict):
                continue
            ev = mc.get("source_evidence") or mc.get("sourceEvidence") or []
            if isinstance(ev, list):
                out.extend([str(e).strip() for e in ev if str(e).strip()])
            elif ev:
                out.append(str(ev).strip())
        return [e for e in out if e]

    def walk(node: Any, inherited: List[str]) -> Optional[str]:
        current_evidence = inherited
        if isinstance(node, dict):
            ev = node.get("source_evidence") or node.get("sourceEvidence")
            if isinstance(ev, list):
                current_evidence = [str(e).strip() for e in ev if str(e).strip()]

            questions = node.get("questions")
            if isinstance(questions, list):
                concept_evidence = _evidence_from_mini_concepts(node) or current_evidence
                for q in questions:
                    if not isinstance(q, dict):
                        continue
                    qid = str(q.get("id") or q.get("question") or "").strip()
                    if not qid:
                        continue
                    if qid == target:
                        return _best_evidence_snippet(concept_evidence, correct_answer=correct_answer)

            for key, value in node.items():
                if key == "questions":
                    continue
                found = walk(value, current_evidence)
                if found:
                    return found

        elif isinstance(node, list):
            for item in node:
                found = walk(item, inherited)
                if found:
                    return found

        return None

    return walk(quiz, []) or ""


@APP.post("/api/practice/retry")
def practice_retry(
    body: Dict[str, Any],
    background: BackgroundTasks,
    session: Optional[str] = Depends(_session_token),
):
    import shutil

    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")

    if _user_plan_level(user) == "free":
        _enforce_daily_limit(
            user=user,
            count_field="practice_daily_count",
            reset_field="practice_daily_reset",
            limit=2,
            error_message="Free plan is limited to 2 practice generations per day",
        )

    api_key = str(body.get("apiKey") or body.get("api_key") or "").strip()
    if not api_key and not str(os.environ.get("CEREBRAS_API_KEY") or "").strip():
        raise HTTPException(status_code=400, detail="Missing API key (or set CEREBRAS_API_KEY on the server)")

    base_test_id = str(body.get("base_test_id") or body.get("baseTestId") or body.get("test_id") or "").strip()
    if not base_test_id:
        raise HTTPException(status_code=400, detail="base_test_id required")

    base_test = next((t for t in (store.get("tests") or []) if t.get("id") == base_test_id), None)
    if not base_test:
        raise HTTPException(status_code=404, detail="Base test not found")
    if base_test.get("ownerId") != user.get("id"):
        # Allow retrying from an assigned test if this student is assigned to it.
        assigned = next(
            (
                a
                for a in (store.get("assignments") or [])
                if a.get("test_id") == base_test_id and a.get("student_id") == user.get("id")
            ),
            None,
        )
        if not assigned:
            raise HTTPException(status_code=403, detail="Forbidden")

    test_id = new_id("tst")
    job_id = new_id("job")
    job_dir = STORE.jobs_dir / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    copied = 0
    seed_quiz_json_path: Optional[str] = None
    old_job_id = str(base_test.get("jobId") or "")
    old_dir = STORE.jobs_dir / old_job_id if old_job_id else None
    if old_dir and old_dir.exists():
        for path in old_dir.iterdir():
            if path.is_file() and path.suffix.lower() in {".pdf", ".pptx", ".docx"}:
                shutil.copy2(path, job_dir / path.name)
                copied += 1

    if copied == 0:
        # If we're running with the Supabase-backed job queue, reuse the original upload references
        # stored alongside the generation job to avoid forcing the student to re-upload.
        if old_job_id and hasattr(STORE, "list_generation_job_files_for_job") and STORAGE is not None:
            try:
                files = getattr(STORE, "list_generation_job_files_for_job")(job_id=old_job_id)  # type: ignore[misc]
            except Exception:
                files = []

            if isinstance(files, list):
                for f in files:
                    if not isinstance(f, dict):
                        continue
                    bucket = str(f.get("bucket") or "").strip()
                    key = str(f.get("object_key") or f.get("key") or "").strip()
                    if not bucket or not key:
                        continue
                    try:
                        data = STORAGE.download_bytes(bucket=bucket, key=key)
                    except (ValueError, SupabaseStorageError) as exc:
                        raise HTTPException(status_code=409, detail=f"Failed to reuse original course files: {exc}") from exc
                    filename = str(f.get("filename") or Path(key).name or "upload.bin")
                    job_dir.joinpath(filename).write_bytes(data)
                    copied += 1

        # Fallback: some legacy tests may not have a stable jobId persisted; look up files by test_id.
        if copied == 0 and hasattr(STORE, "list_generation_job_files_for_test") and STORAGE is not None:
            try:
                files = getattr(STORE, "list_generation_job_files_for_test")(test_id=base_test_id)  # type: ignore[misc]
            except Exception:
                files = []

            if isinstance(files, list):
                for f in files:
                    if not isinstance(f, dict):
                        continue
                    bucket = str(f.get("bucket") or "").strip()
                    key = str(f.get("object_key") or f.get("key") or "").strip()
                    if not bucket or not key:
                        continue
                    try:
                        data = STORAGE.download_bytes(bucket=bucket, key=key)
                    except (ValueError, SupabaseStorageError) as exc:
                        raise HTTPException(status_code=409, detail=f"Failed to reuse original course files: {exc}") from exc
                    filename = str(f.get("filename") or Path(key).name or "upload.bin")
                    job_dir.joinpath(filename).write_bytes(data)
                    copied += 1

    if copied == 0:
        # Prefer server-stored course refs; allow client to supply them as a fallback.
        uris = (
            base_test.get("sourceFiles")
            or base_test.get("source_files")
            or body.get("sourceFiles")
            or body.get("source_files")
            or []
        )
        if not isinstance(uris, list):
            uris = []
        if uris and STORAGE is not None:
            for uri in uris:
                try:
                    bucket, key = parse_sb_uri(str(uri))
                    data = STORAGE.download_bytes(bucket=bucket, key=key)
                except (ValueError, SupabaseStorageError) as exc:
                    raise HTTPException(status_code=409, detail=f"Failed to reuse original course files: {exc}") from exc
                filename = Path(str(key)).name or "upload.bin"
                job_dir.joinpath(filename).write_bytes(data)
                copied += 1

        if copied == 0:
            seed_quiz_json_path = (
                (base_test.get("paths") or {}).get("quiz_json")
                or base_test.get("quizJsonPath")
                or base_test.get("quiz_json_path")
            )
            if seed_quiz_json_path:
                seed_quiz_json_path = str(seed_quiz_json_path).strip()

    if copied == 0:
        if not seed_quiz_json_path:
            raise HTTPException(status_code=409, detail="Original course files are not available on the server")

    title = str(body.get("title") or f"{base_test.get('title') or 'Practice'} (Retry)")
    question_limit = int(body.get("questionLimit") or body.get("limit") or base_test.get("questionLimit") or 10)
    model = str(body.get("model") or base_test.get("model") or "qwen-3-32b")
    kind = "practice"
    comment = str(body.get("comment") or "Practice retry")
    quiz_language = body.get("quizLanguage") or body.get("quiz_language") or base_test.get("quizLanguage")
    question_type = _normalize_question_type(
        body.get("questionType")
        or body.get("question_type")
        or base_test.get("questionType")
        or base_test.get("question_type")
    )
    mcq_ratio = _normalize_mcq_ratio(
        body.get("mcqRatio")
        or body.get("mcq_ratio")
        or base_test.get("mcqRatio")
        or base_test.get("mcq_ratio")
    )
    question_type, mcq_ratio = _resolve_question_mix(question_type, mcq_ratio)
    duration_minutes = _extract_duration_minutes(body)

    test = {
        "id": test_id,
        "jobId": job_id,
        "title": title,
        "kind": kind,
        "status": "processing",
        "questionLimit": question_limit,
        "questionType": question_type,
        "mcqRatio": mcq_ratio,
        "createdAt": iso_utc_now(),
        "ownerId": user.get("id"),
        "ownerName": user.get("fullName") or user.get("email"),
        "comment": comment,
        "model": model,
        "quizLanguage": str(quiz_language).lower().strip() if quiz_language else None,
        "durationMinutes": duration_minutes,
        "quality": None,
        "error": None,
        "paths": None,
    }
    # Carry forward course refs so further retries keep working.
    if isinstance(base_test.get("sourceFiles"), list):
        test["sourceFiles"] = base_test.get("sourceFiles")
    if isinstance(base_test.get("sourceFileNames"), list):
        test["sourceFileNames"] = base_test.get("sourceFileNames")

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("tests", []).append(test)
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "insert_test"):
        try:
            getattr(STORE, "insert_test")(test)
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to create retry test", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to create retry test (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    STORE.audit(
        actor=user.get("id"),
        action="practice_test_retry_created",
        details={"test_id": test_id, "base_test_id": base_test_id},
    )

    retry_payload = {
        "apiKey": api_key,
        "model": model,
        "quizLanguage": str(quiz_language).lower().strip() if quiz_language else None,
        "kind": kind,
        "questionLimit": question_limit,
        "rawBankQuestions": max(_default_raw_bank_questions(question_limit=question_limit, kind=kind), int(question_limit or 1)),
        "includeDifficulty": True,
        "goals": body.get("goals") if isinstance(body.get("goals"), dict) else {},
        "durationMinutes": duration_minutes,
        "questionType": question_type,
        "mcqRatio": mcq_ratio,
    }
    if seed_quiz_json_path:
        retry_payload["seedQuizJsonPath"] = seed_quiz_json_path

    submit_generation_job(
        job_id=job_id,
        job_dir=job_dir,
        payload=retry_payload,
        test_id=test_id,
        on_update=_test_update,
    )

    return {"test": test}


@APP.post("/api/practice/start")
def practice_start(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    test_id = str(body.get("test_id") or "")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    limit = int(test.get("questionLimit") or 10)

    sessions = store.get("quiz_sessions") or []
    existing = next(
        (
            s
            for s in sessions
            if s.get("type") == "practice"
            and s.get("test_id") == test_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if existing:
        if _session_is_expired(existing, test):
            _finalize_session(sess=existing, expired=True)
            return {
                "done": True,
                "expired": True,
                "test_id": test_id,
                "answered": int(existing.get("answered") or 0),
                "remaining": 0,
                "limit": int(existing.get("limit") or limit),
                "score": int(existing.get("score") or 0),
                "startedAt": existing.get("startedAt"),
                "timeLimitSeconds": existing.get("timeLimitSeconds"),
                "expiresAt": existing.get("expiresAt"),
            }

        tls = _session_time_limit_seconds(existing, test)
        if tls and not existing.get("timeLimitSeconds"):
            expires_at = _compute_expires_at(str(existing.get("startedAt") or iso_utc_now()), tls)
            if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_quiz_session_time_limit"):
                STORE.patch_quiz_session_time_limit(
                    session_id=str(existing.get("id") or ""), time_limit_seconds=tls, expires_at=expires_at
                )
                existing = dict(existing)
                existing["timeLimitSeconds"] = tls
                if expires_at:
                    existing["expiresAt"] = expires_at
            else:

                def _patch(data: Dict[str, Any]) -> Dict[str, Any]:
                    sessions = data.get("quiz_sessions") or []
                    for idx, s in enumerate(sessions):
                        if s.get("id") != existing.get("id"):
                            continue
                        s = dict(s)
                        s["timeLimitSeconds"] = tls
                        expires_at = _compute_expires_at(str(s.get("startedAt") or iso_utc_now()), tls)
                        if expires_at:
                            s["expiresAt"] = expires_at
                        sessions[idx] = s
                        data["quiz_sessions"] = sessions
                        break
                    return data

                STORE.update(_patch)
                store = STORE.load()
                existing = next((s for s in (store.get("quiz_sessions") or []) if s.get("id") == existing.get("id")), existing)

        return _session_start_payload(sess=existing, test_id=test_id, limit=limit)

    quiz = _load_quiz_json(test)
    picked = _pick_first_question(quiz)
    started_at = iso_utc_now()
    time_limit_seconds = (_test_duration_minutes(test) or 0) * 60 or None
    sess = {
        "id": new_id("ses"),
        "type": "practice",
        "user_id": user.get("id"),
        "test_id": test_id,
        "limit": limit,
        "answered": 0,
        "score": 0,
        "asked": [],
        "responses": [],
        "current": {
            "question": picked["question"],
            "position": picked["position"],
        },
        "startedAt": started_at,
        "updatedAt": started_at,
        "timeLimitSeconds": time_limit_seconds,
        "expiresAt": _compute_expires_at(started_at, time_limit_seconds) if time_limit_seconds else None,
        "done": False,
    }

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("quiz_sessions", []).insert(0, sess)
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_practice_quiz_session"):
        try:
            getattr(STORE, "create_practice_quiz_session")(
                session_id=str(sess.get("id") or ""),
                test_id=test_id,
                user_id=str(user.get("id") or ""),
                question_limit=limit,
                started_at=str(sess.get("startedAt") or started_at),
                current_question=picked["question"],
                current_position=str(picked.get("position") or ""),
                time_limit_seconds=time_limit_seconds,
                expires_at=sess.get("expiresAt"),
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to start practice session", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to start session (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    return _session_start_payload(sess=sess, test_id=test_id, limit=limit)


@APP.post("/api/practice/answer")
def practice_answer(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    test_id = str(body.get("test_id") or "")
    student_answer = str(body.get("student_answer") or "")
    time_taken_seconds = float(body.get("time_taken_seconds") or 0.0)
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    quiz = _load_quiz_json(test)

    sessions = store.get("quiz_sessions") or []
    sess = next(
        (
            s
            for s in sessions
            if s.get("type") == "practice"
            and s.get("test_id") == test_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if not sess:
        raise HTTPException(status_code=409, detail="No active practice session")
    if _session_is_expired(sess, test):
        _finalize_session(sess=sess, expired=True)
        return {
            "expired": True,
            "done": True,
            "answered": int(sess.get("answered") or 0),
            "remaining": 0,
            "limit": int(sess.get("limit") or 10),
            "score": int(sess.get("score") or 0),
            "next_question": None,
            "test_id": test_id,
        }

    current = sess.get("current") or {}
    qobj = current.get("question") or {}
    position = str(current.get("position") or "")
    qid = str(qobj.get("id") or qobj.get("question") or "")
    difficulty = str(qobj.get("difficulty") or "medium")
    correct_answer = str(qobj.get("correct_answer") or qobj.get("correctAnswer") or "")
    question_type = _normalize_question_type(qobj.get("question_type") or qobj.get("questionType"))
    options = qobj.get("options") or []
    if question_type == "mcq" and (not isinstance(options, list) or len(options) == 0):
        question_type = "open"

    evaluation = ENGINES.evaluate(
        question=str(qobj.get("question") or ""),
        correct_answer=correct_answer,
        student_answer=student_answer,
        time_taken_seconds=time_taken_seconds,
        expected_time_seconds=_expected_time_for_difficulty(difficulty),
        difficulty=difficulty,
        position=position,
        question_type=question_type,
        question_id=qid or None,
    )
    mastery = ENGINES.mastery(evaluation)
    is_correct = bool((evaluation.get("metrics") or {}).get("is_correct"))
    response_item = {"ts": iso_utc_now(), "position": position, "evaluation": evaluation, "mastery": mastery}
    evidence = _find_question_evidence(quiz, question_id=qid, correct_answer=correct_answer)
    evidence = _find_question_evidence(quiz, question_id=qid, correct_answer=correct_answer)

    asked: List[str] = list(sess.get("asked") or [])
    asked.append(qid or str(qobj.get("question") or ""))
    answered = int(sess.get("answered") or 0) + 1
    limit = int(sess.get("limit") or 10)
    score = int(sess.get("score") or 0) + (1 if is_correct else 0)
    done = answered >= limit

    next_question = None
    if not done:
        rec = ENGINES.recommend(quiz=quiz, evaluation=evaluation, mastery=mastery, exclude_questions=asked)
        next_question = rec.get("selected_question")
        next_position = rec.get("position") or ""
    else:
        next_position = ""

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        sessions = data.get("quiz_sessions") or []
        for idx, s in enumerate(sessions):
            if s.get("id") != sess.get("id"):
                continue
            s = dict(s)
            tls = _session_time_limit_seconds(sess, test)
            if tls and not s.get("timeLimitSeconds"):
                s["timeLimitSeconds"] = tls
                expires_at = _compute_expires_at(str(s.get("startedAt") or iso_utc_now()), tls)
                if expires_at:
                    s["expiresAt"] = expires_at
            s["asked"] = asked
            s["answered"] = answered
            s["score"] = score
            s["updatedAt"] = iso_utc_now()
            s["done"] = done
            s.setdefault("responses", []).append(response_item)
            if next_question:
                s["current"] = {"question": next_question, "position": next_position}
            sessions[idx] = s
            data["quiz_sessions"] = sessions
            return data
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "record_practice_answer"):
        tls = _session_time_limit_seconds(sess, test)
        expires_at = _compute_expires_at(str(sess.get("startedAt") or iso_utc_now()), tls) if tls else None
        try:
            getattr(STORE, "record_practice_answer")(
                session_id=str(sess.get("id") or ""),
                answered=answered,
                limit=limit,
                score=score,
                asked_question_ids=asked,
                response_item=response_item,
                next_question=next_question if not done else None,
                next_position=next_position,
                time_limit_seconds=tls,
                expires_at=expires_at,
                done=done,
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to record practice answer", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to submit answer (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    if done:
        _finalize_session(sess={**sess, "answered": answered, "limit": limit, "score": score}, expired=False)

    # Emit memory event for the answer (Phase 4 integration)
    try:
        _emit_memory_event_for_answer(
            student_id=str(user.get("id") or ""),
            session_id=str(sess.get("id") or ""),
            test_id=test_id,
            assignment_id="",
            evaluation=evaluation,
            mastery=mastery,
        )
    except Exception:
        # Don't fail the response if memory event emission fails
        pass

    xp_base = int((store.get("config") or {}).get("gamification", {}).get("xp_base", 10))
    bonus_xp = int(round(xp_base * 0.2)) if is_correct else 0
    xp_awarded = xp_base + bonus_xp
    xp_total = 200 + answered * 5 + score * 9
    level = max(1, int(xp_total // 100) + 1)
    achievements_unlocked = ["First Question"] if answered == 1 else []

    return {
        "expired": False,
        "evaluation": evaluation,
        "mastery": mastery,
        "evidence": evidence,
        "answered": answered,
        "remaining": max(0, limit - answered),
        "limit": limit,
        "score": score,
        "done": done,
        "next_question": next_question,
        "xp_awarded": xp_awarded,
        "bonus_xp": bonus_xp,
        "xp_total": xp_total,
        "level": level,
        "achievements_unlocked": achievements_unlocked,
        "test_id": test_id,
    }


@APP.post("/api/sessions/start")
def assigned_start(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    assignment_id = str(body.get("assignment_id") or "")
    assignment = next((a for a in (store.get("assignments") or []) if a.get("id") == assignment_id), None)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if user.get("role") != "student" or assignment.get("student_id") != user.get("id"):
        raise HTTPException(status_code=403, detail="Forbidden")
    if not _is_school_plan(_user_plan_level(user)):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    test_id = str(assignment.get("test_id") or "")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    limit = int(test.get("questionLimit") or 10)

    sessions = store.get("quiz_sessions") or []
    existing = next(
        (
            s
            for s in sessions
            if s.get("type") == "assigned"
            and s.get("assignment_id") == assignment_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if existing:
        if _session_is_expired(existing, test):
            _finalize_session(sess=existing, assignment_id=assignment_id, expired=True)
            return {
                "done": True,
                "expired": True,
                "assignment_id": assignment_id,
                "test_id": test_id,
                "answered": int(existing.get("answered") or 0),
                "limit": int(existing.get("limit") or limit),
                "score": int(existing.get("score") or 0),
                "startedAt": existing.get("startedAt"),
                "timeLimitSeconds": existing.get("timeLimitSeconds"),
                "expiresAt": existing.get("expiresAt"),
            }

        tls = _session_time_limit_seconds(existing, test)
        if tls and not existing.get("timeLimitSeconds"):
            expires_at = _compute_expires_at(str(existing.get("startedAt") or iso_utc_now()), tls)
            if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "patch_quiz_session_time_limit"):
                STORE.patch_quiz_session_time_limit(session_id=str(existing.get("id") or ""), time_limit_seconds=tls, expires_at=expires_at)
                existing = dict(existing)
                existing["timeLimitSeconds"] = tls
                if expires_at:
                    existing["expiresAt"] = expires_at
            else:

                def _patch(data: Dict[str, Any]) -> Dict[str, Any]:
                    sessions = data.get("quiz_sessions") or []
                    for idx, s in enumerate(sessions):
                        if s.get("id") != existing.get("id"):
                            continue
                        s = dict(s)
                        s["timeLimitSeconds"] = tls
                        expires_at = _compute_expires_at(str(s.get("startedAt") or iso_utc_now()), tls)
                        if expires_at:
                            s["expiresAt"] = expires_at
                        sessions[idx] = s
                        data["quiz_sessions"] = sessions
                        break
                    return data

                STORE.update(_patch)
                store = STORE.load()
                existing = next(
                    (s for s in (store.get("quiz_sessions") or []) if s.get("id") == existing.get("id")), existing
                )

        current = existing.get("current") or {}
        answered = int(existing.get("answered") or 0)
        return {
            "done": bool(existing.get("done")),
            "expired": bool(existing.get("expired")),
            "assignment_id": assignment_id,
            "test_id": test_id,
            "question": current.get("question"),
            "totalQuestions": limit,
            "questionNumber": answered + 1,
            "answered": answered,
            "score": int(existing.get("score") or 0),
            "startedAt": existing.get("startedAt"),
            "timeLimitSeconds": existing.get("timeLimitSeconds"),
            "expiresAt": existing.get("expiresAt"),
        }

    quiz = _load_quiz_json(test)
    picked = _pick_first_question(quiz)
    started_at = iso_utc_now()
    time_limit_seconds = (_test_duration_minutes(test) or 0) * 60 or None
    sess = {
        "id": new_id("ses"),
        "type": "assigned",
        "user_id": user.get("id"),
        "assignment_id": assignment_id,
        "test_id": test_id,
        "limit": limit,
        "answered": 0,
        "score": 0,
        "asked": [],
        "responses": [],
        "current": {"question": picked["question"], "position": picked["position"]},
        "startedAt": started_at,
        "updatedAt": started_at,
        "timeLimitSeconds": time_limit_seconds,
        "expiresAt": _compute_expires_at(started_at, time_limit_seconds) if time_limit_seconds else None,
        "done": False,
    }

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        data.setdefault("quiz_sessions", []).insert(0, sess)
        for idx, a in enumerate(data.get("assignments") or []):
            if a.get("id") == assignment_id:
                a = dict(a)
                a["status"] = "in_progress"
                a["progress"] = 0
                (data.get("assignments") or [])[idx] = a
                break
        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "create_assigned_quiz_session"):
        try:
            STORE.create_assigned_quiz_session(
                session_id=str(sess.get("id") or ""),
                test_id=test_id,
                user_id=str(user.get("id") or ""),
                assignment_id=assignment_id,
                question_limit=limit,
                started_at=str(sess.get("startedAt") or started_at),
                current_question=picked["question"],
                current_position=str(picked.get("position") or ""),
                time_limit_seconds=time_limit_seconds,
                expires_at=sess.get("expiresAt"),
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to start assigned session", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to start quiz session (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    return {
        "done": False,
        "expired": False,
        "assignment_id": assignment_id,
        "test_id": test_id,
        "question": picked["question"],
        "totalQuestions": limit,
        "questionNumber": 1,
        "answered": 0,
        "score": 0,
        "startedAt": sess.get("startedAt"),
        "timeLimitSeconds": sess.get("timeLimitSeconds"),
        "expiresAt": sess.get("expiresAt"),
    }


@APP.post("/api/sessions/submit-answer")
def assigned_answer(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    assignment_id = str(body.get("assignment_id") or "")
    student_answer = str(body.get("student_answer") or "")
    time_taken_seconds = float(body.get("time_taken_seconds") or 0.0)
    assignment = next((a for a in (store.get("assignments") or []) if a.get("id") == assignment_id), None)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if user.get("role") != "student" or assignment.get("student_id") != user.get("id"):
        raise HTTPException(status_code=403, detail="Forbidden")
    test_id = str(assignment.get("test_id") or "")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")
    quiz = _load_quiz_json(test)

    sessions = store.get("quiz_sessions") or []
    sess = next(
        (
            s
            for s in sessions
            if s.get("type") == "assigned"
            and s.get("assignment_id") == assignment_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if not sess:
        raise HTTPException(status_code=409, detail="No active session")
    if _session_is_expired(sess, test):
        _finalize_session(sess=sess, assignment_id=assignment_id, expired=True)
        return {
            "expired": True,
            "done": True,
            "answered": int(sess.get("answered") or 0),
            "limit": int(sess.get("limit") or 10),
            "score": int(sess.get("score") or 0),
            "next_question": None,
            "test_id": test_id,
        }

    current = sess.get("current") or {}
    qobj = current.get("question") or {}
    position = str(current.get("position") or "")
    qid = str(qobj.get("id") or qobj.get("question") or "")
    difficulty = str(qobj.get("difficulty") or "medium")
    correct_answer = str(qobj.get("correct_answer") or qobj.get("correctAnswer") or "")
    question_type = _normalize_question_type(qobj.get("question_type") or qobj.get("questionType"))
    options = qobj.get("options") or []
    if question_type == "mcq" and (not isinstance(options, list) or len(options) == 0):
        question_type = "open"

    evaluation = ENGINES.evaluate(
        question=str(qobj.get("question") or ""),
        correct_answer=correct_answer,
        student_answer=student_answer,
        time_taken_seconds=time_taken_seconds,
        expected_time_seconds=_expected_time_for_difficulty(difficulty),
        difficulty=difficulty,
        position=position,
        question_type=question_type,
        question_id=qid or None,
    )
    mastery = ENGINES.mastery(evaluation)
    is_correct = bool((evaluation.get("metrics") or {}).get("is_correct"))
    response_item = {"ts": iso_utc_now(), "position": position, "evaluation": evaluation, "mastery": mastery}

    asked: List[str] = list(sess.get("asked") or [])
    asked.append(qid or str(qobj.get("question") or ""))
    answered = int(sess.get("answered") or 0) + 1
    limit = int(sess.get("limit") or 10)
    score = int(sess.get("score") or 0) + (1 if is_correct else 0)
    done = answered >= limit

    next_question = None
    if not done:
        rec = ENGINES.recommend(quiz=quiz, evaluation=evaluation, mastery=mastery, exclude_questions=asked)
        next_question = rec.get("selected_question")
        next_position = rec.get("position") or ""
    else:
        next_position = ""

    def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
        sessions = data.get("quiz_sessions") or []
        for idx, s in enumerate(sessions):
            if s.get("id") != sess.get("id"):
                continue
            s = dict(s)
            tls = _session_time_limit_seconds(sess, test)
            if tls and not s.get("timeLimitSeconds"):
                s["timeLimitSeconds"] = tls
                expires_at = _compute_expires_at(str(s.get("startedAt") or iso_utc_now()), tls)
                if expires_at:
                    s["expiresAt"] = expires_at
            s["asked"] = asked
            s["answered"] = answered
            s["score"] = score
            s["updatedAt"] = iso_utc_now()
            s["done"] = done
            s.setdefault("responses", []).append(response_item)
            if next_question:
                s["current"] = {"question": next_question, "position": next_position}
            sessions[idx] = s
            data["quiz_sessions"] = sessions
            break

        assignments = data.get("assignments") or []
        for idx, a in enumerate(assignments):
            if a.get("id") != assignment_id:
                continue
            a = dict(a)
            a["progress"] = int(round((answered / max(1, limit)) * 100))
            if done:
                a["status"] = "completed"
                a["finalScore"] = int(round((score / max(1, limit)) * 100))
            assignments[idx] = a
            data["assignments"] = assignments
            break

        return data

    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "record_assigned_answer"):
        tls = _session_time_limit_seconds(sess, test)
        expires_at = _compute_expires_at(str(sess.get("startedAt") or iso_utc_now()), tls) if tls else None
        try:
            STORE.record_assigned_answer(
                session_id=str(sess.get("id") or ""),
                assignment_id=assignment_id,
                answered=answered,
                limit=limit,
                score=score,
                asked_question_ids=asked,
                response_item=response_item,
                next_question=next_question if not done else None,
                next_position=next_position,
                time_limit_seconds=tls,
                expires_at=expires_at,
                done=done,
            )
        except Exception as exc:
            logging.getLogger("EFAIX").error("Failed to record assigned answer", exc_info=exc)
            raise HTTPException(status_code=503, detail="Failed to submit answer (storage temporarily unavailable)")
    else:
        STORE.update(_apply)
    if done:
        _finalize_session(
            sess={**sess, "answered": answered, "limit": limit, "score": score},
            assignment_id=assignment_id,
            expired=False,
        )

    # Emit memory event for the answer (Phase 4 integration)
    try:
        _emit_memory_event_for_answer(
            student_id=str(user.get("id") or ""),
            session_id=str(sess.get("id") or ""),
            test_id=test_id,
            assignment_id=assignment_id,
            evaluation=evaluation,
            mastery=mastery,
        )
    except Exception:
        # Don't fail the response if memory event emission fails
        pass

    xp_base = int((store.get("config") or {}).get("gamification", {}).get("xp_base", 10))
    bonus_xp = int(round(xp_base * 0.2)) if is_correct else 0
    xp_awarded = xp_base + bonus_xp
    xp_total = 200 + answered * 5 + score * 9
    level = max(1, int(xp_total // 100) + 1)
    achievements_unlocked = ["First Question"] if answered == 1 else []

    return {
        "expired": False,
        "evaluation": evaluation,
        "mastery": mastery,
        "evidence": evidence,
        "answered": answered,
        "limit": limit,
        "score": score,
        "done": done,
        "next_question": next_question,
        "xp_awarded": xp_awarded,
        "bonus_xp": bonus_xp,
        "xp_total": xp_total,
        "level": level,
        "achievements_unlocked": achievements_unlocked,
        "test_id": test_id,
    }


@APP.post("/api/practice/submit")
def practice_submit(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    test_id = str(body.get("test_id") or "")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")

    sessions = store.get("quiz_sessions") or []
    sess = next(
        (
            s
            for s in sessions
            if s.get("type") == "practice"
            and s.get("test_id") == test_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if not sess:
        return {"done": True, "expired": False, "answered": 0, "remaining": 0, "limit": 0, "score": 0, "test_id": test_id}

    expired = _session_is_expired(sess, test)
    _finalize_session(sess=sess, expired=expired)
    return {
        "done": True,
        "expired": bool(expired),
        "answered": int(sess.get("answered") or 0),
        "remaining": 0,
        "limit": int(sess.get("limit") or 10),
        "score": int(sess.get("score") or 0),
        "test_id": test_id,
    }


@APP.post("/api/sessions/submit")
def assigned_submit(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    assignment_id = str(body.get("assignment_id") or "")
    assignment = next((a for a in (store.get("assignments") or []) if a.get("id") == assignment_id), None)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if user.get("role") != "student" or assignment.get("student_id") != user.get("id"):
        raise HTTPException(status_code=403, detail="Forbidden")
    if not _is_school_plan(_user_plan_level(user)):
        raise HTTPException(status_code=403, detail="Assigned tests are only available for school plans")
    test_id = str(assignment.get("test_id") or "")
    test = next((t for t in (store.get("tests") or []) if t.get("id") == test_id), None)
    if not test:
        raise HTTPException(status_code=404, detail="Test not found")

    sessions = store.get("quiz_sessions") or []
    sess = next(
        (
            s
            for s in sessions
            if s.get("type") == "assigned"
            and s.get("assignment_id") == assignment_id
            and s.get("user_id") == user.get("id")
            and not s.get("done")
        ),
        None,
    )
    if not sess:
        return {"done": True, "expired": False, "answered": 0, "limit": 0, "score": 0, "test_id": test_id}

    expired = _session_is_expired(sess, test)
    _finalize_session(sess=sess, assignment_id=assignment_id, expired=expired)
    return {
        "done": True,
        "expired": bool(expired),
        "answered": int(sess.get("answered") or 0),
        "limit": int(sess.get("limit") or 10),
        "score": int(sess.get("score") or 0),
        "test_id": test_id,
    }


@APP.get("/api/student/overview")
def student_overview(session: Optional[str] = Depends(_session_token)):
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "student_dashboard_snapshot"):
        user = _require_user({"users": []}, session)
        store = getattr(STORE, "student_dashboard_snapshot")(
            user_id=str(user.get("id") or ""),
            response_limit=_student_dashboard_response_limit(),
        )
    else:
        store = STORE.load()
        user = _require_user(store, session)
    if user.get("role") != "student":
        return {}
    plan_level = _user_plan_level(user)
    user_id = str(user.get("id") or "")
    assignments = [a for a in (store.get("assignments") or []) if a.get("student_id") == user_id]
    if not _is_school_plan(plan_level):
        assignments = []
    quiz_sessions = [s for s in (store.get("quiz_sessions") or []) if s.get("user_id") == user_id]
    completed_assignments = [a for a in assignments if a.get("status") == "completed"]
    completed_practice = [s for s in quiz_sessions if s.get("type") == "practice" and s.get("done")]

    responses = _iter_user_responses(store, user_id=user_id)
    agg = _aggregate_concept_mastery(responses)
    concept_avg = agg.get("concept_avg") or {}
    overall = agg.get("overall")
    sorted_concepts = sorted(concept_avg.items(), key=lambda kv: kv[1])
    weak = [{"concept": c, "mastery": round(v, 1)} for c, v in sorted_concepts[:3]]
    strong = [{"concept": c, "mastery": round(v, 1)} for c, v in sorted_concepts[-3:][::-1]]
    if plan_level == "free":
        weak = []
        strong = []

    # Streak = consecutive active days (UTC) with at least one answered question.
    # Use responses timestamps instead of session fields because storage backends
    # may represent session state differently (legacy JSON vs Supabase tables).
    def _parse_dt(value: Any) -> Optional[datetime]:
        raw = str(value or "").strip()
        if not raw:
            return None
        try:
            # Accept "Z" suffix.
            return datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except Exception:
            return None

    activity_dates: set = set()
    last_active_at: Optional[str] = None
    last_dt: Optional[datetime] = None
    for r in responses:
        dt = _parse_dt(r.get("ts"))
        if not dt:
            continue
        dt_utc = dt.astimezone(timezone.utc)
        activity_dates.add(dt_utc.date())
        if last_dt is None or dt_utc > last_dt:
            last_dt = dt_utc
            last_active_at = dt_utc.isoformat().replace("+00:00", "Z")

    def _current_streak(dates: set, anchor: Optional[datetime]) -> int:
        if not dates or not anchor:
            return 0
        streak = 0
        day = anchor.date()
        while day in dates:
            streak += 1
            day = day - timedelta(days=1)
        return streak

    def _longest_streak(dates: set) -> int:
        if not dates:
            return 0
        ordered = sorted(dates)
        best = 1
        run = 1
        for prev, cur in zip(ordered, ordered[1:]):
            if cur == prev + timedelta(days=1):
                run += 1
                best = max(best, run)
            else:
                run = 1
        return best

    current_streak = _current_streak(activity_dates, last_dt)
    longest_streak = _longest_streak(activity_dates)
    streak_payload = {
        "days": current_streak,
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "freeze_tokens": 0,
        "last_active_at": last_active_at,
    }

    xp_total = 200 + len(completed_practice) * 25 + len(completed_assignments) * 40
    level = max(1, int(xp_total // 100) + 1)

    pending_assignment = next((a for a in assignments if a.get("status") != "completed"), None)
    continue_item = None
    if pending_assignment:
        continue_item = {"type": "assignment", "assignment_id": pending_assignment.get("id"), "test_id": pending_assignment.get("test_id")}

    concept_progress = [{"concept": c, "mastery": round(v, 1)} for c, v in sorted_concepts]
    if plan_level == "free":
        concept_progress = []

    # 7-day progress series (UTC): one point per day for the UI chart.
    # Uses responses timestamps and mastery/accuracy signals so it works for both
    # legacy JSON storage and Supabase-backed storage.
    today_utc = datetime.now(timezone.utc).date()
    last_7_days = [today_utc - timedelta(days=offset) for offset in range(6, -1, -1)]
    buckets: Dict[date, Dict[str, Any]] = {d: {"count": 0, "correct": 0, "scores": []} for d in last_7_days}

    for r in responses:
        dt = _parse_dt(r.get("ts"))
        if not dt:
            continue
        d = dt.astimezone(timezone.utc).date()
        if d not in buckets:
            continue
        bucket = buckets[d]
        bucket["count"] = int(bucket.get("count") or 0) + 1

        evaluation = r.get("evaluation") or {}
        metrics = evaluation.get("metrics") or {}
        is_correct = metrics.get("is_correct")
        if is_correct is True:
            bucket["correct"] = int(bucket.get("correct") or 0) + 1

        mastery_obj = r.get("mastery") or {}
        score = mastery_obj.get("mastery_score")
        if isinstance(score, (int, float)):
            bucket["scores"].append(float(score))
        elif is_correct in (True, False):
            # Fallback if mastery_score is missing: treat correctness as mastery proxy.
            bucket["scores"].append(100.0 if is_correct else 0.0)

    progress: List[Dict[str, Any]] = []
    for d in last_7_days:
        bucket = buckets[d]
        count = int(bucket.get("count") or 0)
        correct = int(bucket.get("correct") or 0)
        accuracy = round((correct / count) * 100, 1) if count else 0.0
        scores = bucket.get("scores") or []
        mastery_day = round(sum(scores) / len(scores), 1) if scores else 0.0
        progress.append(
            {
                "date": d.isoformat(),
                "questions": count,
                "correct": correct,
                "accuracy": accuracy,
                "mastery": mastery_day,
            }
        )

    def _has_quiz_json(test: Dict[str, Any]) -> bool:
        paths = test.get("paths") if isinstance(test.get("paths"), dict) else {}
        return bool(
            (paths or {}).get("quiz_json")
            or test.get("quizJsonPath")
            or test.get("quiz_json_path")
            or test.get("quiz_json")
        )

    def _test_dt(test: Dict[str, Any]) -> Optional[datetime]:
        return _parse_iso_utc(test.get("createdAt") or test.get("created_at") or test.get("created"))

    base_test_id = None
    practice_candidates = [
        t
        for t in (store.get("tests") or [])
        if t.get("kind") == "practice" and t.get("ownerId") == user.get("id") and _has_quiz_json(t)
    ]
    practice_candidates.sort(key=lambda t: _test_dt(t) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    if practice_candidates:
        base_test_id = practice_candidates[0].get("id")
    else:
        assigned_test_ids = [a.get("test_id") for a in assignments if a.get("test_id")]
        tests_by_id = {t.get("id"): t for t in (store.get("tests") or []) if t.get("id")}
        assigned_candidates = [tests_by_id.get(tid) for tid in assigned_test_ids]
        assigned_candidates = [t for t in assigned_candidates if isinstance(t, dict) and _has_quiz_json(t)]
        assigned_candidates.sort(key=lambda t: _test_dt(t) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
        if assigned_candidates:
            base_test_id = assigned_candidates[0].get("id")

    gamification_payload = {
        "xp_total": xp_total,
        "level": level,
        "streak": streak_payload,
        "next_badge": {"name": "Rising Star", "description": "Reach level 4"} if level < 4 else None,
        "achievements": [],
    }
    if plan_level == "free":
        gamification_payload = {}

    return {
        "mastery": {"overall": overall, "weak": weak, "strong": strong},
        "streak": streak_payload,
        "gamification": gamification_payload,
        "continue": continue_item,
        "progress": progress,
        "concept_progress": concept_progress,
        "base_test_id": base_test_id,
    }


@APP.get("/api/student/plan")
def student_plan(session: Optional[str] = Depends(_session_token)):
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "student_dashboard_snapshot"):
        user = _require_user({"users": []}, session)
        store = getattr(STORE, "student_dashboard_snapshot")(
            user_id=str(user.get("id") or ""),
            response_limit=_student_dashboard_response_limit(),
        )
    else:
        store = STORE.load()
        user = _require_user(store, session)
    if user.get("role") != "student":
        return {"actions": []}
    assignments = [a for a in (store.get("assignments") or []) if a.get("student_id") == user.get("id")]
    if not _is_school_plan(_user_plan_level(user)):
        assignments = []
    pending = next((a for a in assignments if a.get("status") != "completed"), None)
    responses = _iter_user_responses(store, user_id=str(user.get("id") or ""))
    agg = _aggregate_concept_mastery(responses)
    weakest = None
    concept_avg = agg.get("concept_avg") or {}
    if concept_avg:
        weakest = sorted(concept_avg.items(), key=lambda kv: kv[1])[0][0]

    def _has_quiz_json(test: Dict[str, Any]) -> bool:
        paths = test.get("paths") if isinstance(test.get("paths"), dict) else {}
        return bool(
            (paths or {}).get("quiz_json")
            or test.get("quizJsonPath")
            or test.get("quiz_json_path")
            or test.get("quiz_json")
        )

    def _test_dt(test: Dict[str, Any]) -> Optional[datetime]:
        return _parse_iso_utc(test.get("createdAt") or test.get("created_at") or test.get("created"))

    base_test_id = None
    # Prefer most recent student-owned practice test.
    practice_candidates = [
        t
        for t in (store.get("tests") or [])
        if t.get("kind") == "practice" and t.get("ownerId") == user.get("id") and _has_quiz_json(t)
    ]
    practice_candidates.sort(key=lambda t: _test_dt(t) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    if practice_candidates:
        base_test_id = practice_candidates[0].get("id")
    else:
        # Fallback to most recent assigned test the student can access.
        assigned_candidates: List[Dict[str, Any]] = []
        if _is_school_plan(_user_plan_level(user)):
            assigned_test_ids = [
                a.get("test_id")
                for a in (store.get("assignments") or [])
                if a.get("student_id") == user.get("id") and a.get("test_id")
            ]
            tests_by_id = {t.get("id"): t for t in (store.get("tests") or []) if t.get("id")}
            assigned_candidates = [tests_by_id.get(tid) for tid in assigned_test_ids]
            assigned_candidates = [t for t in assigned_candidates if isinstance(t, dict) and _has_quiz_json(t)]
            assigned_candidates.sort(key=lambda t: _test_dt(t) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
        if assigned_candidates:
            base_test_id = assigned_candidates[0].get("id")
    actions: List[Dict[str, Any]] = []
    if pending:
        actions.append({"id": "resume_assignment", "label": "Finish your assigned quiz", "reason": "Keep momentum", "cta": f"resume_assignment:{pending.get('id')}"})
    actions.append({"id": "start_practice", "label": "Start a practice session", "reason": "Boost mastery", "cta": "start_practice"})
    if weakest and base_test_id:
        actions.append(
            {
                "id": "practice_concept",
                "label": f"Practice {weakest}",
                "reason": "Weak concept",
                "cta": f"practice_concept:{weakest}",
                "base_test_id": base_test_id,
            }
        )
    return {"actions": actions[:3]}


@APP.get("/api/student/practice/history")
def practice_history(session: Optional[str] = Depends(_session_token)):
    if getattr(STORE, "backend_kind", "") == "supabase" and hasattr(STORE, "student_practice_history_snapshot"):
        user = _require_user({"users": []}, session)
        if user.get("role") != "student":
            return {"sessions": []}
        rows = getattr(STORE, "student_practice_history_snapshot")(user_id=str(user.get("id") or ""))
        out = []
        for row in rows[:20]:
            if not isinstance(row, dict):
                continue
            responses = row.get("responses") or []
            agg = _aggregate_concept_mastery(responses)
            concept_avg = agg.get("concept_avg") or {}
            sorted_concepts = sorted(concept_avg.items(), key=lambda kv: kv[1])
            weaknesses = [c for c, v in sorted_concepts[:2] if v < 65]
            if not weaknesses and sorted_concepts:
                weaknesses = [c for c, _v in sorted_concepts[:2]]
            strengths = [c for c, v in sorted_concepts[-2:] if v >= 70]
            out.append(
                {
                    "id": row.get("id"),
                    "test_id": row.get("test_id"),
                    "title": row.get("title") or "Practice",
                    "completed_at": row.get("completed_at"),
                    "question_count": row.get("question_count"),
                    "time_spent": row.get("time_spent"),
                    "score": row.get("score"),
                    "strengths": strengths,
                    "weaknesses": weaknesses,
                }
            )
        return {"sessions": out}

    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        return {"sessions": []}
    sessions = [s for s in (store.get("quiz_sessions") or []) if s.get("type") == "practice" and s.get("user_id") == user.get("id") and s.get("done")]
    tests_by_id = {t.get("id"): t for t in (store.get("tests") or [])}
    out = []
    for s in sessions[:20]:
        tid = s.get("test_id")
        test = tests_by_id.get(tid) or {}
        responses = s.get("responses") or []
        agg = _aggregate_concept_mastery(responses)
        concept_avg = agg.get("concept_avg") or {}
        sorted_concepts = sorted(concept_avg.items(), key=lambda kv: kv[1])
        weaknesses = [c for c, v in sorted_concepts[:2] if v < 65]
        if not weaknesses and sorted_concepts:
            weaknesses = [c for c, _v in sorted_concepts[:2]]
        strengths = [c for c, v in sorted_concepts[-2:] if v >= 70]
        out.append(
            {
                "id": s.get("id"),
                "test_id": s.get("test_id"),
                "title": test.get("title") or "Practice",
                "completed_at": s.get("updatedAt"),
                "question_count": s.get("limit"),
                "time_spent": max(1, int(s.get("answered") or 0)),
                "score": int(round((int(s.get("score") or 0) / max(1, int(s.get("limit") or 1))) * 100)),
                "strengths": strengths,
                "weaknesses": weaknesses,
            }
        )
    return {"sessions": out}


@APP.get("/api/reports/insights")
def reports_insights(
    test_id: Optional[str] = Query(default=None),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_user(store, session)
    if _user_plan_level(user) == "free" and not _is_superadmin(user):
        raise HTTPException(status_code=403, detail="Upgrade to Pro to access weaknesses insights")
    role = str(user.get("role") or "").strip().lower()
    allowed_user_ids: Optional[set[str]] = None
    if role == "student":
        allowed_user_ids = {str(user.get("id") or "")}
    elif role == "teacher":
        teacher_id = str(user.get("id") or "")
        allowed_user_ids = {
            str(sid)
            for c in (store.get("classes") or [])
            if teacher_id in (c.get("teachers") or [])
            for sid in (c.get("students") or [])
        }
    elif role == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        allowed_user_ids = {
            str(u.get("id") or "")
            for u in (store.get("users") or [])
            if _user_school_id(u) == actor_school_id
        }

    def _iter_responses() -> Iterable[Dict[str, Any]]:
        for sess in store.get("quiz_sessions") or []:
            if test_id and sess.get("test_id") != test_id:
                continue
            if allowed_user_ids is not None and str(sess.get("user_id") or "") not in allowed_user_ids:
                continue
            for r in (sess.get("responses") or []):
                if isinstance(r, dict):
                    yield r

    agg = _aggregate_concept_mastery(_iter_responses())
    concept_avg = agg.get("concept_avg") or {}
    incorrect = agg.get("incorrect") or {}
    concept_mastery = [{"concept": c, "avg_mastery": round(v, 1)} for c, v in sorted(concept_avg.items(), key=lambda kv: kv[1])]
    misconceptions = [
        {"concept": c, "misconception": "Low mastery / frequent errors", "frequency": int(incorrect.get(c) or 0)}
        for c, _v in sorted(concept_avg.items(), key=lambda kv: (kv[1], -int(incorrect.get(kv[0]) or 0)))[:5]
        if int(incorrect.get(c) or 0) > 0
    ]
    recommended_actions = [
        {"label": f"Practice {c}", "reason": f"{round(v, 1)}% mastery"}
        for c, v in sorted(concept_avg.items(), key=lambda kv: kv[1])[:3]
    ]
    return {"concept_mastery": concept_mastery, "misconceptions": misconceptions, "recommended_actions": recommended_actions}


@APP.get("/api/teacher/engagement")
def teacher_engagement(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Forbidden")
    teacher_id = str(user.get("id") or "")
    my_classes = [c for c in (store.get("classes") or []) if teacher_id in (c.get("teachers") or [])]
    student_ids = set()
    for c in my_classes:
        for sid in c.get("students") or []:
            student_ids.add(str(sid))
    active_student_ids: set[str] = set()
    if student_ids:
        for sess in store.get("quiz_sessions") or []:
            uid = str(sess.get("user_id") or "")
            if uid not in student_ids:
                continue
            for item in sess.get("responses") or []:
                if isinstance(item, dict):
                    active_student_ids.add(uid)
                    break
    active_students = len(active_student_ids)
    completed = [a for a in (store.get("assignments") or []) if a.get("status") == "completed" and a.get("finalScore") is not None]
    scores = [float(a.get("finalScore")) for a in completed if isinstance(a.get("finalScore"), (int, float))]
    avg_score = round(sum(scores) / len(scores), 1) if scores else None
    return {"active_students": active_students, "avg_score": avg_score, "updated_at": iso_utc_now()}


@APP.get("/api/admin/overview")
def admin_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    users = store.get("users") or []
    classes = store.get("classes") or []
    tests = store.get("tests") or []
    if user.get("role") == "admin" and not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if not actor_school_id:
            raise HTTPException(status_code=403, detail="School admin is missing a school assignment")
        users = [u for u in users if _user_school_id(u) == actor_school_id]
        classes = [c for c in classes if (c.get("school_id") or c.get("schoolId")) == actor_school_id]
        users_by_id = {str(u.get("id") or ""): u for u in users if isinstance(u, dict)}
        tests = [
            t
            for t in tests
            if _user_school_id(users_by_id.get(str(t.get("ownerId") or "")) or {}) == actor_school_id
        ]
    ready_tests = len([t for t in tests if str(t.get("status") or "").lower() in {"ready", "approved"}])
    pending = len([t for t in tests if str(t.get("status") or "").lower().startswith("pending")])
    failed = len([t for t in tests if str(t.get("status") or "").lower().startswith("failed")])
    durations = []
    issues = []
    for t in tests:
        metrics = ((t.get("pipeline") or {}).get("metrics") or {})
        dur = metrics.get("duration_seconds")
        if isinstance(dur, (int, float)):
            durations.append(float(dur))
        if str(t.get("status") or "").lower().startswith(("failed", "pending")):
            issues.append(
                {
                    "test_id": t.get("id"),
                    "title": t.get("title"),
                    "status": t.get("status"),
                    "stage": (metrics.get("steps") or [{}])[-1].get("name") if metrics else None,
                    "error": t.get("error"),
                }
            )
    avg_dur = round(sum(durations) / len(durations), 2) if durations else None
    allowed_user_ids = {str(u.get("id") or "") for u in users if isinstance(u, dict) and str(u.get("id") or "").strip()}
    students = [u for u in users if isinstance(u, dict) and u.get("role") == "student"]
    student_ids = {str(u.get("id") or "") for u in students if str(u.get("id") or "").strip()}
    created_at_by_student_id = {
        str(u.get("id") or ""): (str(u.get("createdAt") or u.get("created_at") or "") or None) for u in students if str(u.get("id") or "").strip()
    }

    incorrect: Dict[str, int] = {}
    student_sum_by_concept: Dict[str, Dict[str, float]] = {}
    student_count_by_concept: Dict[str, Dict[str, int]] = {}
    student_last_dt: Dict[str, datetime] = {}

    for sess in store.get("quiz_sessions") or []:
        uid = str(sess.get("user_id") or "").strip()
        if allowed_user_ids and uid not in allowed_user_ids:
            continue
        is_student = uid in student_ids
        for item in sess.get("responses") or []:
            if not isinstance(item, dict):
                continue
            evaluation = item.get("evaluation") or {}
            mastery = item.get("mastery") or {}
            metrics = evaluation.get("metrics") or {}
            concept = _concept_from_position(str(evaluation.get("position") or item.get("position") or ""))
            if metrics.get("is_correct") is False:
                incorrect[concept] = incorrect.get(concept, 0) + 1

            if not is_student:
                continue

            score = mastery.get("mastery_score")
            if isinstance(score, (int, float)):
                sums = student_sum_by_concept.get(uid)
                if sums is None:
                    sums = {}
                    student_sum_by_concept[uid] = sums
                    student_count_by_concept[uid] = {}
                sums[concept] = sums.get(concept, 0.0) + float(score)
                counts = student_count_by_concept[uid]
                counts[concept] = counts.get(concept, 0) + 1

            dt = _parse_dt(item.get("ts"))
            if dt:
                dt_utc = dt.astimezone(timezone.utc)
                prev = student_last_dt.get(uid)
                if prev is None or dt_utc > prev:
                    student_last_dt[uid] = dt_utc

    at_risk = 0
    mastery_values: List[float] = []
    for s in students:
        sid = str(s.get("id") or "")
        sums = student_sum_by_concept.get(sid) or {}
        counts = student_count_by_concept.get(sid) or {}
        concept_avgs = [sums[c] / counts[c] for c in sums.keys() if counts.get(c)]
        s_overall = round(sum(concept_avgs) / len(concept_avgs), 1) if concept_avgs else None
        if isinstance(s_overall, (int, float)):
            mastery_values.append(float(s_overall))
        last_dt = student_last_dt.get(sid)
        s_last_active_at = last_dt.isoformat().replace("+00:00", "Z") if last_dt else None
        risk = _risk_from_student_signals(
            overall_mastery=(float(s_overall) if isinstance(s_overall, (int, float)) else None),
            last_active_at=s_last_active_at,
            created_at=created_at_by_student_id.get(sid),
        )
        if risk and risk.get("label") == "high":
            at_risk += 1
    avg_mastery = round(sum(mastery_values) / len(mastery_values), 1) if mastery_values else None
    at_risk_percent = int(round((at_risk / max(1, len(students))) * 100))

    most_failed = [{"concept": c, "failed": int(n)} for c, n in sorted(incorrect.items(), key=lambda kv: kv[1], reverse=True)[:6]]

    user_name_by_id: Dict[str, str] = {}
    for u in users:
        uid = str(u.get("id") or "").strip()
        if not uid:
            continue
        user_name_by_id[uid] = str(u.get("fullName") or u.get("full_name") or u.get("email") or "").strip()

    recent_activity = []
    for row in (store.get("audit") or [])[:10]:
        actor_id = str(row.get("actor_id") or "").strip()
        recent_activity.append(
            {
                **row,
                "actor": user_name_by_id.get(actor_id) or None,
                "created_at": row.get("ts"),
            }
        )

    return {
        "totals": {"users": len(users), "classes": len(classes), "tests": len(tests), "ready_tests": ready_tests},
        "mastery": {"average": avg_mastery, "at_risk_students": at_risk, "at_risk_percent": at_risk_percent},
        "pipeline": {"pending": pending, "failed": failed, "avg_duration_seconds": avg_dur, "issues": issues[:6]},
        "most_failed_concepts": most_failed,
        "recent_activity": recent_activity,
    }


# ---------------------------------------------------------------------------
# EFAIXBot Chatbot Endpoints
# ---------------------------------------------------------------------------

CHATBOT_SESSIONS: Dict[str, Dict[str, Any]] = {}
_CHATBOT_TTL_SECONDS = int(os.environ.get("EFAIX_CHATBOT_TTL_SECONDS") or 6 * 60 * 60)  # 6 hours
_CHATBOT_BASE_DIR = Path(str(os.environ.get("EFAIX_CHATBOT_DIR") or "/tmp/EFAIX_chatbot")).resolve()
try:
    _CHATBOT_BASE_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    _CHATBOT_BASE_DIR = (Path(__file__).resolve().parents[2] / ".tmp" / "EFAIX_chatbot").resolve()
    _CHATBOT_BASE_DIR.mkdir(parents=True, exist_ok=True)


def _chatbot_cleanup() -> None:
    now = time.time()
    for sid, sess in list(CHATBOT_SESSIONS.items()):
        created_ts = float(sess.get("created_ts") or 0.0)
        if created_ts and (now - created_ts) > _CHATBOT_TTL_SECONDS:
            CHATBOT_SESSIONS.pop(sid, None)
            try:
                session_dir = Path(str(sess.get("dir") or "")).resolve()
                if session_dir.is_dir() and str(session_dir).startswith(str(_CHATBOT_BASE_DIR)):
                    for p in session_dir.glob("*"):
                        try:
                            p.unlink()
                        except Exception:
                            pass
                    session_dir.rmdir()
            except Exception:
                pass


def _chatbot_get_or_create_session(
    *,
    user_id: str,
    context_type: str,
    report_data: Optional[Dict[str, Any]] = None,
    weakness_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    _chatbot_cleanup()
    session_id = new_id("chat")
    session_dir = (_CHATBOT_BASE_DIR / session_id).resolve()
    session_dir.mkdir(parents=True, exist_ok=True)
    sess = {
        "id": session_id,
        "user_id": user_id,
        "context_type": context_type,
        "report_data": report_data,
        "report_detail": None,
        "weakness_data": weakness_data,
        "messages": [],
        "files": [],
        "course_docs": [],
        "created_at": iso_utc_now(),
        "created_ts": time.time(),
        "dir": str(session_dir),
    }
    CHATBOT_SESSIONS[session_id] = sess
    return sess


def _chatbot_require_session(*, session_id: str, user_id: str) -> Dict[str, Any]:
    _chatbot_cleanup()
    sess = CHATBOT_SESSIONS.get(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Chat session not found (please reopen EFAIXBot)")
    if str(sess.get("user_id") or "") != str(user_id or ""):
        raise HTTPException(status_code=403, detail="Forbidden")
    return sess


@APP.post("/api/chatbot/session")
def chatbot_create_session(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """Create or initialize a chatbot session with optional context."""
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")

    context_type = str(body.get("context_type") or "default")
    report_data = body.get("report_data") if isinstance(body.get("report_data"), dict) else None
    weakness_data = body.get("weakness_data") if isinstance(body.get("weakness_data"), dict) else None

    chat_session = _chatbot_get_or_create_session(
        user_id=str(user.get("id") or ""),
        context_type=context_type,
        report_data=report_data,
        weakness_data=weakness_data,
    )

    if context_type == "report" and report_data:
        test_id = str(report_data.get("testId") or report_data.get("test_id") or "").strip()
        if test_id:
            try:
                chat_session["report_detail"] = mastery_report(
                    test_id=test_id,
                    student_id=str(user.get("id") or ""),
                    format="json",
                    session=session,
                )
            except Exception:
                chat_session["report_detail"] = None

    return {"session_id": str(chat_session.get("id") or "")}


@APP.post("/api/chatbot/upload")
async def chatbot_upload_file(request: Request, session: Optional[str] = Depends(_session_token)):
    """Upload a course file for chatbot context grounding."""
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")

    try:
        form = await request.form()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse form data: {e}")

    file = form.get("file")
    chat_session_id = str(form.get("session_id") or "")

    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    # Validate file type
    filename = getattr(file, "filename", "") or "upload.bin"
    ext = filename.lower().split(".")[-1] if "." in filename else ""
    allowed_extensions = {"pdf", "pptx", "doc", "docx"}
    if ext not in allowed_extensions:
        raise HTTPException(status_code=400, detail=f"Invalid file type. Allowed: {', '.join(allowed_extensions)}")

    # Read file content
    try:
        content = await file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {e}")

    max_size = 20 * 1024 * 1024  # 20MB
    if len(content) > max_size:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 20MB")

    # Create / load session.
    if not chat_session_id:
        chat_session = _chatbot_get_or_create_session(
            user_id=str(user.get("id") or ""),
            context_type="course",
        )
        chat_session_id = str(chat_session.get("id") or "")
    else:
        chat_session = _chatbot_require_session(session_id=chat_session_id, user_id=str(user.get("id") or ""))

    session_dir = Path(str(chat_session.get("dir") or "")).resolve()
    session_dir.mkdir(parents=True, exist_ok=True)

    safe_name = Path(filename).name
    target = (session_dir / safe_name).resolve()
    if session_dir not in target.parents:
        raise HTTPException(status_code=400, detail="Invalid filename")
    if target.exists():
        target = (session_dir / f"{new_id('file')}_{safe_name}").resolve()
    target.write_bytes(content)

    try:
        doc: ExtractedDoc = await run_in_threadpool(extract_text_to_doc, session_dir=session_dir, filename=target.name)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to extract text from file: {exc}") from exc

    course_docs = chat_session.get("course_docs") if isinstance(chat_session.get("course_docs"), list) else []
    course_docs.append({"filename": doc.filename, "text": doc.text})
    chat_session["course_docs"] = course_docs

    file_info = {
        "name": doc.filename,
        "size": len(content),
        "type": ext,
        "text_chars": len(doc.text or ""),
        "uploaded_at": iso_utc_now(),
    }
    chat_session["files"] = (chat_session.get("files") or []) + [file_info]

    return {"success": True, "session_id": chat_session_id, "file": file_info}


@APP.post("/api/chatbot/message")
async def chatbot_message(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """Send a message to the chatbot and get a response."""
    store = STORE.load()
    user = _require_user(store, session)
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    if _user_plan_level(user) == "free":
        _enforce_daily_limit(
            user=user,
            count_field="bot_daily_count",
            reset_field="bot_daily_reset",
            limit=5,
            error_message="Free plan is limited to 5 EFAIXBot messages per day",
        )

    message = str(body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")

    chat_session_id = str(body.get("session_id") or "")
    context_type = str(body.get("context_type") or "default")

    if not chat_session_id:
        chat_session = _chatbot_get_or_create_session(
            user_id=str(user.get("id") or ""),
            context_type=context_type,
            report_data=body.get("report_data") if isinstance(body.get("report_data"), dict) else None,
            weakness_data=body.get("weakness_data") if isinstance(body.get("weakness_data"), dict) else None,
        )
        chat_session_id = str(chat_session.get("id") or "")
    else:
        chat_session = _chatbot_require_session(session_id=chat_session_id, user_id=str(user.get("id") or ""))

    chat_session["context_type"] = context_type or str(chat_session.get("context_type") or "default")
    history_before = list(chat_session.get("messages") or [])
    chat_session["messages"] = history_before + [{"role": "user", "content": message, "timestamp": iso_utc_now()}]

    # Lazy-load detailed report data (includes question breakdown).
    if chat_session.get("context_type") == "report" and not chat_session.get("report_detail"):
        report_data = chat_session.get("report_data") if isinstance(chat_session.get("report_data"), dict) else None
        test_id = str((report_data or {}).get("testId") or (report_data or {}).get("test_id") or "").strip()
        if test_id:
            try:
                chat_session["report_detail"] = mastery_report(
                    test_id=test_id,
                    student_id=str(user.get("id") or ""),
                    format="json",
                    session=session,
                )
            except Exception:
                chat_session["report_detail"] = None

    docs_raw = chat_session.get("course_docs") if isinstance(chat_session.get("course_docs"), list) else []
    course_docs: List[ExtractedDoc] = []
    for d in docs_raw[:8]:
        if not isinstance(d, dict):
            continue
        fn = str(d.get("filename") or "").strip()
        tx = str(d.get("text") or "")
        if fn and tx:
            course_docs.append(ExtractedDoc(filename=fn, text=tx))

    try:
        response_data = await run_in_threadpool(
            generate_bot_response,
            user_message=message,
            history=history_before,
            context_type=str(chat_session.get("context_type") or context_type or "default"),
            report_detail=chat_session.get("report_detail") if isinstance(chat_session.get("report_detail"), dict) else None,
            weakness_data=chat_session.get("weakness_data") if isinstance(chat_session.get("weakness_data"), dict) else None,
            course_docs=course_docs or None,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"EFAIXBot failed: {exc}") from exc

    # Extract thinking and answer from response
    thinking = response_data.get("thinking", "") if isinstance(response_data, dict) else ""
    answer = response_data.get("answer", "") if isinstance(response_data, dict) else str(response_data)
    
    # Store the answer in chat history (not the thinking)
    chat_session["messages"] = (chat_session.get("messages") or []) + [{"role": "assistant", "content": answer, "timestamp": iso_utc_now()}]
    return {"response": answer, "thinking": thinking, "session_id": chat_session_id}


def _generate_chatbot_response(
    message: str,
    context_type: str,
    report_data: Optional[Dict[str, Any]],
    weakness_data: Optional[Dict[str, Any]],
    messages: List[Dict[str, Any]],
    has_files: bool,
) -> str:
    """
    Generate a contextual response for the chatbot.

    This function routes the user's message to the appropriate handler based on
    the conversation context (report analysis, weakness focus, or general course help).

    Args:
        message: The user's input message to respond to.
        context_type: The type of context ("report", "weakness", or "default").
        report_data: Optional dictionary containing report details (score, strengths, weaknesses).
        weakness_data: Optional dictionary containing weakness details (concept, mastery level).
        messages: List of previous messages in the conversation for context.
        has_files: Boolean indicating if course files have been uploaded for grounding.

    Returns:
        A formatted string response tailored to the user's query and context.
    """
    message_lower = message.lower()

    # Handle "explain more" type requests
    if any(phrase in message_lower for phrase in ["explain more", "more detail", "elaborate", "tell me more"]):
        if context_type == "report" and report_data:
            return _explain_report_in_depth(report_data, message)
        elif context_type == "weakness" and weakness_data:
            return _explain_weakness_in_depth(weakness_data, message)
        else:
            return (
                "I'd be happy to explain more! Could you please specify which topic or concept "
                "you'd like me to elaborate on? If you've uploaded course materials, I can reference "
                "those to provide more detailed explanations."
            )

    # Handle report-specific questions
    if context_type == "report" and report_data:
        return _handle_report_question(message, report_data)

    # Handle weakness-specific questions
    if context_type == "weakness" and weakness_data:
        return _handle_weakness_question(message, weakness_data)

    # Handle general questions with course materials
    if has_files:
        return _handle_course_question(message)

    # Default response for general questions
    return _handle_general_question(message)


def _explain_report_in_depth(report_data: Dict[str, Any], message: str) -> str:
    """Provide detailed explanation for a report."""
    title = report_data.get("title") or "your test"
    score = report_data.get("score")
    weaknesses = report_data.get("weaknesses") or []
    strengths = report_data.get("strengths") or []

    response = f"Let me provide a detailed analysis of your performance on '{title}':\n\n"

    if score is not None:
        if score >= 80:
            response += f"**Overall Performance**: Excellent! Your score of {score}% shows strong understanding.\n\n"
        elif score >= 60:
            response += f"**Overall Performance**: Good effort! Your score of {score}% shows solid foundation with room for improvement.\n\n"
        else:
            response += f"**Overall Performance**: Your score of {score}% indicates areas that need focused attention.\n\n"

    if weaknesses:
        response += "**Areas Needing Improvement**:\n"
        for idx, weak in enumerate(weaknesses[:3], 1):
            response += f"{idx}. **{weak}**: This concept requires additional practice. Focus on understanding the fundamentals first.\n"
        response += "\n"

    if strengths:
        response += "**Your Strengths**:\n"
        for idx, strong in enumerate(strengths[:3], 1):
            response += f"{idx}. **{strong}**: You demonstrated good understanding here. Keep building on this knowledge.\n"
        response += "\n"

    response += (
        "**Recommended Study Plan**:\n"
        "1. Review the concepts marked as weaknesses\n"
        "2. Practice similar problems step by step\n"
        "3. Use your strengths as a foundation to understand related concepts\n\n"
        "Would you like me to explain any specific concept in more detail?"
    )

    return response


def _explain_weakness_in_depth(weakness_data: Dict[str, Any], message: str) -> str:
    """Provide detailed explanation for a weakness."""
    concept = weakness_data.get("concept") or "this concept"
    mastery = weakness_data.get("avg_mastery")
    incorrect = weakness_data.get("incorrect_count") or 0

    response = f"Let me help you understand '{concept}' in depth:\n\n"

    response += "**Step-by-Step Breakdown**:\n\n"
    response += (
        f"1. **Current Status**: Your mastery level is {mastery}% with {incorrect} incorrect attempts. "
        "This tells us exactly where to focus our learning.\n\n"
    )
    response += (
        "2. **Key Principles**: The fundamental idea behind this concept involves understanding "
        "the core relationships and how they connect to related topics.\n\n"
    )
    response += (
        "3. **Common Mistakes**: Students often struggle with this because they:\n"
        "   - Rush through without understanding the basics\n"
        "   - Miss the connection to prerequisite knowledge\n"
        "   - Don't practice enough varied examples\n\n"
    )
    response += (
        "**Learning Plan for You**:\n"
        "1. Start with the basics - review any prerequisite concepts\n"
        "2. Work through simple examples before complex ones\n"
        "3. Practice explaining the concept in your own words\n"
        "4. Test yourself with practice problems\n\n"
        "Would you like me to explain any specific aspect of this concept?"
    )

    return response


def _handle_report_question(message: str, report_data: Dict[str, Any]) -> str:
    """Handle questions about a specific report."""
    message_lower = message.lower()
    title = report_data.get("title") or "your test"
    score = report_data.get("score")
    weaknesses = report_data.get("weaknesses") or []
    strengths = report_data.get("strengths") or []

    # Answer incorrect question
    if any(phrase in message_lower for phrase in ["why is my answer incorrect", "why wrong", "incorrect"]):
        if weaknesses:
            return (
                f"Based on your performance on '{title}', you had difficulties with: "
                f"{', '.join(weaknesses[:3])}.\n\n"
                "Common reasons for incorrect answers include:\n"
                "1. **Misunderstanding the question** - Read carefully to identify what's being asked\n"
                "2. **Incomplete knowledge** - Some prerequisite concepts may need review\n"
                "3. **Careless errors** - Double-check your work, especially under time pressure\n\n"
                "Would you like me to explain any of these weak areas in more detail?"
            )
        return (
            "To understand why specific answers were incorrect, I'd need to look at the "
            "individual questions. However, I can help you review concepts you found challenging. "
            "What topic would you like to explore?"
        )

    # Why correct answer is correct
    if any(phrase in message_lower for phrase in ["why is the provided answer correct", "correct answer", "why correct"]):
        return (
            "Great question! Understanding why the correct answer is right helps reinforce learning.\n\n"
            "The correct answer is typically determined by:\n"
            "1. **Following established principles** - Mathematical formulas, scientific laws, etc.\n"
            "2. **Logical reasoning** - Step-by-step derivation from known facts\n"
            "3. **Definition accuracy** - Matching the precise meaning of terms\n\n"
            "To give you a specific explanation, could you tell me which question or concept you'd like me to clarify?"
        )

    # What to study
    if any(phrase in message_lower for phrase in ["what should i study", "avoid this mistake", "review", "study"]):
        if weaknesses:
            return (
                f"Based on your results on '{title}', here's a personalized study plan:\n\n"
                f"**Priority Focus Areas**:\n" +
                "\n".join(f"• {w}" for w in weaknesses[:3]) +
                "\n\n**Recommended Approach**:\n"
                "1. Review the fundamentals of each weak area\n"
                "2. Practice similar problems, starting with easier ones\n"
                "3. Time yourself to simulate test conditions\n"
                "4. Seek explanations for concepts you find confusing\n\n"
                "Shall I explain any of these topics in more depth?"
            )
        return (
            "To create an effective study plan, I recommend:\n"
            "1. Review your test results to identify patterns\n"
            "2. Focus on concepts where you made multiple errors\n"
            "3. Practice regularly with varied problem types\n\n"
            "Would you like help with any specific topic?"
        )

    # Default report response
    return (
        f"I'm here to help you understand your performance on '{title}'.\n\n"
        f"**Quick Summary**:\n"
        f"• Score: {score}%\n"
        f"• Strengths: {', '.join(strengths[:2]) if strengths else 'Still gathering data'}\n"
        f"• Areas to improve: {', '.join(weaknesses[:2]) if weaknesses else 'None identified yet'}\n\n"
        "You can ask me:\n"
        "• \"Why is my answer incorrect?\"\n"
        "• \"Explain [concept] in more depth\"\n"
        "• \"What should I study next?\""
    )


def _handle_weakness_question(message: str, weakness_data: Dict[str, Any]) -> str:
    """Handle questions about a specific weakness."""
    concept = weakness_data.get("concept") or "this concept"
    mastery = weakness_data.get("avg_mastery") or 0
    severity = weakness_data.get("severity") or "medium"

    return (
        f"I'm focused on helping you improve your understanding of **{concept}**.\n\n"
        f"**Current Status**:\n"
        f"• Mastery Level: {mastery}%\n"
        f"• Priority: {severity.capitalize()}\n\n"
        "**How I Can Help**:\n"
        "• Explain the concept step by step\n"
        "• Show you examples and practice problems\n"
        "• Identify common mistakes and how to avoid them\n"
        "• Create a mini learning plan tailored to you\n\n"
        f"What would you like to know about {concept}?"
    )


def _handle_course_question(message: str) -> str:
    """Handle questions when course materials are uploaded."""
    return (
        "I'm ready to help you with your course materials!\n\n"
        "Based on your uploaded files, I can:\n"
        "• Answer questions about specific topics\n"
        "• Explain concepts from your course\n"
        "• Help you prepare for tests\n"
        "• Clarify confusing sections\n\n"
        "What would you like to explore from your course materials?"
    )


def _handle_general_question(message: str) -> str:
    """Handle general questions without specific context."""
    message_lower = message.lower()

    if any(word in message_lower for word in ["hello", "hi", "hey", "greetings"]):
        return (
            "Hello! I'm EFAIXBot, your AI learning companion. 👋\n\n"
            "I can help you:\n"
            "• Understand course materials (upload PDFs, PPTX, or DOCX files)\n"
            "• Analyze your test performance\n"
            "• Focus on your weak areas\n"
            "• Provide detailed explanations\n\n"
            "How can I assist you today?"
        )

    if any(word in message_lower for word in ["help", "what can you do", "how do you work"]):
        return (
            "Here's how I can help you learn better:\n\n"
            "**1. Course Materials**\n"
            "Upload your course files (PDF, PPTX, DOCX) and I'll answer questions based on them.\n\n"
            "**2. Report Analysis**\n"
            "From the Reports page, click 'Ask EFAIXBot' to get help understanding your test results.\n\n"
            "**3. Weakness Focus**\n"
            "Visit 'Your Weaknesses' to identify areas needing improvement and get targeted help.\n\n"
            "What would you like to start with?"
        )

    return (
        "I'm here to help with your learning! To give you the best assistance, you can:\n\n"
        "• **Upload course materials** for me to reference\n"
        "• **Ask about a specific report** from your Reports page\n"
        "• **Focus on weaknesses** from the Your Weaknesses section\n\n"
        "What topic or concept would you like to explore?"
    )


# ---------------------------------------------------------------------------
# Memory Agent Endpoints
# ---------------------------------------------------------------------------

from server.memory_agent import (
    EVENT_TYPE_QUESTION_ATTEMPT,
    EVENT_TYPE_SESSION_START,
    EVENT_TYPE_SESSION_END,
    EVENT_TYPE_HINT_REQUESTED,
    EVENT_TYPE_PREFERENCE_UPDATED,
    compute_mastery_update,
    compute_confidence_bounds,
    extract_concept_from_position,
    detect_misconception_pattern,
    generate_session_summary,
    compute_next_actions,
    build_memory_context,
    build_student_profile,
)

# In-memory storage for memory agent (will be replaced by Supabase in production)
MEMORY_EVENTS: Dict[str, List[Dict[str, Any]]] = {}
CONCEPT_STATES: Dict[str, Dict[str, Dict[str, Any]]] = {}
SESSION_SUMMARIES: Dict[str, List[Dict[str, Any]]] = {}
MISCONCEPTIONS: Dict[str, List[Dict[str, Any]]] = {}
STUDENT_PREFERENCES: Dict[str, Dict[str, Any]] = {}
ACTION_PLANS: Dict[str, Dict[str, Any]] = {}


def _get_student_concept_states(student_id: str) -> List[Dict[str, Any]]:
    """Get all concept states for a student."""
    return list(CONCEPT_STATES.get(student_id, {}).values())


def _get_student_sessions(student_id: str) -> List[Dict[str, Any]]:
    """Get recent session summaries for a student."""
    return SESSION_SUMMARIES.get(student_id, [])[:10]


def _get_student_misconceptions(student_id: str) -> List[Dict[str, Any]]:
    """Get active misconceptions for a student."""
    return [m for m in MISCONCEPTIONS.get(student_id, []) if not m.get("resolved")]


def _get_student_preferences(student_id: str) -> Dict[str, Any]:
    """Get student preferences."""
    return STUDENT_PREFERENCES.get(student_id, {
        "difficulty_tolerance": "medium",
        "pacing_preference": "normal",
        "daily_goal_minutes": 15,
        "focus_topics": [],
    })


def _update_concept_state_from_event(student_id: str, event: Dict[str, Any]) -> None:
    """Update concept state based on a question attempt event."""
    payload = event.get("payload", {})
    position = str(payload.get("position") or "")
    concept = extract_concept_from_position(position)
    
    if not concept:
        return
    
    if student_id not in CONCEPT_STATES:
        CONCEPT_STATES[student_id] = {}
    
    # Get or create concept state
    if concept not in CONCEPT_STATES[student_id]:
        CONCEPT_STATES[student_id][concept] = {
            "id": new_id("cs"),
            "student_id": student_id,
            "concept": concept,
            "mastery_estimate": 50.0,
            "confidence_lower": 30.0,
            "confidence_upper": 70.0,
            "attempts": 0,
            "correct_count": 0,
            "incorrect_count": 0,
            "last_seen": None,
            "last_correct": None,
            "last_incorrect": None,
            "decay_factor": 1.0,
            "error_patterns": [],
            "created_at": iso_utc_now(),
            "updated_at": iso_utc_now(),
        }
    
    state = CONCEPT_STATES[student_id][concept]
    is_correct = bool(payload.get("is_correct"))
    difficulty = str(payload.get("difficulty") or "medium")
    time_ratio = float(payload.get("time_ratio") or 1.0)
    
    # Calculate days since last seen
    days_since = None
    if state.get("last_seen"):
        try:
            last_dt = datetime.fromisoformat(str(state["last_seen"]).replace("Z", "+00:00"))
            days_since = (datetime.now(timezone.utc) - last_dt).total_seconds() / 86400
        except ValueError:
            pass
    
    # Update mastery
    new_mastery, components = compute_mastery_update(
        current_mastery=float(state.get("mastery_estimate", 50)),
        is_correct=is_correct,
        difficulty=difficulty,
        time_ratio=time_ratio,
        days_since_last_seen=days_since,
    )
    
    # Update state
    state["mastery_estimate"] = new_mastery
    state["attempts"] = int(state.get("attempts", 0)) + 1
    state["last_seen"] = iso_utc_now()
    state["updated_at"] = iso_utc_now()
    
    if is_correct:
        state["correct_count"] = int(state.get("correct_count", 0)) + 1
        state["last_correct"] = iso_utc_now()
    else:
        state["incorrect_count"] = int(state.get("incorrect_count", 0)) + 1
        state["last_incorrect"] = iso_utc_now()
        
        # Check for misconceptions
        correct_answer = str(payload.get("correct_answer") or "")
        student_answer = str(payload.get("student_answer") or "")
        existing_patterns = state.get("error_patterns", [])
        
        misconception = detect_misconception_pattern(
            correct_answer=correct_answer,
            student_answer=student_answer,
            concept=concept,
            existing_patterns=existing_patterns,
        )
        
        if misconception:
            if student_id not in MISCONCEPTIONS:
                MISCONCEPTIONS[student_id] = []
            misconception["id"] = new_id("mis")
            misconception["student_id"] = student_id
            misconception["first_seen"] = iso_utc_now()
            misconception["last_seen"] = iso_utc_now()
            misconception["evidence_count"] = 1
            misconception["resolved"] = False
            MISCONCEPTIONS[student_id].append(misconception)
    
    # Update confidence bounds
    lower, upper = compute_confidence_bounds(
        mastery=new_mastery,
        attempts=state["attempts"],
        correct_count=state["correct_count"],
    )
    state["confidence_lower"] = lower
    state["confidence_upper"] = upper


@APP.post("/api/memory/events")
def memory_ingest_events(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Ingest learning events into the Memory Agent.
    
    Accepts batched events from frontend/backend for:
    - Question attempts (with answer, correctness, timing)
    - Session start/end
    - Hint requests
    - Preference updates
    
    Events are stored in an append-only log and used to update derived state.
    """
    store = STORE.load()
    user = _require_user(store, session)
    student_id = str(user.get("id") or "")
    
    events = body.get("events", [])
    if not isinstance(events, list):
        events = [body] if body.get("event_type") else []
    
    if not events:
        raise HTTPException(status_code=400, detail="No events provided")
    
    processed = 0
    errors = []
    
    for event_data in events:
        try:
            event_type = str(event_data.get("event_type") or event_data.get("type") or "")
            if not event_type:
                errors.append({"error": "Missing event_type", "index": processed})
                continue
            
            event = {
                "id": new_id("evt"),
                "student_id": student_id,
                "event_type": event_type,
                "ts": event_data.get("ts") or iso_utc_now(),
                "payload": event_data.get("payload", {}),
                "source": str(event_data.get("source") or "api"),
                "session_id": str(event_data.get("session_id") or ""),
                "test_id": str(event_data.get("test_id") or ""),
                "assignment_id": str(event_data.get("assignment_id") or ""),
                "schema_version": 1,
            }
            
            # Store event
            if student_id not in MEMORY_EVENTS:
                MEMORY_EVENTS[student_id] = []
            MEMORY_EVENTS[student_id].append(event)
            
            # Update derived state based on event type
            if event_type == EVENT_TYPE_QUESTION_ATTEMPT:
                _update_concept_state_from_event(student_id, event)
            elif event_type == EVENT_TYPE_PREFERENCE_UPDATED:
                prefs = event.get("payload", {})
                if student_id not in STUDENT_PREFERENCES:
                    STUDENT_PREFERENCES[student_id] = {}
                STUDENT_PREFERENCES[student_id].update(prefs)
            
            processed += 1
            
        except Exception as e:
            errors.append({"error": str(e), "index": processed})
    
    return {
        "processed": processed,
        "errors": errors if errors else None,
        "student_id": student_id,
    }


@APP.get("/api/memory/profile")
def memory_get_profile(session: Optional[str] = Depends(_session_token)):
    """
    Get the student's memory profile summary.
    
    Returns a safe subset of memory for the student UI showing:
    - Overall mastery metrics
    - Progress indicators
    - Weak and strong areas
    - Recommended actions
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    
    concept_states = _get_student_concept_states(student_id)
    recent_sessions = _get_student_sessions(student_id)
    action_plan = ACTION_PLANS.get(student_id)
    preferences = _get_student_preferences(student_id)
    
    profile = build_student_profile(
        concept_states=concept_states,
        recent_sessions=recent_sessions,
        action_plan=action_plan,
        preferences=preferences,
    )
    
    return {"profile": profile, "student_id": student_id}


@APP.get("/api/memory/context")
def memory_get_context(
    purpose: str = Query(default="practice_generation"),
    session: Optional[str] = Depends(_session_token),
):
    """
    Get compact memory context for LLM prompting.
    
    Returns a structured context (~1-2KB) containing:
    - Top weak concepts (ranked)
    - Preferred difficulty/pacing
    - Last session failure modes
    - Active misconceptions
    
    The context is used by quiz generation and tutoring prompts.
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    
    concept_states = _get_student_concept_states(student_id)
    recent_sessions = _get_student_sessions(student_id)
    misconceptions = _get_student_misconceptions(student_id)
    preferences = _get_student_preferences(student_id)
    
    context = build_memory_context(
        concept_states=concept_states,
        recent_sessions=recent_sessions,
        misconceptions=misconceptions,
        preferences=preferences,
        purpose=purpose,
    )
    
    return {"context": context, "student_id": student_id}


@APP.get("/api/memory/next_actions")
def memory_get_next_actions(session: Optional[str] = Depends(_session_token)):
    """
    Get ranked actionable next steps for the student.
    
    Returns a prioritized list of actions based on:
    - Pending assignments
    - Weak concepts needing practice
    - Concepts not practiced recently (spaced repetition)
    - Daily goals
    
    Each action includes a label, reason, and call-to-action.
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    
    concept_states = _get_student_concept_states(student_id)
    recent_sessions = _get_student_sessions(student_id)
    preferences = _get_student_preferences(student_id)
    
    # Get pending assignments
    pending_assignments = [
        a for a in (store.get("assignments") or [])
        if a.get("student_id") == student_id and a.get("status") != "completed"
    ]
    
    actions = compute_next_actions(
        concept_states=concept_states,
        recent_sessions=recent_sessions,
        preferences=preferences,
        pending_assignments=pending_assignments,
    )
    
    # Cache the action plan
    ACTION_PLANS[student_id] = {
        "id": new_id("plan"),
        "student_id": student_id,
        "plan_type": "daily",
        "computed_at": iso_utc_now(),
        "actions": actions,
    }
    
    return {"actions": actions, "student_id": student_id}


@APP.post("/api/memory/reflect")
def memory_reflect(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Trigger a reflection job to consolidate memory.
    
    Reflection jobs:
    - Generate session summaries
    - Consolidate multiple sessions into a learning narrative
    - Identify patterns and misconceptions
    - Update action plans
    
    Can be triggered at end of session or on-demand.
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    reflection_type = str(body.get("type") or "session")
    session_id = str(body.get("session_id") or "")
    
    # Get recent events for this student
    events = MEMORY_EVENTS.get(student_id, [])
    
    # Filter events for the session if provided
    if session_id:
        events = [e for e in events if e.get("session_id") == session_id]
    else:
        # Get last 50 events if no session specified
        events = events[-50:]
    
    # Build responses list from question attempt events
    responses = []
    for event in events:
        if event.get("event_type") == EVENT_TYPE_QUESTION_ATTEMPT:
            payload = event.get("payload", {})
            responses.append({
                "is_correct": payload.get("is_correct"),
                "time_ratio": payload.get("time_ratio"),
                "position": payload.get("position"),
                "concept": extract_concept_from_position(str(payload.get("position") or "")),
            })
    
    # Generate session summary
    session_info = {
        "session_id": session_id,
        "student_id": student_id,
        "reflection_type": reflection_type,
    }
    
    summary = generate_session_summary(responses, session_info)
    
    # Store the summary
    if student_id not in SESSION_SUMMARIES:
        SESSION_SUMMARIES[student_id] = []
    
    summary_record = {
        "id": new_id("sum"),
        "student_id": student_id,
        "session_id": session_id,
        "session_type": reflection_type,
        "completed_at": iso_utc_now(),
        **summary,
    }
    SESSION_SUMMARIES[student_id].insert(0, summary_record)
    
    # Keep only last 20 summaries
    SESSION_SUMMARIES[student_id] = SESSION_SUMMARIES[student_id][:20]
    
    return {
        "summary": summary_record,
        "student_id": student_id,
    }


@APP.get("/api/memory/concepts")
def memory_get_concepts(session: Optional[str] = Depends(_session_token)):
    """
    Get all concept mastery states for the current student.
    
    Returns a list of concepts with:
    - Mastery estimate and confidence bounds
    - Attempt counts
    - Last seen timestamps
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    concept_states = _get_student_concept_states(student_id)
    
    # Sort by mastery (ascending to show weak concepts first)
    concept_states.sort(key=lambda x: x.get("mastery_estimate", 50))
    
    return {"concepts": concept_states, "student_id": student_id}


@APP.get("/api/memory/misconceptions")
def memory_get_misconceptions(session: Optional[str] = Depends(_session_token)):
    """
    Get active misconceptions for the current student.
    
    Returns misconceptions that haven't been resolved, with:
    - Concept and misconception type
    - Evidence count
    - Severity level
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    misconceptions = _get_student_misconceptions(student_id)
    
    return {"misconceptions": misconceptions, "student_id": student_id}


@APP.put("/api/memory/preferences")
def memory_update_preferences(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Update student learning preferences.
    
    Accepts:
    - difficulty_tolerance: easy, medium, hard
    - pacing_preference: slow, normal, fast
    - daily_goal_minutes: target practice time
    - focus_topics: list of topics to prioritize
    """
    store = STORE.load()
    user = _require_user(store, session)
    
    if user.get("role") != "student":
        raise HTTPException(status_code=403, detail="Student only")
    
    student_id = str(user.get("id") or "")
    
    if student_id not in STUDENT_PREFERENCES:
        STUDENT_PREFERENCES[student_id] = {}
    
    # Update allowed fields
    allowed_fields = {
        "difficulty_tolerance",
        "pacing_preference",
        "daily_goal_minutes",
        "focus_topics",
        "avoid_topics",
        "notification_frequency",
        "explanation_style",
    }
    
    for field in allowed_fields:
        if field in body:
            STUDENT_PREFERENCES[student_id][field] = body[field]
    
    STUDENT_PREFERENCES[student_id]["updated_at"] = iso_utc_now()
    
    # Also emit a preference update event
    event = {
        "id": new_id("evt"),
        "student_id": student_id,
        "event_type": EVENT_TYPE_PREFERENCE_UPDATED,
        "ts": iso_utc_now(),
        "payload": {k: v for k, v in body.items() if k in allowed_fields},
        "source": "api",
        "session_id": "",
        "test_id": "",
        "assignment_id": "",
        "schema_version": 1,
    }
    
    if student_id not in MEMORY_EVENTS:
        MEMORY_EVENTS[student_id] = []
    MEMORY_EVENTS[student_id].append(event)
    
    return {
        "preferences": STUDENT_PREFERENCES[student_id],
        "student_id": student_id,
    }


# ---------------------------------------------------------------------------
# Integration: Emit memory events from quiz answer submission
# ---------------------------------------------------------------------------

def _emit_memory_event_for_answer(
    student_id: str,
    session_id: str,
    test_id: str,
    assignment_id: str,
    evaluation: Dict[str, Any],
    mastery: Dict[str, Any],
) -> None:
    """
    Emit a memory event when a quiz answer is submitted.
    
    Called internally after answer evaluation to update memory state.
    """
    metrics = evaluation.get("metrics", {})
    
    event = {
        "id": new_id("evt"),
        "student_id": student_id,
        "event_type": EVENT_TYPE_QUESTION_ATTEMPT,
        "ts": iso_utc_now(),
        "payload": {
            "question": evaluation.get("question"),
            "position": evaluation.get("position"),
            "difficulty": evaluation.get("difficulty"),
            "correct_answer": evaluation.get("correct_answer"),
            "student_answer": evaluation.get("student_answer"),
            "is_correct": metrics.get("is_correct"),
            "time_ratio": metrics.get("time_ratio"),
            "mastery_score": mastery.get("mastery_score"),
        },
        "source": "backend",
        "session_id": session_id,
        "test_id": test_id,
        "assignment_id": assignment_id,
        "schema_version": 1,
    }
    
    # Store event
    if student_id not in MEMORY_EVENTS:
        MEMORY_EVENTS[student_id] = []
    MEMORY_EVENTS[student_id].append(event)
    
    # Update concept state
    _update_concept_state_from_event(student_id, event)


# ---------------------------------------------------------------------------
# Support Service Endpoints
# ---------------------------------------------------------------------------

SUPPORT_LOG = logging.getLogger("EFAIX.support")


@APP.post("/api/support/ticket")
def create_support_ticket(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Submit a support ticket with diagnostics.
    
    Request body:
    - category: bug / account / quiz_generation / payments / usability / other
    - severity: low / medium / high
    - summary: Short description (required)
    - steps: Steps to reproduce (optional)
    - expected: Expected behavior (optional)
    - actual: Actual behavior (optional)
    - details: Additional details (optional)
    - diagnostics: Sanitized diagnostic info from frontend
    - screenshot_url: Optional screenshot URL from storage
    
    Response:
    - ok: true
    - ticket_id: Unique ticket ID
    - ticket: Created ticket data
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    # Use new support service if available, otherwise fall back to in-memory
    if SUPPORT_SERVICE is not None:
        ticket = SUPPORT_SERVICE.create_ticket(
            user_id=user_id,
            user_role=user_role,
            category=str(body.get("category") or "other"),
            severity=str(body.get("severity") or "medium"),
            summary=str(body.get("summary") or ""),
            steps=str(body.get("steps") or ""),
            expected=str(body.get("expected") or ""),
            actual=str(body.get("actual") or ""),
            details=str(body.get("details") or ""),
            diagnostics=body.get("diagnostics") if isinstance(body.get("diagnostics"), dict) else None,
            screenshot_url=str(body.get("screenshot_url") or "") if body.get("screenshot_url") else None,
        )
        
        # Audit log
        STORE.audit(
            actor=user_id,
            action="support_ticket_created",
            details={"ticket_id": ticket["id"], "category": ticket["category"], "severity": ticket["severity"]}
        )
        
        return {
            "ok": True,
            "ticket_id": ticket["id"],
            "ticket": ticket,
        }
    
    # Fallback to old in-memory implementation
    raise HTTPException(status_code=503, detail="Support service not available")


@APP.get("/api/support/health")
def support_health(session: Optional[str] = Depends(_session_token)):
    """
    Get support service health and configuration status.
    
    Returns:
    - status: Service status (ok/degraded)
    - rate_limit_remaining: How many tickets user can still submit
    """
    store = STORE.load()
    user = _maybe_user(store, session)
    
    rate_limit_remaining = 10  # Default
    if user and SUPPORT_SERVICE is not None:
        user_id = str(user.get("id") or "")
        rate_limit_remaining = SUPPORT_SERVICE.get_rate_limit_remaining(user_id)
    
    return {
        "status": "ok" if SUPPORT_SERVICE is not None else "degraded",
        "rate_limit_remaining": rate_limit_remaining,
        "rate_limit_window_seconds": 3600,
    }


@APP.get("/api/support/tickets")
def list_support_tickets(
    status: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: Optional[str] = Depends(_session_token),
):
    """
    List support tickets.
    
    Regular users see only their own tickets.
    Superadmins see all tickets.
    
    Query params:
    - status: Filter by status (optional)
    - limit: Max tickets to return (default 20, max 100)
    - offset: Pagination offset (default 0)
    
    Returns list of tickets.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    tickets = SUPPORT_SERVICE.list_tickets(
        user_id=user_id,
        user_role=user_role,
        status=status,
        limit=limit,
        offset=offset,
    )
    
    return {"tickets": tickets, "count": len(tickets)}


@APP.get("/api/support/tickets/{ticket_id}")
def get_support_ticket(
    ticket_id: str,
    session: Optional[str] = Depends(_session_token),
):
    """
    Get a specific support ticket.
    
    Users can only view their own tickets.
    Superadmins can view all tickets.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    ticket = SUPPORT_SERVICE.get_ticket(ticket_id, user_id, user_role)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    return {"ticket": ticket}


@APP.patch("/api/support/tickets/{ticket_id}/status")
def update_support_ticket_status(
    ticket_id: str,
    body: Dict[str, Any],
    session: Optional[str] = Depends(_session_token),
):
    """
    Update a support ticket status.
    
    Regular users can only close their own tickets.
    Superadmins can update to any status.
    
    Request body:
    - status: New status (open/in_progress/waiting_user/resolved/closed)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    new_status = str(body.get("status") or "").strip()
    if not new_status:
        raise HTTPException(status_code=400, detail="Status is required")
    
    success = SUPPORT_SERVICE.update_ticket_status(
        ticket_id=ticket_id,
        new_status=new_status,
        user_id=user_id,
        user_role=user_role,
    )
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update ticket status")
    
    # Audit log
    STORE.audit(
        actor=user_id,
        action="support_ticket_status_updated",
        details={"ticket_id": ticket_id, "new_status": new_status}
    )
    
    return {"ok": True}


@APP.post("/api/support/tickets/{ticket_id}/responses")
def add_support_ticket_response(
    ticket_id: str,
    body: Dict[str, Any],
    session: Optional[str] = Depends(_session_token),
):
    """
    Add a response to a support ticket.
    
    Regular users can reply to their own tickets.
    Superadmins can reply to any ticket and create internal notes.
    
    Request body:
    - message: Response message (required)
    - is_internal: Whether this is an internal note (superadmin only)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    message = str(body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    
    is_internal = bool(body.get("is_internal", False))
    
    success = SUPPORT_SERVICE.add_response(
        ticket_id=ticket_id,
        message=message,
        responder_id=user_id,
        responder_role=user_role,
        is_internal=is_internal,
    )
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to add response")
    
    return {"ok": True}


@APP.get("/api/support/tickets/{ticket_id}/responses")
def get_support_ticket_responses(
    ticket_id: str,
    session: Optional[str] = Depends(_session_token),
):
    """
    Get all responses for a support ticket.
    
    Users can only see responses to their own tickets (excluding internal notes).
    Superadmins can see all responses including internal notes.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    responses = SUPPORT_SERVICE.get_ticket_responses(
        ticket_id=ticket_id,
        user_id=user_id,
        user_role=user_role,
    )
    
    return {"responses": responses}


@APP.get("/api/support/stats")
def get_support_stats(session: Optional[str] = Depends(_session_token)):
    """
    Get support ticket statistics. Superadmin only.
    
    Returns:
    - Total tickets
    - Tickets by status
    - Tickets by severity
    - Tickets by category
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    stats = SUPPORT_SERVICE.get_ticket_stats(user_role)
    return stats


@APP.delete("/api/support/tickets/{ticket_id}")
def delete_support_ticket(
    ticket_id: str,
    session: Optional[str] = Depends(_session_token),
):
    """
    Delete a support ticket. Superadmin only.
    
    Args:
        ticket_id: ID of the ticket to delete
    
    Returns:
        - ok: true if successful
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    user_role = str(user.get("role") or "unknown")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    success = SUPPORT_SERVICE.delete_ticket(
        ticket_id=ticket_id,
        user_id=user_id,
        user_role=user_role,
    )
    
    if success:
        # Audit log
        STORE.audit(
            actor=user_id,
            action="support_ticket_deleted",
            details={"ticket_id": ticket_id}
        )
        
        return {"ok": True}
    
    raise HTTPException(status_code=500, detail="Failed to delete ticket")


@APP.post("/api/support/chatbot")
def support_chatbot(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Get a response from the support chatbot.
    
    Request body:
    - query: User's question (required)
    - context: Previous conversation messages (optional)
    
    Returns:
    - response: Chatbot response message
    - suggest_ticket: Whether to suggest submitting a support ticket
    - confidence: Confidence score of the response (0-1)
    - suggested_questions: List of suggested follow-up questions
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_role = str(user.get("role") or "student")
    
    query = str(body.get("query") or "").strip()
    if not query:
        # Allow empty query so the UI (or other clients) can fetch suggested questions
        # without triggering a noisy 400 + console error.
        return {
            "response": "",
            "suggest_ticket": False,
            "confidence": 1.0,
            "suggested_questions": CHATBOT.get_suggested_questions(user_role),
        }
    
    context = body.get("context") if isinstance(body.get("context"), list) else None
    
    # Get response from chatbot
    response = CHATBOT.get_response(query, user_role, context)
    
    # Add suggested questions
    response["suggested_questions"] = CHATBOT.get_suggested_questions(user_role)
    
    return response


@APP.get("/api/support/config")
def get_support_config(session: Optional[str] = Depends(_session_token)):
    """
    Get support ticket configuration. Superadmin only.
    
    Returns:
    - support_ticket_limit: Max tickets per user per period
    - support_ticket_period: Renewal period ('daily', 'weekly', 'monthly')
    - rate_limit_window_hours: Rate limit window in hours (deprecated, for backward compatibility)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_role = str(user.get("role") or "student")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    config = SUPPORT_SERVICE.get_ticket_limit_config(user_role)
    return config


@APP.put("/api/support/config")
def update_support_config(
    body: Dict[str, Any],
    session: Optional[str] = Depends(_session_token)
):
    """
    Update support ticket configuration. Superadmin only.
    
    Request body:
    - support_ticket_limit: New ticket limit (1-1000)
    - support_ticket_period: New period ('daily', 'weekly', 'monthly') - optional
    
    Returns updated configuration.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_role = str(user.get("role") or "student")
    
    if SUPPORT_SERVICE is None:
        raise HTTPException(status_code=503, detail="Support service not available")
    
    new_limit = body.get("support_ticket_limit")
    if new_limit is None:
        raise HTTPException(status_code=400, detail="support_ticket_limit is required")
    
    try:
        new_limit = int(new_limit)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="support_ticket_limit must be an integer")
    
    # Get optional period parameter
    new_period = body.get("support_ticket_period")
    
    config = SUPPORT_SERVICE.update_ticket_limit_config(user_role, new_limit, new_period)
    
    # Audit log
    audit_details: Dict[str, Any] = {"support_ticket_limit": new_limit}
    if new_period is not None:
        audit_details["support_ticket_period"] = new_period
    
    STORE.audit(
        actor=user.get("id"),
        action="update_support_config",
        details=audit_details
    )
    
    return config


# ---------------------------------------------------------------------------
# Bot Projects and Conversations Endpoints
# ---------------------------------------------------------------------------

BOT_LOG = logging.getLogger("EFAIX.bot")

# Constants for bot projects
BOT_PROJECT_MAX_TAGS = 10
BOT_CONVERSATION_DEFAULT_TITLE = "New Conversation"
BOT_PROJECT_STANDALONE_FILTER = "standalone"


@APP.get("/api/bot/projects")
def list_bot_projects(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: Optional[str] = Depends(_session_token),
):
    """
    List all bot projects for the current user.
    
    Returns projects sorted by last_accessed_at (most recent first).
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    try:
        rows = STORE._rest.select_where(
            "EFAIX_bot_projects",
            filters={"user_id": f"eq.{user_id}"},
            columns="*",
            limit=limit,
            offset=offset,
            order="last_accessed_at.desc",
        )
        
        projects = []
        for row in rows:
            projects.append({
                "id": row.get("id"),
                "name": row.get("name"),
                "description": row.get("description"),
                "tags": row.get("tags") or [],
                "createdAt": row.get("created_at"),
                "updatedAt": row.get("updated_at"),
                "lastAccessedAt": row.get("last_accessed_at"),
            })
        
        return {"projects": projects}
    except Exception as e:
        BOT_LOG.error(f"Failed to list bot projects: {e}", exc_info=True)
        return {"projects": []}


@APP.post("/api/bot/projects")
def create_bot_project(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Create a new bot project.
    
    Request body:
    - name: Project name (required)
    - description: Optional description
    - tags: Optional list of tags
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Project name is required")
    if len(name) > 200:
        raise HTTPException(status_code=400, detail="Project name must be 200 characters or less")
    
    description = str(body.get("description") or "").strip() or None
    tags = body.get("tags") if isinstance(body.get("tags"), list) else []
    tags = [str(t).strip() for t in tags if str(t).strip()][:BOT_PROJECT_MAX_TAGS]
    
    now = iso_utc_now()
    project_id = new_id("proj")
    
    try:
        STORE._rest.insert(
            "EFAIX_bot_projects",
            [{
                "id": project_id,
                "user_id": user_id,
                "name": name,
                "description": description,
                "tags": tags,
                "created_at": now,
                "updated_at": now,
                "last_accessed_at": now,
            }]
        )
        
        STORE.audit(actor=user_id, action="bot_project_created", details={"project_id": project_id})
        
        return {
            "project": {
                "id": project_id,
                "name": name,
                "description": description,
                "tags": tags,
                "createdAt": now,
                "updatedAt": now,
                "lastAccessedAt": now,
            }
        }
    except Exception as e:
        BOT_LOG.error(f"Failed to create bot project: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to create project")


@APP.get("/api/bot/projects/{project_id}")
def get_bot_project(project_id: str, session: Optional[str] = Depends(_session_token)):
    """
    Get a specific bot project with its files and recent conversations.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    try:
        # Get project
        rows = STORE._rest.select_where(
            "EFAIX_bot_projects",
            filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
            columns="*",
            limit=1,
        )
        
        if not rows:
            raise HTTPException(status_code=404, detail="Project not found")
        
        row = rows[0]
        project = {
            "id": row.get("id"),
            "name": row.get("name"),
            "description": row.get("description"),
            "tags": row.get("tags") or [],
            "createdAt": row.get("created_at"),
            "updatedAt": row.get("updated_at"),
            "lastAccessedAt": row.get("last_accessed_at"),
        }
        
        # Update last accessed time
        try:
            STORE._rest.patch_where(
                "EFAIX_bot_projects",
                {"id": f"eq.{project_id}"},
                {"last_accessed_at": iso_utc_now()},
            )
        except Exception:
            pass  # Non-critical
        
        # Get project files
        file_rows = STORE._rest.select_where(
            "EFAIX_bot_project_files",
            filters={"project_id": f"eq.{project_id}"},
            columns="id,filename,file_type,file_size,created_at",
            limit=100,
            order="created_at.desc",
        )
        
        files = []
        for f in file_rows:
            files.append({
                "id": f.get("id"),
                "filename": f.get("filename"),
                "fileType": f.get("file_type"),
                "fileSize": f.get("file_size"),
                "createdAt": f.get("created_at"),
            })
        
        # Get recent conversations
        conv_rows = STORE._rest.select_where(
            "EFAIX_bot_conversations",
            filters={"project_id": f"eq.{project_id}"},
            columns="id,title,context_type,last_message_at,message_count,summary,created_at",
            limit=20,
            order="last_message_at.desc.nullsfirst",
        )
        
        conversations = []
        for c in conv_rows:
            conversations.append({
                "id": c.get("id"),
                "title": c.get("title"),
                "contextType": c.get("context_type"),
                "lastMessageAt": c.get("last_message_at"),
                "messageCount": c.get("message_count") or 0,
                "summary": c.get("summary"),
                "createdAt": c.get("created_at"),
            })
        
        return {
            "project": project,
            "files": files,
            "conversations": conversations,
        }
    except HTTPException:
        raise
    except Exception as e:
        BOT_LOG.error(f"Failed to get bot project: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to get project")


@APP.put("/api/bot/projects/{project_id}")
def update_bot_project(project_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Update a bot project.
    
    Request body:
    - name: New project name (optional)
    - description: New description (optional)
    - tags: New tags (optional)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    # Verify ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_projects",
        filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Project not found")
    
    patch: Dict[str, Any] = {}
    
    if "name" in body:
        name = str(body.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Project name cannot be empty")
        if len(name) > 200:
            raise HTTPException(status_code=400, detail="Project name must be 200 characters or less")
        patch["name"] = name
    
    if "description" in body:
        patch["description"] = str(body.get("description") or "").strip() or None
    
    if "tags" in body:
        tags = body.get("tags") if isinstance(body.get("tags"), list) else []
        tags = [str(t).strip() for t in tags if str(t).strip()][:10]
        patch["tags"] = tags
    
    if not patch:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    try:
        STORE._rest.patch_where(
            "EFAIX_bot_projects",
            {"id": f"eq.{project_id}"},
            patch,
        )
        
        STORE.audit(actor=user_id, action="bot_project_updated", details={"project_id": project_id})
        
        return {"ok": True}
    except Exception as e:
        BOT_LOG.error(f"Failed to update bot project: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to update project")


@APP.delete("/api/bot/projects/{project_id}")
def delete_bot_project(project_id: str, session: Optional[str] = Depends(_session_token)):
    """
    Delete a bot project and all its files and conversations.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    # Verify ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_projects",
        filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        # Delete project (cascades to files and conversations)
        STORE._rest.delete_where(
            "EFAIX_bot_projects",
            {"id": f"eq.{project_id}"},
        )
        
        STORE.audit(actor=user_id, action="bot_project_deleted", details={"project_id": project_id})
        
        return {"ok": True}
    except Exception as e:
        BOT_LOG.error(f"Failed to delete bot project: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete project")


@APP.get("/api/bot/conversations")
def list_bot_conversations(
    project_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: Optional[str] = Depends(_session_token),
):
    """
    List bot conversations.
    
    Query params:
    - project_id: Filter by project (optional, use "standalone" for standalone conversations)
    - search: Search in conversation titles (optional)
    - limit: Max results (default 50)
    - offset: Pagination offset
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    try:
        filters: Dict[str, str] = {"user_id": f"eq.{user_id}"}
        
        if project_id:
            if project_id == BOT_PROJECT_STANDALONE_FILTER:
                filters["project_id"] = "is.null"
            else:
                filters["project_id"] = f"eq.{project_id}"
        
        # Note: Full-text search would require a different approach
        # For now, we'll use simple ILIKE if search is provided
        rows = STORE._rest.select_where(
            "EFAIX_bot_conversations",
            filters=filters,
            columns="id,title,context_type,project_id,last_message_at,message_count,summary,created_at",
            limit=limit,
            offset=offset,
            order="last_message_at.desc.nullsfirst",
        )
        
        conversations = []
        for c in rows:
            # If search is provided, filter client-side (simple implementation)
            if search:
                title = str(c.get("title") or "").lower()
                if search.lower() not in title:
                    continue
            
            conversations.append({
                "id": c.get("id"),
                "title": c.get("title"),
                "contextType": c.get("context_type"),
                "projectId": c.get("project_id"),
                "lastMessageAt": c.get("last_message_at"),
                "messageCount": c.get("message_count") or 0,
                "summary": c.get("summary"),
                "createdAt": c.get("created_at"),
            })
        
        return {"conversations": conversations}
    except Exception as e:
        BOT_LOG.error(f"Failed to list bot conversations: {e}", exc_info=True)
        return {"conversations": []}


@APP.post("/api/bot/conversations")
def create_bot_conversation(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Create a new bot conversation.
    
    Request body:
    - title: Conversation title (optional, will be generated if not provided)
    - project_id: Project to attach to (optional, null for standalone)
    - context_type: Context type (default, report, weakness)
    - report_data: Report data for report mode (optional)
    - weakness_data: Weakness data for weakness mode (optional)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    title = str(body.get("title") or BOT_CONVERSATION_DEFAULT_TITLE).strip()
    if len(title) > 300:
        title = title[:300]
    
    project_id = body.get("project_id")
    if project_id:
        # Verify project ownership
        rows = STORE._rest.select_where(
            "EFAIX_bot_projects",
            filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
            columns="id",
            limit=1,
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Project not found")
    else:
        project_id = None
    
    context_type = str(body.get("context_type") or "default").strip()
    if context_type not in {"default", "report", "weakness", "course"}:
        context_type = "default"
    
    report_data = body.get("report_data") if isinstance(body.get("report_data"), dict) else None
    weakness_data = body.get("weakness_data") if isinstance(body.get("weakness_data"), dict) else None
    
    now = iso_utc_now()
    conv_id = new_id("conv")
    
    try:
        STORE._rest.insert(
            "EFAIX_bot_conversations",
            [{
                "id": conv_id,
                "user_id": user_id,
                "project_id": project_id,
                "title": title,
                "context_type": context_type,
                "created_at": now,
                "updated_at": now,
                "report_data": report_data,
                "weakness_data": weakness_data,
            }]
        )
        
        STORE.audit(actor=user_id, action="bot_conversation_created", details={"conversation_id": conv_id, "project_id": project_id})
        
        return {
            "conversation": {
                "id": conv_id,
                "title": title,
                "contextType": context_type,
                "projectId": project_id,
                "createdAt": now,
                "updatedAt": now,
                "messageCount": 0,
            }
        }
    except Exception as e:
        BOT_LOG.error(f"Failed to create bot conversation: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to create conversation")


@APP.get("/api/bot/conversations/{conversation_id}")
def get_bot_conversation(
    conversation_id: str,
    include_messages: bool = Query(default=True),
    session: Optional[str] = Depends(_session_token),
):
    """
    Get a specific conversation with its messages.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    try:
        # Get conversation
        rows = STORE._rest.select_where(
            "EFAIX_bot_conversations",
            filters={"id": f"eq.{conversation_id}", "user_id": f"eq.{user_id}"},
            columns="*",
            limit=1,
        )
        
        if not rows:
            raise HTTPException(status_code=404, detail="Conversation not found")
        
        row = rows[0]
        conversation = {
            "id": row.get("id"),
            "title": row.get("title"),
            "contextType": row.get("context_type"),
            "projectId": row.get("project_id"),
            "createdAt": row.get("created_at"),
            "updatedAt": row.get("updated_at"),
            "lastMessageAt": row.get("last_message_at"),
            "messageCount": row.get("message_count") or 0,
            "summary": row.get("summary"),
            "reportData": row.get("report_data"),
            "weaknessData": row.get("weakness_data"),
        }
        
        messages = []
        if include_messages:
            msg_rows = STORE._rest.select_where(
                "EFAIX_bot_messages",
                filters={"conversation_id": f"eq.{conversation_id}"},
                columns="id,role,content,thinking,created_at",
                limit=1000,
                order="created_at.asc",
            )
            
            for m in msg_rows:
                messages.append({
                    "id": m.get("id"),
                    "role": m.get("role"),
                    "content": m.get("content"),
                    "thinking": m.get("thinking"),
                    "timestamp": m.get("created_at"),
                })
        
        return {
            "conversation": conversation,
            "messages": messages,
        }
    except HTTPException:
        raise
    except Exception as e:
        BOT_LOG.error(f"Failed to get bot conversation: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to get conversation")


@APP.put("/api/bot/conversations/{conversation_id}")
def update_bot_conversation(conversation_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    """
    Update a conversation.
    
    Request body:
    - title: New title (optional)
    - project_id: Move to a different project (optional, null for standalone)
    - summary: Update summary (optional)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    # Verify ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_conversations",
        filters={"id": f"eq.{conversation_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    patch: Dict[str, Any] = {}
    
    if "title" in body:
        title = str(body.get("title") or "").strip()
        if not title:
            raise HTTPException(status_code=400, detail="Title cannot be empty")
        if len(title) > 300:
            title = title[:300]
        patch["title"] = title
    
    if "project_id" in body:
        project_id = body.get("project_id")
        if project_id:
            # Verify project ownership
            proj_rows = STORE._rest.select_where(
                "EFAIX_bot_projects",
                filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
                columns="id",
                limit=1,
            )
            if not proj_rows:
                raise HTTPException(status_code=404, detail="Project not found")
            patch["project_id"] = project_id
        else:
            patch["project_id"] = None
    
    if "summary" in body:
        patch["summary"] = str(body.get("summary") or "").strip() or None
    
    if not patch:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    try:
        STORE._rest.patch_where(
            "EFAIX_bot_conversations",
            {"id": f"eq.{conversation_id}"},
            patch,
        )
        
        return {"ok": True}
    except Exception as e:
        BOT_LOG.error(f"Failed to update bot conversation: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to update conversation")


@APP.delete("/api/bot/conversations/{conversation_id}")
def delete_bot_conversation(conversation_id: str, session: Optional[str] = Depends(_session_token)):
    """
    Delete a conversation and all its messages.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    # Verify ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_conversations",
        filters={"id": f"eq.{conversation_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    try:
        STORE._rest.delete_where(
            "EFAIX_bot_conversations",
            {"id": f"eq.{conversation_id}"},
        )
        
        STORE.audit(actor=user_id, action="bot_conversation_deleted", details={"conversation_id": conversation_id})
        
        return {"ok": True}
    except Exception as e:
        BOT_LOG.error(f"Failed to delete bot conversation: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete conversation")


@APP.post("/api/bot/conversations/{conversation_id}/messages")
async def add_bot_message(
    conversation_id: str,
    body: Dict[str, Any],
    session: Optional[str] = Depends(_session_token),
):
    """
    Add a message to a conversation and get a response.
    
    This endpoint stores both the user message and the assistant response,
    maintaining the full conversation history.
    
    Request body:
    - message: User's message (required)
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot conversations require Supabase backend")
    
    message = str(body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    
    # Get conversation with context
    rows = STORE._rest.select_where(
        "EFAIX_bot_conversations",
        filters={"id": f"eq.{conversation_id}", "user_id": f"eq.{user_id}"},
        columns="*",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    conv = rows[0]
    context_type = str(conv.get("context_type") or "default")
    project_id = conv.get("project_id")
    report_data = conv.get("report_data") if isinstance(conv.get("report_data"), dict) else None
    weakness_data = conv.get("weakness_data") if isinstance(conv.get("weakness_data"), dict) else None
    
    # Get conversation history
    history_rows = STORE._rest.select_where(
        "EFAIX_bot_messages",
        filters={"conversation_id": f"eq.{conversation_id}"},
        columns="role,content",
        limit=20,
        order="created_at.desc",
    )
    
    # Reverse to get chronological order
    history = [{"role": m.get("role"), "content": m.get("content")} for m in reversed(history_rows)]
    
    # Get project files if in a project
    course_docs = []
    if project_id:
        file_rows = STORE._rest.select_where(
            "EFAIX_bot_project_files",
            filters={"project_id": f"eq.{project_id}"},
            columns="filename,extracted_text",
            limit=8,
        )
        for f in file_rows:
            text = str(f.get("extracted_text") or "").strip()
            filename = str(f.get("filename") or "").strip()
            if text and filename:
                course_docs.append(ExtractedDoc(filename=filename, text=text))
    
    # Store user message
    now = iso_utc_now()
    user_msg_id = new_id("msg")
    try:
        STORE._rest.insert(
            "EFAIX_bot_messages",
            [{
                "id": user_msg_id,
                "conversation_id": conversation_id,
                "role": "user",
                "content": message,
                "created_at": now,
            }]
        )
    except Exception as e:
        BOT_LOG.error(f"Failed to store user message: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to store message")
    
    # Generate response
    try:
        response_data = await run_in_threadpool(
            generate_bot_response,
            user_message=message,
            history=history,
            context_type=context_type,
            report_detail=report_data,
            weakness_data=weakness_data,
            course_docs=course_docs or None,
        )
    except Exception as exc:
        BOT_LOG.error(f"EFAIXBot response failed: {exc}", exc_info=True)
        raise HTTPException(status_code=502, detail=f"EFAIXBot failed: {exc}") from exc
    
    thinking = response_data.get("thinking", "") if isinstance(response_data, dict) else ""
    answer = response_data.get("answer", "") if isinstance(response_data, dict) else str(response_data)
    
    # Store assistant message
    now2 = iso_utc_now()
    asst_msg_id = new_id("msg")
    try:
        STORE._rest.insert(
            "EFAIX_bot_messages",
            [{
                "id": asst_msg_id,
                "conversation_id": conversation_id,
                "role": "assistant",
                "content": answer,
                "thinking": thinking or None,
                "created_at": now2,
            }]
        )
    except Exception as e:
        BOT_LOG.error(f"Failed to store assistant message: {e}", exc_info=True)
        # Continue anyway, the user got the response
    
    # Update conversation title if it's the first user message
    if conv.get("message_count", 0) <= 1 and conv.get("title") == BOT_CONVERSATION_DEFAULT_TITLE:
        # Generate title from first message
        title = message[:50].strip()
        if len(message) > 50:
            title = title.rsplit(" ", 1)[0] + "..."
        try:
            STORE._rest.patch_where(
                "EFAIX_bot_conversations",
                {"id": f"eq.{conversation_id}"},
                {"title": title},
            )
        except Exception:
            pass  # Non-critical
    
    return {
        "response": answer,
        "thinking": thinking,
        "messageId": asst_msg_id,
    }


@APP.post("/api/bot/projects/{project_id}/files")
async def upload_bot_project_file(
    project_id: str,
    request: Request,
    session: Optional[str] = Depends(_session_token),
):
    """
    Upload a file to a bot project.
    
    The file is stored in Supabase Storage and its text is extracted
    for use in conversations.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    if STORAGE is None:
        raise HTTPException(status_code=503, detail="Storage not configured")
    
    # Verify project ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_projects",
        filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        form = await request.form()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse form data: {e}")
    
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")
    
    filename = str(getattr(file, "filename", "") or "upload.bin")
    content_type = str(getattr(file, "content_type", "") or "application/octet-stream")
    
    # Validate file type
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in {"pdf", "pptx", "ppt", "doc", "docx", "txt"}:
        raise HTTPException(status_code=400, detail="Invalid file type. Supported: PDF, PPTX, DOC, DOCX, TXT")
    
    try:
        content = await file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {e}")
    
    if len(content) > 20 * 1024 * 1024:  # 20MB limit
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 20MB")
    
    # Upload to storage
    safe_filename = Path(filename).name
    storage_key = f"bot-projects/{user_id}/{project_id}/{new_id('file')}_{safe_filename}"
    
    try:
        sb_uri = STORAGE.upload_bytes(key=storage_key, data=content, content_type=content_type)
    except Exception as e:
        BOT_LOG.error(f"Failed to upload file to storage: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to upload file")
    
    # Extract text
    extracted_text = ""
    import tempfile
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir) / safe_filename
        tmp_path.write_bytes(content)
        try:
            doc = extract_text_to_doc(session_dir=Path(tmpdir), filename=safe_filename)
            extracted_text = doc.text
        except Exception as e:
            BOT_LOG.warning(f"Failed to extract text from {safe_filename}: {e}")
            # Continue without extracted text
    
    # Store file record
    now = iso_utc_now()
    file_id = new_id("file")
    
    try:
        STORE._rest.insert(
            "EFAIX_bot_project_files",
            [{
                "id": file_id,
                "project_id": project_id,
                "user_id": user_id,
                "filename": safe_filename,
                "file_type": ext,
                "storage_path": sb_uri,
                "file_size": len(content),
                "extracted_text": extracted_text or None,
                "created_at": now,
            }]
        )
    except Exception as e:
        BOT_LOG.error(f"Failed to store file record: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to store file record")
    
    STORE.audit(actor=user_id, action="bot_project_file_uploaded", details={"project_id": project_id, "file_id": file_id})
    
    return {
        "file": {
            "id": file_id,
            "filename": safe_filename,
            "fileType": ext,
            "fileSize": len(content),
            "createdAt": now,
        }
    }


@APP.delete("/api/bot/projects/{project_id}/files/{file_id}")
def delete_bot_project_file(
    project_id: str,
    file_id: str,
    session: Optional[str] = Depends(_session_token),
):
    """
    Delete a file from a bot project.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    # Verify ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_project_files",
        filters={"id": f"eq.{file_id}", "project_id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
        columns="id,storage_path",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="File not found")
    
    storage_path = rows[0].get("storage_path")
    
    try:
        # Delete from storage
        if storage_path and STORAGE:
            try:
                bucket, key = parse_sb_uri(storage_path)
                STORAGE.delete(bucket=bucket, key=key)
            except Exception as e:
                BOT_LOG.warning(f"Failed to delete file from storage: {e}")
        
        # Delete record
        STORE._rest.delete_where(
            "EFAIX_bot_project_files",
            {"id": f"eq.{file_id}"},
        )
        
        STORE.audit(actor=user_id, action="bot_project_file_deleted", details={"project_id": project_id, "file_id": file_id})
        
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        BOT_LOG.error(f"Failed to delete file: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete file")


@APP.get("/api/bot/projects/{project_id}/files")
def list_bot_project_files(
    project_id: str,
    session: Optional[str] = Depends(_session_token),
):
    """
    List all files in a bot project.
    """
    store = STORE.load()
    user = _require_user(store, session)
    user_id = str(user.get("id") or "")
    
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="Bot projects require Supabase backend")
    
    # Verify project ownership
    rows = STORE._rest.select_where(
        "EFAIX_bot_projects",
        filters={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
        columns="id",
        limit=1,
    )
    
    if not rows:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        file_rows = STORE._rest.select_where(
            "EFAIX_bot_project_files",
            filters={"project_id": f"eq.{project_id}"},
            columns="id,filename,file_type,file_size,created_at",
            limit=100,
            order="created_at.desc",
        )
        
        files = []
        for f in file_rows:
            files.append({
                "id": f.get("id"),
                "filename": f.get("filename"),
                "fileType": f.get("file_type"),
                "fileSize": f.get("file_size"),
                "createdAt": f.get("created_at"),
            })
        
        return {"files": files}
    except Exception as e:
        BOT_LOG.error(f"Failed to list project files: {e}", exc_info=True)
        return {"files": []}


# ---------------------------------------------------------------------------
# LMS Advanced API (school_advanced plan)
# ---------------------------------------------------------------------------

LMS_LOG = logging.getLogger("EFAIX.LMS")
MAX_LMS_FILE_BYTES = int(os.environ.get("EFAIX_LMS_MAX_FILE_BYTES") or 25 * 1024 * 1024)


def _lms_rest():
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="LMS requires Supabase backend")
    return STORE._rest


def _require_lms_user(store: Dict[str, Any], session_token: Optional[str]) -> Dict[str, Any]:
    user = _require_user(store, session_token)
    if not _has_lms_access(user):
        raise HTTPException(status_code=403, detail="LMS Advanced plan required")
    if not _is_superadmin(user) and not _user_school_id(user):
        raise HTTPException(status_code=403, detail="School assignment required")
    if not hasattr(STORE, "_rest"):
        raise HTTPException(status_code=503, detail="LMS requires Supabase backend")
    return user


def _lms_filter_in(values: Iterable[str]) -> str:
    cleaned = [str(v) for v in values if str(v)]
    return f"in.({','.join(cleaned)})"


def _lms_course_row(rest: Any, course_id: str) -> Dict[str, Any]:
    rows = rest.select_where("EFAIX_lms_courses", filters={"id": f"eq.{course_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Course not found")
    return rows[0]


def _lms_can_manage_course(rest: Any, user: Dict[str, Any], course: Dict[str, Any]) -> bool:
    if _is_superadmin(user):
        return True
    role = str(user.get("role") or "").lower()
    school_id = _user_school_id(user)
    if role == "admin":
        return school_id and str(course.get("school_id") or "") == school_id
    if role == "teacher":
        if str(course.get("created_by") or "") == str(user.get("id") or ""):
            return True
        rows = rest.select_where(
            "EFAIX_lms_enrollments",
            filters={"course_id": f"eq.{course.get('id')}", "user_id": f"eq.{user.get('id')}"},
            columns="role",
            limit=1,
        )
        if rows:
            return str(rows[0].get("role") or "").lower() in {"teacher", "ta"}
    return False


def _lms_is_course_member(rest: Any, user: Dict[str, Any], course: Dict[str, Any]) -> bool:
    if _is_superadmin(user):
        return True
    role = str(user.get("role") or "").lower()
    school_id = _user_school_id(user)
    if role == "admin":
        return school_id and str(course.get("school_id") or "") == school_id
    if str(course.get("created_by") or "") == str(user.get("id") or ""):
        return True
    rows = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course.get('id')}", "user_id": f"eq.{user.get('id')}"},
        columns="id",
        limit=1,
    )
    return bool(rows)


def _lms_courses_for_user(rest: Any, user: Dict[str, Any], *, school_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if _is_superadmin(user):
        filters: Dict[str, str] = {}
        if school_id:
            filters["school_id"] = f"eq.{school_id}"
        return rest.select_where("EFAIX_lms_courses", filters=filters, order="created_at.desc", limit=500)

    role = str(user.get("role") or "").lower()
    actor_school_id = _user_school_id(user)
    if role == "admin":
        if not actor_school_id:
            return []
        return rest.select_where(
            "EFAIX_lms_courses",
            filters={"school_id": f"eq.{actor_school_id}"},
            order="created_at.desc",
            limit=500,
        )

    user_id = str(user.get("id") or "")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"user_id": f"eq.{user_id}"},
        columns="course_id",
        limit=500,
    )
    course_ids = {str(row.get("course_id") or "") for row in enrollments if row.get("course_id")}
    if role == "teacher":
        created = rest.select_where(
            "EFAIX_lms_courses",
            filters={"created_by": f"eq.{user_id}"},
            columns="id",
            limit=500,
        )
        course_ids.update({str(row.get("id") or "") for row in created if row.get("id")})

    if not course_ids:
        return []
    return rest.select_where(
        "EFAIX_lms_courses",
        filters={"id": _lms_filter_in(course_ids)},
        order="created_at.desc",
        limit=500,
    )


def _lms_user_by_email(rest: Any, email: str) -> Optional[Dict[str, Any]]:
    rows = rest.select_where(
        "EFAIX_users",
        filters={"email": f"eq.{email}"},
        columns="id,full_name,email,role,school_id",
        limit=1,
    )
    return rows[0] if rows else None


def _lms_signed_url(file_url: str) -> Optional[str]:
    if not file_url:
        return None
    if not file_url.startswith("sb://") or STORAGE is None:
        return file_url
    try:
        bucket, key = parse_sb_uri(file_url)
        return STORAGE.create_signed_url(bucket=bucket, key=key, expires_in=3600)
    except Exception:
        return file_url


def _lms_calendar_enrich(rest: Any, events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not events:
        return []
    event_ids = [str(e.get("id") or "") for e in events if e.get("id")]
    if not event_ids:
        return []
    class_rows = rest.select_where(
        "EFAIX_lms_calendar_event_classes",
        filters={"event_id": _lms_filter_in(event_ids)},
        columns="event_id,class_id",
        limit=1000,
    )
    teacher_rows = rest.select_where(
        "EFAIX_lms_calendar_event_teachers",
        filters={"event_id": _lms_filter_in(event_ids)},
        columns="event_id,teacher_id",
        limit=1000,
    )
    class_ids = {str(row.get("class_id") or "") for row in class_rows if row.get("class_id")}
    teacher_ids = {str(row.get("teacher_id") or "") for row in teacher_rows if row.get("teacher_id")}
    course_ids = {str(e.get("course_id") or "") for e in events if e.get("course_id")}

    classes = (
        rest.select_where(
            "EFAIX_classes",
            filters={"id": _lms_filter_in(class_ids)},
            columns="id,name",
            limit=max(200, len(class_ids) or 0),
        )
        if class_ids
        else []
    )
    teachers = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(teacher_ids)},
            columns="id,full_name,email",
            limit=max(200, len(teacher_ids) or 0),
        )
        if teacher_ids
        else []
    )
    courses = (
        rest.select_where(
            "EFAIX_lms_courses",
            filters={"id": _lms_filter_in(course_ids)},
            columns="id,title",
            limit=max(200, len(course_ids) or 0),
        )
        if course_ids
        else []
    )

    class_name_by_id = {str(c.get("id") or ""): c.get("name") for c in classes}
    teacher_name_by_id = {
        str(t.get("id") or ""): (t.get("full_name") or t.get("email") or "").strip() for t in teachers
    }
    course_title_by_id = {str(c.get("id") or ""): c.get("title") for c in courses}

    class_ids_by_event: Dict[str, List[str]] = {}
    for row in class_rows:
        eid = str(row.get("event_id") or "")
        cid = str(row.get("class_id") or "")
        if not eid or not cid:
            continue
        class_ids_by_event.setdefault(eid, []).append(cid)

    teacher_ids_by_event: Dict[str, List[str]] = {}
    for row in teacher_rows:
        eid = str(row.get("event_id") or "")
        tid = str(row.get("teacher_id") or "")
        if not eid or not tid:
            continue
        teacher_ids_by_event.setdefault(eid, []).append(tid)

    enriched: List[Dict[str, Any]] = []
    for event in events:
        eid = str(event.get("id") or "")
        class_ids_for_event = class_ids_by_event.get(eid, [])
        teacher_ids_for_event = teacher_ids_by_event.get(eid, [])
        enriched.append(
            {
                **event,
                "course_title": course_title_by_id.get(str(event.get("course_id") or "")),
                "class_ids": class_ids_for_event,
                "teacher_ids": teacher_ids_for_event,
                "class_names": [class_name_by_id.get(cid) for cid in class_ids_for_event if class_name_by_id.get(cid)],
                "teacher_names": [
                    teacher_name_by_id.get(tid) for tid in teacher_ids_for_event if teacher_name_by_id.get(tid)
                ],
            }
        )
    return enriched


def _lms_event_ids_for_classes(rest: Any, class_ids: List[str]) -> List[str]:
    if not class_ids:
        return []
    rows = rest.select_where(
        "EFAIX_lms_calendar_event_classes",
        filters={"class_id": _lms_filter_in(class_ids)},
        columns="event_id",
        limit=1000,
    )
    return [str(row.get("event_id") or "") for row in rows if row.get("event_id")]


def _lms_event_ids_for_teacher(rest: Any, teacher_id: str) -> List[str]:
    if not teacher_id:
        return []
    rows = rest.select_where(
        "EFAIX_lms_calendar_event_teachers",
        filters={"teacher_id": f"eq.{teacher_id}"},
        columns="event_id",
        limit=1000,
    )
    return [str(row.get("event_id") or "") for row in rows if row.get("event_id")]


def _lms_calendar_events_for_user(
    rest: Any,
    user: Dict[str, Any],
    *,
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> List[Dict[str, Any]]:
    role = str(user.get("role") or "").lower()
    filters: Dict[str, str] = {}
    if start:
        filters["end_at"] = f"gte.{start}"
    if end:
        filters["start_at"] = f"lte.{end}"

    if _is_admin_or_superadmin(user):
        if not _is_superadmin(user):
            school_id = _user_school_id(user)
            if not school_id:
                return []
            filters["school_id"] = f"eq.{school_id}"
        events = rest.select_where(
            "EFAIX_lms_calendar_events",
            filters=filters,
            order="start_at.asc",
            limit=500,
        )
        return _lms_calendar_enrich(rest, events)

    user_id = str(user.get("id") or "")
    if role == "teacher":
        class_rows = rest.select_where(
            "EFAIX_class_teachers",
            filters={"user_id": f"eq.{user_id}"},
            columns="class_id",
            limit=500,
        )
    else:
        class_rows = rest.select_where(
            "EFAIX_class_students",
            filters={"user_id": f"eq.{user_id}"},
            columns="class_id",
            limit=500,
        )

    class_ids = [str(row.get("class_id") or "") for row in class_rows if row.get("class_id")]
    event_ids = set(_lms_event_ids_for_classes(rest, class_ids))
    if role == "teacher":
        event_ids.update(_lms_event_ids_for_teacher(rest, user_id))
    if not event_ids:
        return []
    filters["id"] = _lms_filter_in(sorted(event_ids))
    events = rest.select_where(
        "EFAIX_lms_calendar_events",
        filters=filters,
        order="start_at.asc",
        limit=500,
    )
    return _lms_calendar_enrich(rest, events)


def _lms_module_row(rest: Any, module_id: str) -> Dict[str, Any]:
    rows = rest.select_where("EFAIX_lms_course_modules", filters={"id": f"eq.{module_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Module not found")
    return rows[0]


def _lms_lesson_row(rest: Any, lesson_id: str) -> Dict[str, Any]:
    rows = rest.select_where("EFAIX_lms_lessons", filters={"id": f"eq.{lesson_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return rows[0]


def _lms_course_for_module(rest: Any, module: Dict[str, Any]) -> Dict[str, Any]:
    course_id = str(module.get("course_id") or "")
    if not course_id:
        raise HTTPException(status_code=404, detail="Course not found")
    return _lms_course_row(rest, course_id)


def _lms_course_for_lesson(rest: Any, lesson: Dict[str, Any]) -> Dict[str, Any]:
    module = _lms_module_row(rest, str(lesson.get("module_id") or ""))
    return _lms_course_for_module(rest, module)


def _lms_update_streak(rest: Any, user_id: str) -> None:
    now = datetime.now(timezone.utc)
    rows = rest.select_where("EFAIX_lms_streaks", filters={"user_id": f"eq.{user_id}"}, limit=1)
    current = 0
    longest = 0
    last_active = None
    if rows:
        row = rows[0]
        current = int(row.get("current_streak") or 0)
        longest = int(row.get("longest_streak") or 0)
        last_active_raw = str(row.get("last_active_at") or "")
        last_active = _parse_dt(last_active_raw) if last_active_raw else None

    if last_active:
        last_date = last_active.date()
        today = now.date()
        if last_date == today:
            pass
        elif last_date == (today - timedelta(days=1)):
            current += 1
        else:
            current = 1
    else:
        current = 1

    longest = max(longest, current)
    rest.upsert(
        "EFAIX_lms_streaks",
        [
            {
                "user_id": user_id,
                "current_streak": current,
                "longest_streak": longest,
                "last_active_at": now.isoformat(),
            }
        ],
        conflict="user_id",
    )


def _lms_award_points(rest: Any, user_id: str, points: int, source_type: str, source_id: Optional[str]) -> None:
    if points <= 0:
        return
    rest.insert(
        "EFAIX_lms_points_ledger",
        [
            {
                "user_id": user_id,
                "points": int(points),
                "source_type": source_type,
                "source_id": source_id,
            }
        ],
    )


def _lms_update_course_progress(rest: Any, *, user_id: str, course_id: str) -> Dict[str, Any]:
    modules = rest.select_where(
        "EFAIX_lms_course_modules",
        filters={"course_id": f"eq.{course_id}"},
        columns="id",
        limit=2000,
    )
    module_ids = [str(m.get("id") or "") for m in modules if m.get("id")]
    if not module_ids:
        row = {
            "course_id": course_id,
            "user_id": user_id,
            "completion_percent": 0,
            "time_spent_seconds": 0,
            "updated_at": iso_utc_now(),
        }
        rest.upsert("EFAIX_lms_course_progress", [row], conflict="course_id,user_id")
        return row

    lessons = rest.select_where(
        "EFAIX_lms_lessons",
        filters={"module_id": _lms_filter_in(module_ids)},
        columns="id",
        limit=5000,
    )
    lesson_ids = [str(l.get("id") or "") for l in lessons if l.get("id")]
    if not lesson_ids:
        row = {
            "course_id": course_id,
            "user_id": user_id,
            "completion_percent": 0,
            "time_spent_seconds": 0,
            "updated_at": iso_utc_now(),
        }
        rest.upsert("EFAIX_lms_course_progress", [row], conflict="course_id,user_id")
        return row

    progress_rows = rest.select_where(
        "EFAIX_lms_lesson_progress",
        filters={"lesson_id": _lms_filter_in(lesson_ids), "user_id": f"eq.{user_id}"},
        columns="status,time_spent_seconds,lesson_id",
        limit=10000,
    )
    completed = 0
    time_spent = 0
    for row in progress_rows:
        status = str(row.get("status") or "")
        if status == "completed":
            completed += 1
        time_spent += int(row.get("time_spent_seconds") or 0)
    completion_percent = round((completed / max(1, len(lesson_ids))) * 100, 2)
    payload = {
        "course_id": course_id,
        "user_id": user_id,
        "completion_percent": completion_percent,
        "time_spent_seconds": time_spent,
        "completed_at": iso_utc_now() if completion_percent >= 100 else None,
        "updated_at": iso_utc_now(),
    }
    rest.upsert("EFAIX_lms_course_progress", [payload], conflict="course_id,user_id")
    return payload


@APP.get("/api/lms/users")
def lms_users(role: Optional[str] = Query(default=None), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    filters: Dict[str, str] = {}
    if not _is_superadmin(user):
        school_id = _user_school_id(user)
        if not school_id:
            return {"users": []}
        filters["school_id"] = f"eq.{school_id}"
    if role:
        filters["role"] = f"eq.{str(role).strip().lower()}"
    rows = rest.select_where(
        "EFAIX_users",
        filters=filters,
        columns="id,full_name,email,role,school_id",
        limit=1000,
    )
    return {"users": rows}


@APP.get("/api/lms/courses")
def lms_courses(
    course_id: Optional[str] = Query(default=None),
    school_id: Optional[str] = Query(default=None),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    if course_id:
        course = _lms_course_row(rest, course_id)
        if not _lms_is_course_member(rest, user, course):
            raise HTTPException(status_code=403, detail="Forbidden")
        return {"courses": [course]}
    courses = _lms_courses_for_user(rest, user, school_id=school_id if _is_superadmin(user) else None)
    return {"courses": courses}


@APP.post("/api/lms/courses")
def lms_create_course(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()

    title = str(body.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="title is required")
    school_id = _user_school_id(user) if not _is_superadmin(user) else str(body.get("school_id") or "").strip() or None
    if not school_id and not _is_superadmin(user):
        raise HTTPException(status_code=400, detail="school_id is required")

    enrollment_mode = str(body.get("enrollment_mode") or "manual").strip().lower()
    if enrollment_mode not in {"manual", "self", "auto"}:
        enrollment_mode = "manual"
    self_enroll_code = str(body.get("self_enroll_code") or "").strip() or None
    payload = {
        "school_id": school_id,
        "created_by": str(user.get("id") or ""),
        "title": title,
        "code": (str(body.get("code") or "").strip() or None),
        "status": (str(body.get("status") or "draft").strip().lower() or "draft"),
        "description": (str(body.get("description") or "").strip() or None),
        "start_date": body.get("start_date"),
        "end_date": body.get("end_date"),
        "cover_url": (str(body.get("cover_url") or "").strip() or None),
        "enrollment_mode": enrollment_mode,
        "self_enroll_code": self_enroll_code if enrollment_mode == "self" else None,
        "drip_enabled": bool(body.get("drip_enabled")),
        "language": str(body.get("language") or "en").strip() or "en",
        "version": max(1, int(body.get("version") or 1)),
        "created_at": iso_utc_now(),
        "updated_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_courses", [payload])
    return {"course": created[0] if created else payload}


@APP.put("/api/lms/courses/{course_id}")
def lms_update_course(course_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")

    patch: Dict[str, Any] = {}
    for key in ["title", "code", "status", "description", "start_date", "end_date", "cover_url", "drip_enabled", "language"]:
        if key in body:
            patch[key] = body.get(key)
    if "version" in body:
        patch["version"] = max(1, int(body.get("version") or 1))
    if "enrollment_mode" in body:
        mode = str(body.get("enrollment_mode") or "manual").strip().lower()
        if mode in {"manual", "self", "auto"}:
            patch["enrollment_mode"] = mode
            if mode != "self":
                patch["self_enroll_code"] = None
    if "self_enroll_code" in body:
        patch["self_enroll_code"] = str(body.get("self_enroll_code") or "").strip() or None
    patch["updated_at"] = iso_utc_now()
    if patch:
        rest.patch_where("EFAIX_lms_courses", {"id": f"eq.{course_id}"}, patch)
    return {"ok": True}


@APP.post("/api/lms/courses/{course_id}/self-enroll")
def lms_self_enroll(course_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Students only")
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    mode = str(course.get("enrollment_mode") or "manual").strip().lower()
    if mode == "manual":
        raise HTTPException(status_code=403, detail="Self-enroll not enabled")
    if mode == "self":
        expected = str(course.get("self_enroll_code") or "").strip()
        provided = str(body.get("code") or body.get("self_enroll_code") or "").strip()
        if expected and provided != expected:
            raise HTTPException(status_code=403, detail="Invalid enrollment code")
    payload = {
        "course_id": course_id,
        "user_id": user.get("id"),
        "role": "student",
        "status": "active",
        "enrolled_at": iso_utc_now(),
    }
    created = rest.upsert("EFAIX_lms_enrollments", [payload], conflict="course_id,user_id")
    return {"enrollment": created[0] if created else payload}


@APP.post("/api/lms/self-enroll")
def lms_self_enroll_by_code(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    course_code = str(body.get("course_code") or body.get("course_id") or "").strip()
    if not course_code:
        raise HTTPException(status_code=400, detail="course_code is required")
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Students only")
    rest = _lms_rest()
    course = None
    if re.match(r"^[0-9a-fA-F-]{36}$", course_code):
        course = _lms_course_row(rest, course_code)
    else:
        rows = rest.select_where("EFAIX_lms_courses", filters={"code": f"eq.{course_code}"}, limit=1)
        course = rows[0] if rows else None
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    mode = str(course.get("enrollment_mode") or "manual").strip().lower()
    if mode == "manual":
        raise HTTPException(status_code=403, detail="Self-enroll not enabled")
    if mode == "self":
        expected = str(course.get("self_enroll_code") or "").strip()
        provided = str(body.get("code") or body.get("self_enroll_code") or "").strip()
        if expected and provided != expected:
            raise HTTPException(status_code=403, detail="Invalid enrollment code")
    payload = {
        "course_id": course.get("id"),
        "user_id": user.get("id"),
        "role": "student",
        "status": "active",
        "enrolled_at": iso_utc_now(),
    }
    created = rest.upsert("EFAIX_lms_enrollments", [payload], conflict="course_id,user_id")
    return {"enrollment": created[0] if created else payload, "course": course}


@APP.delete("/api/lms/courses/{course_id}")
def lms_delete_course(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    rest.delete_where("EFAIX_lms_courses", {"id": f"eq.{course_id}"})
    return {"ok": True}


@APP.get("/api/lms/courses/{course_id}/files")
def lms_list_course_files(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    rows = rest.select_where(
        "EFAIX_lms_course_files",
        filters={"course_id": f"eq.{course_id}"},
        columns="id,title,file_url,file_type,size_bytes,created_at",
        order="created_at.desc",
        limit=200,
    )
    files = []
    for row in rows:
        file_url = str(row.get("file_url") or "")
        files.append(
            {
                "id": row.get("id"),
                "title": row.get("title"),
                "file_url": file_url,
                "download_url": _lms_signed_url(file_url),
                "file_type": row.get("file_type"),
                "size_bytes": row.get("size_bytes"),
                "created_at": row.get("created_at"),
            }
        )
    return {"files": files}


@APP.post("/api/lms/courses/{course_id}/files")
async def lms_upload_course_files(
    course_id: str,
    files: List[UploadFile] = File(...),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    if STORAGE is None:
        raise HTTPException(status_code=500, detail="Storage not configured")

    inserted_rows: List[Dict[str, Any]] = []
    for upload in files:
        filename = str(upload.filename or "file")
        content_type = str(upload.content_type or "application/octet-stream")
        content = await upload.read()
        if not content:
            continue
        if len(content) > MAX_LMS_FILE_BYTES:
            raise HTTPException(status_code=413, detail="File too large")
        safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", filename)
        key = f"lms/courses/{course_id}/{new_id('file')}_{safe_name}"
        sb_uri = STORAGE.upload_bytes(key=key, data=content, content_type=content_type)
        inserted_rows.append(
            {
                "course_id": course_id,
                "uploaded_by": str(user.get("id") or ""),
                "title": filename,
                "file_url": sb_uri,
                "file_type": content_type,
                "size_bytes": len(content),
                "created_at": iso_utc_now(),
            }
        )
    if inserted_rows:
        rest.insert("EFAIX_lms_course_files", inserted_rows)
    return {"ok": True}


@APP.get("/api/lms/enrollments")
def lms_list_enrollments(course_id: str = Query(...), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course_id}"},
        columns="id,role,user_id",
        limit=500,
    )
    user_ids = {str(row.get("user_id") or "") for row in enrollments if row.get("user_id")}
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email",
            limit=max(200, len(user_ids) or 0),
        )
        if user_ids
        else []
    )
    user_by_id = {str(u.get("id") or ""): u for u in users}
    out = []
    for row in enrollments:
        u = user_by_id.get(str(row.get("user_id") or ""), {})
        out.append(
            {
                "id": row.get("id"),
                "role": row.get("role"),
                "user_id": row.get("user_id"),
                "user_name": u.get("full_name"),
                "user_email": u.get("email"),
            }
        )
    return {"enrollments": out}


@APP.get("/api/lms/courses/{course_id}/teachers")
def lms_course_teachers(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course_id}", "role": _lms_filter_in(["teacher", "ta"])},
        columns="user_id",
        limit=500,
    )
    teacher_ids = {str(row.get("user_id") or "") for row in enrollments if row.get("user_id")}
    created_by = str(course.get("created_by") or "")
    if created_by:
        teacher_ids.add(created_by)
    teachers = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(teacher_ids)},
            columns="id,full_name,email,role",
            limit=500,
        )
        if teacher_ids
        else []
    )
    return {"teachers": teachers}


@APP.get("/api/lms/courses/{course_id}/roster")
def lms_course_roster(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course_id}"},
        columns="id,user_id,role,status,enrolled_at",
        limit=2000,
    )
    user_ids = [str(row.get("user_id") or "") for row in enrollments if row.get("user_id")]
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email,role",
            limit=2000,
        )
        if user_ids
        else []
    )
    user_map = {str(u.get("id") or ""): u for u in users}
    return {"roster": [{**row, "user": user_map.get(str(row.get("user_id") or ""))} for row in enrollments]}


@APP.post("/api/lms/enrollments")
def lms_add_enrollment(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course_id = str(body.get("course_id") or "").strip()
    if not course_id:
        raise HTTPException(status_code=400, detail="course_id is required")
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")

    email = str(body.get("user_email") or "").strip().lower()
    role = str(body.get("role") or "student").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="user_email is required")
    if role not in {"student", "teacher", "ta"}:
        raise HTTPException(status_code=400, detail="Invalid role")
    target = _lms_user_by_email(rest, email)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if not _is_superadmin(user):
        actor_school_id = _user_school_id(user)
        if actor_school_id and str(target.get("school_id") or "") != actor_school_id:
            raise HTTPException(status_code=403, detail="User is not in your school")
    rest.upsert(
        "EFAIX_lms_enrollments",
        [{"course_id": course_id, "user_id": target.get("id"), "role": role, "status": "active"}],
        conflict="course_id,user_id",
    )
    return {"ok": True}


@APP.delete("/api/lms/enrollments/{enrollment_id}")
def lms_remove_enrollment(enrollment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"id": f"eq.{enrollment_id}"},
        columns="course_id",
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    course = _lms_course_row(rest, rows[0].get("course_id"))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    rest.delete_where("EFAIX_lms_enrollments", {"id": f"eq.{enrollment_id}"})
    return {"ok": True}


@APP.get("/api/lms/assignments")
def lms_list_assignments(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    if not course_ids:
        return {"assignments": []}
    assignments = rest.select_where(
        "EFAIX_lms_assignments",
        filters={"course_id": _lms_filter_in(course_ids)},
        columns="id,title,course_id,due_at,max_points,allow_late,instructions",
        order="due_at.asc",
        limit=500,
    )
    course_title_by_id = {str(c.get("id") or ""): c.get("title") for c in courses}
    out = []
    for a in assignments:
        out.append({**a, "course_title": course_title_by_id.get(str(a.get("course_id") or ""))})
    return {"assignments": out}


@APP.post("/api/lms/assignments")
def lms_create_assignment(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course_id = str(body.get("course_id") or "").strip()
    if not course_id:
        raise HTTPException(status_code=400, detail="course_id is required")
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    title = str(body.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="title is required")
    payload = {
        "course_id": course_id,
        "module_id": body.get("module_id"),
        "created_by": str(user.get("id") or ""),
        "title": title,
        "instructions": (str(body.get("instructions") or "").strip() or None),
        "due_at": body.get("due_at"),
        "max_points": body.get("max_points") or 100,
        "allow_late": bool(body.get("allow_late") or False),
        "assignment_type": str(body.get("assignment_type") or "file").strip().lower() or "file",
        "attempts_allowed": int(body.get("attempts_allowed") or 1),
        "passing_score": body.get("passing_score"),
        "created_at": iso_utc_now(),
        "updated_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_assignments", [payload])
    return {"assignment": created[0] if created else payload}


@APP.put("/api/lms/assignments/{assignment_id}")
def lms_update_assignment(
    assignment_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where(
        "EFAIX_lms_assignments",
        filters={"id": f"eq.{assignment_id}"},
        columns="id,course_id",
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    course = _lms_course_row(rest, rows[0].get("course_id"))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    patch: Dict[str, Any] = {}
    for key in ["title", "instructions", "due_at", "max_points", "allow_late", "assignment_type", "attempts_allowed", "passing_score", "module_id"]:
        if key in body:
            patch[key] = body.get(key)
    patch["updated_at"] = iso_utc_now()
    rest.patch_where("EFAIX_lms_assignments", {"id": f"eq.{assignment_id}"}, patch)
    return {"ok": True}


@APP.delete("/api/lms/assignments/{assignment_id}")
def lms_delete_assignment(assignment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where(
        "EFAIX_lms_assignments",
        filters={"id": f"eq.{assignment_id}"},
        columns="course_id",
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    course = _lms_course_row(rest, rows[0].get("course_id"))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Forbidden")
    rest.delete_where("EFAIX_lms_assignments", {"id": f"eq.{assignment_id}"})
    return {"ok": True}


@APP.get("/api/lms/assignments/{assignment_id}/submissions")
def lms_assignment_submissions(assignment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")

    if str(user.get("role") or "").lower() == "student":
        submissions = rest.select_where(
            "EFAIX_lms_submissions",
            filters={"assignment_id": f"eq.{assignment_id}", "student_id": f"eq.{user.get('id')}"},
            limit=1,
        )
        return {
            "submissions": [
                {**row, "download_url": _lms_signed_url(str(row.get("file_url") or ""))}
                for row in submissions
            ]
        }

    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")

    submissions = rest.select_where(
        "EFAIX_lms_submissions",
        filters={"assignment_id": f"eq.{assignment_id}"},
        order="submitted_at.desc",
        limit=2000,
    )
    student_ids = {str(row.get("student_id") or "") for row in submissions if row.get("student_id")}
    students = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(student_ids)},
            columns="id,full_name,email",
            limit=2000,
        )
        if student_ids
        else []
    )
    student_map = {str(s.get("id") or ""): s for s in students}
    out = []
    for row in submissions:
        sid = str(row.get("student_id") or "")
        student = student_map.get(sid, {})
        file_url = str(row.get("file_url") or "")
        out.append(
            {
                **row,
                "student_name": student.get("full_name"),
                "student_email": student.get("email"),
                "download_url": _lms_signed_url(file_url),
            }
        )
    return {"submissions": out}


@APP.post("/api/lms/assignments/{assignment_id}/submissions")
def lms_submit_assignment(assignment_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Student only")
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    attempts_allowed = int(assignment.get("attempts_allowed") or 1)
    existing = rest.select_where(
        "EFAIX_lms_submissions",
        filters={"assignment_id": f"eq.{assignment_id}", "student_id": f"eq.{user.get('id')}"},
        columns="id,attempt_count",
        limit=1,
    )
    current_attempts = int(existing[0].get("attempt_count") or 1) if existing else 0
    if attempts_allowed > 0 and current_attempts >= attempts_allowed:
        raise HTTPException(status_code=403, detail="Attempts limit reached")
    next_attempt = current_attempts + 1
    payload = {
        "assignment_id": assignment_id,
        "student_id": user.get("id"),
        "submitted_at": iso_utc_now(),
        "text_response": str(body.get("text_response") or "").strip() or None,
        "file_url": body.get("file_url"),
        "status": "submitted",
        "attempt_count": next_attempt,
        "updated_at": iso_utc_now(),
    }
    created = rest.upsert("EFAIX_lms_submissions", [payload], conflict="assignment_id,student_id")
    _lms_award_points(rest, str(user.get("id") or ""), 20, "assignment_submitted", assignment_id)
    submission = created[0] if created else payload
    file_url = str(submission.get("file_url") or "")
    return {"submission": {**submission, "download_url": _lms_signed_url(file_url)}}


@APP.post("/api/lms/submissions/{submission_id}/grade")
def lms_grade_submission(submission_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    submissions = rest.select_where(
        "EFAIX_lms_submissions",
        filters={"id": f"eq.{submission_id}"},
        limit=1,
    )
    if not submissions:
        raise HTTPException(status_code=404, detail="Submission not found")
    submission = submissions[0]
    assignment_id = str(submission.get("assignment_id") or "")
    assignments = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not assignments:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = assignments[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    score = float(body.get("score") or 0)
    feedback = str(body.get("feedback") or "").strip() or None
    rest.patch_where(
        "EFAIX_lms_submissions",
        {"id": f"eq.{submission_id}"},
        {
            "grade": score,
            "feedback": feedback,
            "graded_by": user.get("id"),
            "graded_at": iso_utc_now(),
            "updated_at": iso_utc_now(),
        },
    )
    rest.upsert(
        "EFAIX_lms_grades",
        [
            {
                "course_id": assignment.get("course_id"),
                "student_id": submission.get("student_id"),
                "assignment_id": assignment_id,
                "score": score,
                "max_score": float(assignment.get("max_points") or 100),
                "graded_by": user.get("id"),
                "graded_at": iso_utc_now(),
            }
        ],
        conflict="course_id,student_id,assignment_id",
    )
    return {"ok": True}


@APP.post("/api/lms/assignments/{assignment_id}/submission-file")
async def lms_upload_assignment_submission_file(
    assignment_id: str,
    file: UploadFile = File(...),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Student only")
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    if STORAGE is None:
        raise HTTPException(status_code=500, detail="Storage not configured")

    filename = str(file.filename or "submission")
    content_type = str(file.content_type or "application/octet-stream")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(content) > MAX_LMS_FILE_BYTES:
        raise HTTPException(status_code=413, detail="File too large")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", filename)
    key = f"lms/submissions/{assignment_id}/{new_id('submission')}_{safe_name}"
    sb_uri = STORAGE.upload_bytes(key=key, data=content, content_type=content_type)
    return {"file_url": sb_uri, "download_url": _lms_signed_url(sb_uri)}


@APP.get("/api/lms/assignments/{assignment_id}/teams")
def lms_assignment_teams(assignment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    groups = rest.select_where(
        "EFAIX_lms_groups",
        filters={"course_id": f"eq.{course.get('id')}"},
        columns="id,name",
        limit=2000,
    )
    group_ids = [str(g.get("id") or "") for g in groups if g.get("id")]
    assigned = (
        rest.select_where(
            "EFAIX_lms_team_assignments",
            filters={"assignment_id": f"eq.{assignment_id}"},
            columns="group_id",
            limit=2000,
        )
        if group_ids
        else []
    )
    assigned_ids = {str(r.get("group_id") or "") for r in assigned if r.get("group_id")}
    return {
        "groups": groups,
        "assigned_group_ids": list(assigned_ids),
    }


@APP.put("/api/lms/assignments/{assignment_id}/teams")
def lms_update_assignment_teams(
    assignment_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    group_ids = body.get("group_ids") if isinstance(body.get("group_ids"), list) else []
    group_ids = [str(g).strip() for g in group_ids if str(g).strip()]
    if group_ids:
        groups = rest.select_where(
            "EFAIX_lms_groups",
            filters={"id": _lms_filter_in(group_ids), "course_id": f"eq.{course.get('id')}"},
            columns="id",
            limit=2000,
        )
        valid_ids = {str(row.get("id") or "") for row in groups}
        group_ids = [gid for gid in group_ids if gid in valid_ids]
    rest.delete_where("EFAIX_lms_team_assignments", {"assignment_id": f"eq.{assignment_id}"})
    if group_ids:
        rest.insert(
            "EFAIX_lms_team_assignments",
            [{"assignment_id": assignment_id, "group_id": gid} for gid in group_ids],
        )
    return {"ok": True, "group_ids": group_ids}


@APP.get("/api/lms/assignments/{assignment_id}/peer-reviews")
def lms_peer_reviews(assignment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    filters = {"assignment_id": f"eq.{assignment_id}"}
    if not _lms_can_manage_course(rest, user, course):
        filters["or"] = f"(reviewer_id.eq.{user.get('id')},reviewee_id.eq.{user.get('id')})"
    reviews = rest.select_where("EFAIX_lms_peer_reviews", filters=filters, limit=2000)
    user_ids = {str(r.get("reviewer_id") or "") for r in reviews} | {str(r.get("reviewee_id") or "") for r in reviews}
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email",
            limit=2000,
        )
        if user_ids
        else []
    )
    user_map = {str(u.get("id") or ""): u for u in users}
    return {
        "reviews": [
            {
                **row,
                "reviewer": user_map.get(str(row.get("reviewer_id") or "")),
                "reviewee": user_map.get(str(row.get("reviewee_id") or "")),
            }
            for row in reviews
        ]
    }


@APP.post("/api/lms/assignments/{assignment_id}/peer-reviews")
def lms_add_peer_review(
    assignment_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_assignments", filters={"id": f"eq.{assignment_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Assignment not found")
    assignment = rows[0]
    course = _lms_course_row(rest, str(assignment.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    reviewee_id = str(body.get("reviewee_id") or "").strip()
    if not reviewee_id:
        raise HTTPException(status_code=400, detail="reviewee_id is required")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course.get('id')}", "user_id": f"eq.{reviewee_id}"},
        columns="id",
        limit=1,
    )
    if not enrollments:
        raise HTTPException(status_code=400, detail="Reviewee is not enrolled in the course")
    score = body.get("score")
    feedback = str(body.get("feedback") or "").strip() or None
    existing = rest.select_where(
        "EFAIX_lms_peer_reviews",
        filters={
            "assignment_id": f"eq.{assignment_id}",
            "reviewer_id": f"eq.{user.get('id')}",
            "reviewee_id": f"eq.{reviewee_id}",
        },
        limit=1,
    )
    payload = {
        "assignment_id": assignment_id,
        "reviewer_id": user.get("id"),
        "reviewee_id": reviewee_id,
        "score": score,
        "feedback": feedback,
        "created_at": iso_utc_now(),
    }
    if existing:
        rest.patch_where(
            "EFAIX_lms_peer_reviews",
            {"id": f"eq.{existing[0].get('id')}"},
            {"score": score, "feedback": feedback},
        )
    else:
        rest.insert("EFAIX_lms_peer_reviews", [payload])
    return {"ok": True}


@APP.get("/api/lms/groups")
def lms_groups(course_id: Optional[str] = Query(default=None), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    filters: Dict[str, str] = {}
    if course_id:
        course = _lms_course_row(rest, course_id)
        if not _lms_is_course_member(rest, user, course):
            raise HTTPException(status_code=403, detail="Course access required")
        filters["course_id"] = f"eq.{course_id}"
    else:
        courses = _lms_courses_for_user(rest, user)
        course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
        if not course_ids:
            return {"groups": []}
        filters["course_id"] = _lms_filter_in(course_ids)
    rows = rest.select_where("EFAIX_lms_groups", filters=filters, order="created_at.desc", limit=2000)
    return {"groups": rows}


@APP.post("/api/lms/groups")
def lms_create_group(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    course_id = str(body.get("course_id") or "").strip()
    name = str(body.get("name") or "").strip()
    if not course_id or not name:
        raise HTTPException(status_code=400, detail="course_id and name are required")
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    payload = {
        "course_id": course_id,
        "name": name,
        "created_by": user.get("id"),
        "created_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_groups", [payload])
    return {"group": created[0] if created else payload}


@APP.put("/api/lms/groups/{group_id}")
def lms_update_group(group_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_groups", filters={"id": f"eq.{group_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Group not found")
    group = rows[0]
    course = _lms_course_row(rest, str(group.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    patch = {}
    if "name" in body:
        patch["name"] = str(body.get("name") or "").strip()
    if patch:
        rest.patch_where("EFAIX_lms_groups", {"id": f"eq.{group_id}"}, patch)
    return {"ok": True}


@APP.delete("/api/lms/groups/{group_id}")
def lms_delete_group(group_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_groups", filters={"id": f"eq.{group_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Group not found")
    group = rows[0]
    course = _lms_course_row(rest, str(group.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rest.delete_where("EFAIX_lms_groups", {"id": f"eq.{group_id}"})
    return {"ok": True}


@APP.get("/api/lms/groups/{group_id}/members")
def lms_group_members(group_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    group_rows = rest.select_where("EFAIX_lms_groups", filters={"id": f"eq.{group_id}"}, limit=1)
    if not group_rows:
        raise HTTPException(status_code=404, detail="Group not found")
    group = group_rows[0]
    course = _lms_course_row(rest, str(group.get("course_id") or ""))
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    members = rest.select_where("EFAIX_lms_group_members", filters={"group_id": f"eq.{group_id}"}, limit=2000)
    user_ids = [str(m.get("user_id") or "") for m in members if m.get("user_id")]
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email,role",
            limit=2000,
        )
        if user_ids
        else []
    )
    user_map = {str(u.get("id") or ""): u for u in users}
    return {
        "members": [
            {**row, "user": user_map.get(str(row.get("user_id") or ""))}
            for row in members
        ]
    }


@APP.post("/api/lms/groups/{group_id}/members")
def lms_add_group_member(group_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    group_rows = rest.select_where("EFAIX_lms_groups", filters={"id": f"eq.{group_id}"}, limit=1)
    if not group_rows:
        raise HTTPException(status_code=404, detail="Group not found")
    group = group_rows[0]
    course = _lms_course_row(rest, str(group.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    email = str(body.get("email") or "").strip().lower()
    target = _lms_user_by_email(rest, email)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    rest.upsert(
        "EFAIX_lms_group_members",
        [{"group_id": group_id, "user_id": target.get("id")}],
        conflict="group_id,user_id",
    )
    return {"ok": True}


@APP.delete("/api/lms/groups/{group_id}/members/{member_id}")
def lms_remove_group_member(group_id: str, member_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    group_rows = rest.select_where("EFAIX_lms_groups", filters={"id": f"eq.{group_id}"}, limit=1)
    if not group_rows:
        raise HTTPException(status_code=404, detail="Group not found")
    group = group_rows[0]
    course = _lms_course_row(rest, str(group.get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rest.delete_where("EFAIX_lms_group_members", {"id": f"eq.{member_id}", "group_id": f"eq.{group_id}"})
    return {"ok": True}

@APP.get("/api/lms/teacher-evaluations")
def lms_teacher_evaluations(
    course_id: Optional[str] = Query(default=None),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    filters: Dict[str, str] = {}
    role = str(user.get("role") or "").lower()
    if role == "student":
        filters["student_id"] = f"eq.{user.get('id')}"
    elif not course_id:
        courses = _lms_courses_for_user(rest, user)
        course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
        if not course_ids:
            return {"evaluations": []}
        filters["course_id"] = _lms_filter_in(course_ids)
    if course_id:
        course = _lms_course_row(rest, course_id)
        if role == "student" and not _lms_is_course_member(rest, user, course):
            raise HTTPException(status_code=403, detail="Course access required")
        if role in {"teacher", "admin", "superadmin"} and not _lms_can_manage_course(rest, user, course):
            raise HTTPException(status_code=403, detail="Course manager only")
        filters["course_id"] = f"eq.{course_id}"
    rows = rest.select_where("EFAIX_lms_teacher_evaluations", filters=filters, order="created_at.desc", limit=2000)
    teacher_ids = {str(r.get("teacher_id") or "") for r in rows if r.get("teacher_id")}
    student_ids = {str(r.get("student_id") or "") for r in rows if r.get("student_id")}
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(teacher_ids | student_ids)},
            columns="id,full_name,email,role",
            limit=2000,
        )
        if teacher_ids or student_ids
        else []
    )
    user_map = {str(u.get("id") or ""): u for u in users}
    return {
        "evaluations": [
            {
                **row,
                "teacher": user_map.get(str(row.get("teacher_id") or "")),
                "student": user_map.get(str(row.get("student_id") or "")),
            }
            for row in rows
        ]
    }


@APP.post("/api/lms/teacher-evaluations")
def lms_add_teacher_evaluation(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Student only")
    rest = _lms_rest()
    course_id = str(body.get("course_id") or "").strip()
    teacher_id = str(body.get("teacher_id") or "").strip()
    rating = int(body.get("rating") or 0)
    if not course_id or not teacher_id or rating <= 0:
        raise HTTPException(status_code=400, detail="course_id, teacher_id, and rating are required")
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    teacher_enroll = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course_id}", "user_id": f"eq.{teacher_id}", "role": _lms_filter_in(["teacher", "ta"])},
        limit=1,
    )
    if not teacher_enroll and course.get("created_by") != teacher_id:
        raise HTTPException(status_code=400, detail="Teacher not assigned to course")
    payload = {
        "course_id": course_id,
        "student_id": user.get("id"),
        "teacher_id": teacher_id,
        "rating": rating,
        "feedback": str(body.get("feedback") or "").strip() or None,
        "created_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_teacher_evaluations", [payload])
    return {"evaluation": created[0] if created else payload}


@APP.get("/api/lms/grades")
def lms_list_grades(course_id: Optional[str] = Query(default=None), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    role = str(user.get("role") or "").lower()
    filters: Dict[str, str] = {}
    if role == "student":
        filters["student_id"] = f"eq.{user.get('id')}"
        courses = _lms_courses_for_user(rest, user)
    else:
        courses = _lms_courses_for_user(rest, user)
        course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
        if course_id:
            if course_id not in course_ids and not _is_superadmin(user):
                raise HTTPException(status_code=403, detail="Forbidden")
            filters["course_id"] = f"eq.{course_id}"
        elif course_ids:
            filters["course_id"] = _lms_filter_in(course_ids)
        else:
            return {"grades": []}

    rows = rest.select_where(
        "EFAIX_lms_grades",
        filters=filters,
        columns="id,course_id,assignment_id,score,max_score",
        limit=1000,
    )
    assignment_ids = {str(r.get("assignment_id") or "") for r in rows if r.get("assignment_id")}
    assignments = (
        rest.select_where(
            "EFAIX_lms_assignments",
            filters={"id": _lms_filter_in(assignment_ids)},
            columns="id,title,course_id",
            limit=max(200, len(assignment_ids) or 0),
        )
        if assignment_ids
        else []
    )
    assignment_by_id = {str(a.get("id") or ""): a for a in assignments}
    course_title_by_id = {str(c.get("id") or ""): c.get("title") for c in courses}
    out = []
    for row in rows:
        assignment = assignment_by_id.get(str(row.get("assignment_id") or ""), {})
        course_title = course_title_by_id.get(str(row.get("course_id") or "")) or assignment.get("course_title")
        assessment_title = assignment.get("title")
        out.append(
            {
                "id": row.get("id"),
                "course_id": row.get("course_id"),
                "assessment_title": assessment_title,
                "assessment_type": "assignment" if assignment.get("title") else "assessment",
                "course_title": course_title,
                "score": row.get("score"),
                "max_score": row.get("max_score"),
            }
        )
    return {"grades": out}


@APP.get("/api/lms/gradebook")
def lms_gradebook(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    if not course_ids:
        return {"entries": []}
    grades = rest.select_where(
        "EFAIX_lms_grades",
        filters={"course_id": _lms_filter_in(course_ids)},
        columns="course_id,student_id,assignment_id,score,max_score,graded_at",
        limit=1000,
    )
    assignment_ids = {str(r.get("assignment_id") or "") for r in grades if r.get("assignment_id")}
    student_ids = {str(r.get("student_id") or "") for r in grades if r.get("student_id")}
    course_title_by_id = {str(c.get("id") or ""): c.get("title") for c in courses}
    assignments = (
        rest.select_where(
            "EFAIX_lms_assignments",
            filters={"id": _lms_filter_in(assignment_ids)},
            columns="id,title",
            limit=max(200, len(assignment_ids) or 0),
        )
        if assignment_ids
        else []
    )
    students = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(student_ids)},
            columns="id,full_name,email",
            limit=max(200, len(student_ids) or 0),
        )
        if student_ids
        else []
    )
    assignment_title_by_id = {str(a.get("id") or ""): a.get("title") for a in assignments}
    student_name_by_id = {
        str(s.get("id") or ""): (s.get("full_name") or s.get("email") or "").strip() for s in students
    }
    entries = []
    for row in grades:
        assignment_title = assignment_title_by_id.get(str(row.get("assignment_id") or ""))
        assessment_title = assignment_title
        assessment_type = "assignment" if assignment_title else "assessment"
        course_id = str(row.get("course_id") or "")
        entries.append(
            {
                "course_id": course_id,
                "course_title": course_title_by_id.get(course_id),
                "student_name": student_name_by_id.get(str(row.get("student_id") or "")),
                "assessment_title": assessment_title,
                "assessment_type": assessment_type,
                "score": row.get("score"),
                "max_score": row.get("max_score"),
                "graded_at": row.get("graded_at"),
            }
        )
    return {"entries": entries}


@APP.get("/api/lms/calendar/events")
def lms_calendar_events(
    start: Optional[str] = Query(default=None),
    end: Optional[str] = Query(default=None),
    session: Optional[str] = Depends(_session_token),
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    events = _lms_calendar_events_for_user(rest, user, start=start, end=end)
    return {"events": events}


@APP.get("/api/lms/calendar")
def lms_calendar_summary(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    start = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    end = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat().replace("+00:00", "Z")
    events = _lms_calendar_events_for_user(rest, user, start=start, end=end)
    return {"events": events}


@APP.post("/api/lms/calendar/events")
def lms_create_calendar_event(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    title = str(body.get("title") or "").strip()
    start_at = body.get("start_at")
    end_at = body.get("end_at")
    class_ids = body.get("class_ids") or []
    teacher_ids = body.get("teacher_ids") or []
    if not title or not start_at or not end_at:
        raise HTTPException(status_code=400, detail="title/start_at/end_at required")
    if not class_ids or not teacher_ids:
        raise HTTPException(status_code=400, detail="class_ids and teacher_ids required")
    school_id = _user_school_id(user) if not _is_superadmin(user) else str(body.get("school_id") or "").strip() or None
    if not school_id and not _is_superadmin(user):
        raise HTTPException(status_code=400, detail="school_id is required")
    payload = {
        "school_id": school_id,
        "course_id": body.get("course_id"),
        "title": title,
        "description": (str(body.get("description") or "").strip() or None),
        "event_type": (str(body.get("event_type") or "course").strip().lower() or "course"),
        "start_at": start_at,
        "end_at": end_at,
        "location": (str(body.get("location") or "").strip() or None),
        "created_by": str(user.get("id") or ""),
        "created_at": iso_utc_now(),
        "updated_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_calendar_events", [payload])
    event_id = str((created[0] if created else {}).get("id") or "")
    if event_id:
        class_rows = [
            {"event_id": event_id, "class_id": cid, "created_at": iso_utc_now()} for cid in class_ids if cid
        ]
        teacher_rows = [
            {"event_id": event_id, "teacher_id": tid, "created_at": iso_utc_now()} for tid in teacher_ids if tid
        ]
        if class_rows:
            rest.insert("EFAIX_lms_calendar_event_classes", class_rows)
        if teacher_rows:
            rest.insert("EFAIX_lms_calendar_event_teachers", teacher_rows)
    return {"event": created[0] if created else payload}


@APP.put("/api/lms/calendar/events/{event_id}")
def lms_update_calendar_event(
    event_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)
):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_calendar_events", filters={"id": f"eq.{event_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Event not found")
    class_ids = body.get("class_ids") or []
    teacher_ids = body.get("teacher_ids") or []
    patch: Dict[str, Any] = {}
    for key in ["title", "description", "event_type", "start_at", "end_at", "location", "course_id"]:
        if key in body:
            patch[key] = body.get(key)
    patch["updated_at"] = iso_utc_now()
    rest.patch_where("EFAIX_lms_calendar_events", {"id": f"eq.{event_id}"}, patch)

    rest.delete_where("EFAIX_lms_calendar_event_classes", {"event_id": f"eq.{event_id}"})
    rest.delete_where("EFAIX_lms_calendar_event_teachers", {"event_id": f"eq.{event_id}"})
    if class_ids:
        class_rows = [
            {"event_id": event_id, "class_id": cid, "created_at": iso_utc_now()} for cid in class_ids if cid
        ]
        if class_rows:
            rest.insert("EFAIX_lms_calendar_event_classes", class_rows)
    if teacher_ids:
        teacher_rows = [
            {"event_id": event_id, "teacher_id": tid, "created_at": iso_utc_now()} for tid in teacher_ids if tid
        ]
        if teacher_rows:
            rest.insert("EFAIX_lms_calendar_event_teachers", teacher_rows)
    return {"ok": True}


@APP.delete("/api/lms/calendar/events/{event_id}")
def lms_delete_calendar_event(event_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    rest.delete_where("EFAIX_lms_calendar_events", {"id": f"eq.{event_id}"})
    return {"ok": True}


@APP.get("/api/lms/classes")
def lms_list_classes(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    role = str(user.get("role") or "").lower()
    if _is_admin_or_superadmin(user):
        filters: Dict[str, str] = {}
        if not _is_superadmin(user):
            school_id = _user_school_id(user)
            if not school_id:
                return {"classes": []}
            filters["school_id"] = f"eq.{school_id}"
        classes = rest.select_where("EFAIX_classes", filters=filters, columns="id,name,description,school_id", limit=500)
        return {"classes": classes}

    user_id = str(user.get("id") or "")
    if role == "teacher":
        links = rest.select_where("EFAIX_class_teachers", filters={"user_id": f"eq.{user_id}"}, columns="class_id")
    else:
        links = rest.select_where("EFAIX_class_students", filters={"user_id": f"eq.{user_id}"}, columns="class_id")
    class_ids = [str(row.get("class_id") or "") for row in links if row.get("class_id")]
    if not class_ids:
        return {"classes": []}
    classes = rest.select_where(
        "EFAIX_classes",
        filters={"id": _lms_filter_in(class_ids)},
        columns="id,name,description,school_id",
        limit=500,
    )
    return {"classes": classes}


@APP.post("/api/lms/classes")
def lms_create_class(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    school_id = _user_school_id(user) if not _is_superadmin(user) else str(body.get("school_id") or "").strip() or None
    if not school_id and not _is_superadmin(user):
        raise HTTPException(status_code=400, detail="school_id is required")
    payload = {
        "id": new_id("cls"),
        "name": name,
        "school_id": school_id,
        "description": (str(body.get("description") or "").strip() or None),
        "created_at": iso_utc_now(),
        "updated_at": iso_utc_now(),
    }
    rest.insert("EFAIX_classes", [payload])
    return {"class": payload}


@APP.put("/api/lms/classes/{class_id}")
def lms_update_class(class_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_classes", filters={"id": f"eq.{class_id}"}, columns="id,school_id", limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Class not found")
    if not _is_superadmin(user):
        school_id = _user_school_id(user)
        if school_id and str(rows[0].get("school_id") or "") != school_id:
            raise HTTPException(status_code=403, detail="Forbidden")
    patch: Dict[str, Any] = {}
    if "name" in body:
        patch["name"] = str(body.get("name") or "").strip()
    if "description" in body:
        patch["description"] = str(body.get("description") or "").strip() or None
    patch["updated_at"] = iso_utc_now()
    rest.patch_where("EFAIX_classes", {"id": f"eq.{class_id}"}, patch)
    return {"ok": True}


@APP.delete("/api/lms/classes/{class_id}")
def lms_delete_class(class_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    if not _is_superadmin(user):
        rows = rest.select_where("EFAIX_classes", filters={"id": f"eq.{class_id}"}, columns="school_id", limit=1)
        if not rows or str(rows[0].get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Forbidden")
    rest.delete_where("EFAIX_classes", {"id": f"eq.{class_id}"})
    return {"ok": True}


@APP.get("/api/lms/classes/{class_id}/members")
def lms_class_members(class_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    if not _is_superadmin(user):
        rows = rest.select_where("EFAIX_classes", filters={"id": f"eq.{class_id}"}, columns="school_id", limit=1)
        if not rows or str(rows[0].get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Forbidden")
    teacher_links = rest.select_where(
        "EFAIX_class_teachers",
        filters={"class_id": f"eq.{class_id}"},
        columns="id,user_id",
        limit=500,
    )
    student_links = rest.select_where(
        "EFAIX_class_students",
        filters={"class_id": f"eq.{class_id}"},
        columns="id,user_id",
        limit=500,
    )
    user_ids = {str(row.get("user_id") or "") for row in teacher_links + student_links if row.get("user_id")}
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email",
            limit=max(200, len(user_ids) or 0),
        )
        if user_ids
        else []
    )
    user_by_id = {str(u.get("id") or ""): u for u in users}
    members: List[Dict[str, Any]] = []
    for row in teacher_links:
        u = user_by_id.get(str(row.get("user_id") or ""), {})
        members.append(
            {
                "id": f"teacher:{row.get('id')}",
                "role": "teacher",
                "user_name": u.get("full_name"),
                "user_email": u.get("email"),
            }
        )
    for row in student_links:
        u = user_by_id.get(str(row.get("user_id") or ""), {})
        members.append(
            {
                "id": f"student:{row.get('id')}",
                "role": "student",
                "user_name": u.get("full_name"),
                "user_email": u.get("email"),
            }
        )
    return {"members": members}


@APP.post("/api/lms/classes/{class_id}/members")
def lms_add_class_member(class_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    email = str(body.get("user_email") or "").strip().lower()
    role = str(body.get("role") or "student").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="user_email is required")
    if role not in {"student", "teacher"}:
        raise HTTPException(status_code=400, detail="Invalid role")
    target = _lms_user_by_email(rest, email)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if not _is_superadmin(user):
        rows = rest.select_where("EFAIX_classes", filters={"id": f"eq.{class_id}"}, columns="school_id", limit=1)
        if not rows or str(rows[0].get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Forbidden")
        if str(target.get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="User is not in your school")
    if role == "teacher" and str(target.get("role") or "").lower() != "teacher":
        raise HTTPException(status_code=400, detail="User is not a teacher")
    if role == "student" and str(target.get("role") or "").lower() != "student":
        raise HTTPException(status_code=400, detail="User is not a student")
    table = "EFAIX_class_teachers" if role == "teacher" else "EFAIX_class_students"
    rest.upsert(
        table,
        [{"class_id": class_id, "user_id": target.get("id"), "created_at": iso_utc_now()}],
        conflict="class_id,user_id",
    )
    return {"ok": True}


@APP.delete("/api/lms/classes/{class_id}/members/{member_id}")
def lms_remove_class_member(class_id: str, member_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    if not _is_superadmin(user):
        rows = rest.select_where("EFAIX_classes", filters={"id": f"eq.{class_id}"}, columns="school_id", limit=1)
        if not rows or str(rows[0].get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Forbidden")
    raw = str(member_id or "")
    if raw.startswith("teacher:"):
        rest.delete_where("EFAIX_class_teachers", {"id": f"eq.{raw.split(':', 1)[1]}"})
    elif raw.startswith("student:"):
        rest.delete_where("EFAIX_class_students", {"id": f"eq.{raw.split(':', 1)[1]}"})
    else:
        rest.delete_where("EFAIX_class_teachers", {"id": f"eq.{raw}"})
        rest.delete_where("EFAIX_class_students", {"id": f"eq.{raw}"})
    return {"ok": True}


@APP.get("/api/lms/messages")
def lms_messages(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    user_id = str(user.get("id") or "")
    rows = rest.select_where(
        "EFAIX_lms_messages",
        filters={"or": f"(sender_id.eq.{user_id},recipient_id.eq.{user_id})"},
        columns="id,sender_id,recipient_id,subject,body,read_at,created_at",
        order="created_at.desc",
        limit=200,
    )
    user_ids = {str(row.get("sender_id") or "") for row in rows} | {
        str(row.get("recipient_id") or "") for row in rows
    }
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email",
            limit=max(200, len(user_ids) or 0),
        )
        if user_ids
        else []
    )
    user_by_id = {str(u.get("id") or ""): u for u in users}
    messages = []
    for row in rows:
        sender_id = str(row.get("sender_id") or "")
        recipient_id = str(row.get("recipient_id") or "")
        sender = user_by_id.get(sender_id, {})
        recipient = user_by_id.get(recipient_id, {})
        direction = "outbound" if sender_id == user_id else "inbound"
        messages.append(
            {
                "id": row.get("id"),
                "sender_id": sender_id,
                "recipient_id": recipient_id,
                "sender_name": sender.get("full_name") or sender.get("email"),
                "recipient_name": recipient.get("full_name") or recipient.get("email"),
                "subject": row.get("subject"),
                "body": row.get("body"),
                "read_at": row.get("read_at"),
                "direction": direction,
                "is_read": bool(row.get("read_at")),
                "created_at": row.get("created_at"),
            }
        )
    return {"messages": messages}


@APP.post("/api/lms/messages")
def lms_send_message(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    recipient_email = str(body.get("recipient_email") or "").strip().lower()
    message_body = str(body.get("body") or "").strip()
    subject = str(body.get("subject") or "").strip()
    if not recipient_email or not message_body:
        raise HTTPException(status_code=400, detail="recipient_email and body required")
    recipient = _lms_user_by_email(rest, recipient_email)
    if not recipient:
        raise HTTPException(status_code=404, detail="Recipient not found")
    if not _is_superadmin(user):
        if str(recipient.get("school_id") or "") != _user_school_id(user):
            raise HTTPException(status_code=403, detail="Recipient is not in your school")
    rest.insert(
        "EFAIX_lms_messages",
        [
            {
                "sender_id": str(user.get("id") or ""),
                "recipient_id": recipient.get("id"),
                "subject": subject or None,
                "body": message_body,
                "created_at": iso_utc_now(),
            }
        ],
    )
    return {"ok": True}


@APP.post("/api/lms/messages/{message_id}/read")
def lms_mark_message_read(message_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    user_id = str(user.get("id") or "")
    msg_id = str(message_id or "").strip()
    if not msg_id:
        raise HTTPException(status_code=400, detail="message_id required")
    rows = rest.select_where(
        "EFAIX_lms_messages",
        filters={"id": f"eq.{msg_id}"},
        columns="id,recipient_id,read_at",
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Message not found")
    row = rows[0]
    if str(row.get("recipient_id") or "") != user_id:
        raise HTTPException(status_code=403, detail="Only the recipient can mark read")
    if row.get("read_at"):
        return {"ok": True, "read_at": row.get("read_at")}
    read_at = iso_utc_now()
    rest.patch_where("EFAIX_lms_messages", {"id": f"eq.{msg_id}"}, {"read_at": read_at})
    return {"ok": True, "read_at": read_at}


@APP.get("/api/lms/notifications")
def lms_notifications(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where(
        "EFAIX_lms_notifications",
        filters={"user_id": f"eq.{user.get('id')}"},
        columns="id,title,body,type,course_id,created_by,is_read,created_at,read_at",
        order="created_at.desc",
        limit=200,
    )
    course_ids = {str(row.get("course_id") or "") for row in rows if row.get("course_id")}
    creator_ids = {str(row.get("created_by") or "") for row in rows if row.get("created_by")}
    courses = (
        rest.select_where(
            "EFAIX_lms_courses",
            filters={"id": _lms_filter_in(course_ids)},
            columns="id,title",
            limit=2000,
        )
        if course_ids
        else []
    )
    creators = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(creator_ids)},
            columns="id,full_name,email",
            limit=2000,
        )
        if creator_ids
        else []
    )
    course_map = {str(row.get("id") or ""): row for row in courses}
    creator_map = {str(row.get("id") or ""): row for row in creators}
    notifications = []
    for row in rows:
        course_id = str(row.get("course_id") or "")
        creator_id = str(row.get("created_by") or "")
        course = course_map.get(course_id, {})
        creator = creator_map.get(creator_id, {})
        notifications.append(
            {
                "id": row.get("id"),
                "title": row.get("title"),
                "body": row.get("body"),
                "type": row.get("type") or "system",
                "course_id": row.get("course_id"),
                "course_title": course.get("title"),
                "created_by": creator.get("full_name") or creator.get("email"),
                "created_at": row.get("created_at"),
                "read_at": row.get("read_at") if row.get("is_read") else None,
            }
        )
    return {"notifications": notifications}


@APP.post("/api/lms/notifications/{note_id}/read")
def lms_mark_notification_read(note_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rest.patch_where(
        "EFAIX_lms_notifications",
        {"id": f"eq.{note_id}", "user_id": f"eq.{user.get('id')}"},
        {"is_read": True, "read_at": iso_utc_now()},
    )
    return {"ok": True}


@APP.post("/api/lms/notifications/announcement")
def lms_announce_via_notifications(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Instructor only")
    rest = _lms_rest()
    course_id = str(body.get("course_id") or "").strip()
    title = str(body.get("title") or "").strip()
    message = str(body.get("body") or "").strip()
    if not course_id or not title:
        raise HTTPException(status_code=400, detail="course_id and title are required")
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": f"eq.{course_id}"},
        columns="user_id",
        limit=5000,
    )
    user_ids = {str(row.get("user_id") or "") for row in enrollments if row.get("user_id")}
    creator_id = str(user.get("id") or "")
    if creator_id:
        user_ids.add(creator_id)
    if not user_ids:
        return {"ok": True, "count": 0}
    created_at = iso_utc_now()
    rows = [
        {
            "user_id": uid,
            "title": title,
            "body": message or None,
            "type": "announcement",
            "course_id": course_id,
            "created_by": creator_id or None,
            "created_at": created_at,
        }
        for uid in sorted(user_ids)
    ]
    rest.insert("EFAIX_lms_notifications", rows)
    return {"ok": True, "count": len(rows)}


@APP.get("/api/lms/admin/overview")
def lms_admin_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    if not _is_superadmin(user):
        school_id = _user_school_id(user)
        users = rest.select_where(
            "EFAIX_users",
            filters={"school_id": f"eq.{school_id}"},
            columns="id",
            limit=2000,
        )
    else:
        users = rest.select_where("EFAIX_users", columns="id", limit=2000)
    assignments = (
        rest.select_where(
            "EFAIX_lms_assignments",
            filters={"course_id": _lms_filter_in(course_ids)},
            columns="id",
            limit=2000,
        )
        if course_ids
        else []
    )
    return {
        "course_count": len(course_ids),
        "user_count": len(users),
        "assignment_count": len(assignments),
    }


@APP.get("/api/lms/teacher/overview")
def lms_teacher_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Teacher only")
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    assignments = (
        rest.select_where(
            "EFAIX_lms_assignments",
            filters={"course_id": _lms_filter_in(course_ids)},
            columns="id",
            limit=2000,
        )
        if course_ids
        else []
    )
    assignment_ids = [str(a.get("id") or "") for a in assignments if a.get("id")]
    submissions = (
        rest.select_where(
            "EFAIX_lms_submissions",
            filters={"assignment_id": _lms_filter_in(assignment_ids)},
            columns="id",
            limit=5000,
        )
        if assignment_ids
        else []
    )
    return {
        "course_count": len(course_ids),
        "assignment_count": len(assignment_ids),
        "submission_count": len(submissions),
    }


@APP.get("/api/lms/student/overview")
def lms_student_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() != "student":
        raise HTTPException(status_code=403, detail="Student only")
    rest = _lms_rest()
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"user_id": f"eq.{user.get('id')}"},
        columns="course_id",
        limit=500,
    )
    course_ids = [str(row.get("course_id") or "") for row in enrollments if row.get("course_id")]
    assignments = (
        rest.select_where(
            "EFAIX_lms_assignments",
            filters={"course_id": _lms_filter_in(course_ids)},
            columns="id,due_at",
            limit=2000,
        )
        if course_ids
        else []
    )
    announcements = rest.select_where(
        "EFAIX_lms_notifications",
        filters={"user_id": f"eq.{user.get('id')}", "type": "eq.announcement"},
        columns="id",
        limit=2000,
    )
    return {
        "course_count": len(course_ids),
        "assignment_count": len(assignments),
        "announcement_count": len(announcements),
    }


@APP.get("/api/lms/teacher/analytics")
def lms_teacher_analytics(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if str(user.get("role") or "").lower() not in {"teacher", "admin", "superadmin"}:
        raise HTTPException(status_code=403, detail="Teacher only")
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    if not course_ids:
        return {"engagement": 0, "completion": 0, "alerts": 0, "courses": []}
    enrollments = rest.select_where(
        "EFAIX_lms_enrollments",
        filters={"course_id": _lms_filter_in(course_ids), "role": "eq.student"},
        columns="course_id,user_id",
        limit=5000,
    )
    student_ids = {str(row.get("user_id") or "") for row in enrollments if row.get("user_id")}
    assignments = rest.select_where(
        "EFAIX_lms_assignments",
        filters={"course_id": _lms_filter_in(course_ids)},
        columns="id,course_id,due_at",
        limit=2000,
    )
    assignment_ids = [str(a.get("id") or "") for a in assignments if a.get("id")]
    submissions = (
        rest.select_where(
            "EFAIX_lms_submissions",
            filters={"assignment_id": _lms_filter_in(assignment_ids)},
            columns="student_id,submitted_at,assignment_id",
            limit=5000,
        )
        if assignment_ids
        else []
    )
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    active_students = set()
    course_stats: Dict[str, Dict[str, Any]] = {
        str(course.get("id") or ""): {
            "course_title": course.get("title"),
            "student_ids": set(),
            "active_students": set(),
            "on_time": 0,
            "total": 0,
        }
        for course in courses
        if course.get("id")
    }
    for row in enrollments:
        course_id = str(row.get("course_id") or "")
        student_id = str(row.get("user_id") or "")
        if not course_id or not student_id:
            continue
        if course_id in course_stats:
            course_stats[course_id]["student_ids"].add(student_id)
    due_by_assignment = {str(a.get("id") or ""): a.get("due_at") for a in assignments}
    course_by_assignment = {str(a.get("id") or ""): str(a.get("course_id") or "") for a in assignments}
    on_time = 0
    total = 0
    for row in submissions:
        assignment_id = str(row.get("assignment_id") or "")
        due_at = due_by_assignment.get(assignment_id)
        submitted_at = row.get("submitted_at")
        course_id = course_by_assignment.get(assignment_id)
        student_id = str(row.get("student_id") or "")
        if student_id and submitted_at:
            sub_dt = datetime.fromisoformat(str(submitted_at).replace("Z", "+00:00"))
            if sub_dt >= week_ago:
                active_students.add(student_id)
                if course_id in course_stats:
                    course_stats[course_id]["active_students"].add(student_id)
        if not due_at or not submitted_at:
            continue
        total += 1
        due_dt = datetime.fromisoformat(str(due_at).replace("Z", "+00:00"))
        sub_dt = datetime.fromisoformat(str(submitted_at).replace("Z", "+00:00"))
        if sub_dt <= due_dt:
            on_time += 1
            if course_id in course_stats:
                course_stats[course_id]["on_time"] += 1
        if course_id in course_stats:
            course_stats[course_id]["total"] += 1
    engagement = (len(active_students) / max(1, len(student_ids))) if student_ids else 0
    completion = (on_time / max(1, total)) if total else 0
    alerts = max(0, len(student_ids) - len(active_students))
    per_course = []
    for course_id, stats in course_stats.items():
        student_count = len(stats["student_ids"])
        active_count = len(stats["active_students"])
        per_course.append(
            {
                "course_id": course_id,
                "course_title": stats.get("course_title"),
                "student_count": student_count,
                "engagement_rate": (active_count / max(1, student_count)) if student_count else 0,
                "on_time_rate": (stats["on_time"] / max(1, stats["total"])) if stats["total"] else 0,
                "alerts": max(0, student_count - active_count),
            }
        )
    return {"engagement": engagement, "completion": completion, "alerts": alerts, "courses": per_course}


@APP.get("/api/lms/courses/{course_id}/sections")
def lms_course_sections(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    sections = rest.select_where(
        "EFAIX_lms_course_sections",
        filters={"course_id": f"eq.{course_id}"},
        order="position.asc",
        limit=1000,
    )
    return {"sections": sections}


@APP.post("/api/lms/courses/{course_id}/sections")
def lms_create_course_section(course_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    title = str(body.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Section title required")
    payload = {
        "course_id": course_id,
        "title": title,
        "description": str(body.get("description") or "").strip() or None,
        "position": int(body.get("position") or 0),
    }
    created = rest.insert("EFAIX_lms_course_sections", [payload])
    return {"section": created[0] if created else payload}


@APP.put("/api/lms/sections/{section_id}")
def lms_update_course_section(section_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_course_sections", filters={"id": f"eq.{section_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Section not found")
    course = _lms_course_row(rest, str(rows[0].get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    patch: Dict[str, Any] = {}
    if "title" in body:
        patch["title"] = str(body.get("title") or "").strip()
    if "description" in body:
        patch["description"] = str(body.get("description") or "").strip() or None
    if "position" in body:
        patch["position"] = int(body.get("position") or 0)
    if patch:
        rest.patch_where("EFAIX_lms_course_sections", {"id": f"eq.{section_id}"}, patch)
    return {"ok": True}


@APP.delete("/api/lms/sections/{section_id}")
def lms_delete_course_section(section_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_course_sections", filters={"id": f"eq.{section_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Section not found")
    course = _lms_course_row(rest, str(rows[0].get("course_id") or ""))
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rest.delete_where("EFAIX_lms_course_sections", {"id": f"eq.{section_id}"})
    return {"ok": True}


@APP.get("/api/lms/courses/{course_id}/modules")
def lms_course_modules(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    modules = rest.select_where(
        "EFAIX_lms_course_modules",
        filters={"course_id": f"eq.{course_id}"},
        order="position.asc",
        limit=1000,
    )
    return {"modules": modules}


@APP.post("/api/lms/courses/{course_id}/modules")
def lms_create_module(course_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    title = str(body.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Module title required")
    payload = {
        "course_id": course_id,
        "section_id": body.get("section_id"),
        "title": title,
        "description": str(body.get("description") or "").strip() or None,
        "position": int(body.get("position") or 0),
        "release_at": body.get("release_at"),
        "drip_offset_days": body.get("drip_offset_days"),
    }
    created = rest.insert("EFAIX_lms_course_modules", [payload])
    return {"module": created[0] if created else payload}


@APP.put("/api/lms/modules/{module_id}")
def lms_update_module(module_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    module = _lms_module_row(rest, module_id)
    course = _lms_course_for_module(rest, module)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    patch: Dict[str, Any] = {}
    for key in ("section_id", "title", "description", "position", "release_at", "drip_offset_days"):
        if key in body:
            patch[key] = body.get(key)
    if patch:
        rest.patch_where("EFAIX_lms_course_modules", {"id": f"eq.{module_id}"}, patch)
    return {"ok": True}


@APP.delete("/api/lms/modules/{module_id}")
def lms_delete_module(module_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    module = _lms_module_row(rest, module_id)
    course = _lms_course_for_module(rest, module)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rest.delete_where("EFAIX_lms_course_modules", {"id": f"eq.{module_id}"})
    return {"ok": True}


@APP.get("/api/lms/modules/{module_id}/lessons")
def lms_module_lessons(module_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    module = _lms_module_row(rest, module_id)
    course = _lms_course_for_module(rest, module)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    lessons = rest.select_where(
        "EFAIX_lms_lessons",
        filters={"module_id": f"eq.{module_id}"},
        order="position.asc",
        limit=2000,
    )
    return {"lessons": lessons}


@APP.post("/api/lms/modules/{module_id}/lessons")
def lms_create_lesson(module_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    module = _lms_module_row(rest, module_id)
    course = _lms_course_for_module(rest, module)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    title = str(body.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Lesson title required")
    payload = {
        "module_id": module_id,
        "section_id": body.get("section_id"),
        "title": title,
        "content": body.get("content"),
        "content_type": str(body.get("content_type") or "text"),
        "content_url": body.get("content_url"),
        "content_html": body.get("content_html"),
        "duration_minutes": body.get("duration_minutes"),
        "position": int(body.get("position") or 0),
        "release_at": body.get("release_at"),
        "drip_offset_days": body.get("drip_offset_days"),
        "requires_completion": bool(body.get("requires_completion", True)),
        "version": 1,
        "updated_at": iso_utc_now(),
    }
    created = rest.insert("EFAIX_lms_lessons", [payload])
    lesson = created[0] if created else payload
    rest.insert(
        "EFAIX_lms_lesson_versions",
        [
            {
                "lesson_id": lesson.get("id"),
                "version": 1,
                "title": title,
                "content": body.get("content"),
                "content_type": str(body.get("content_type") or "text"),
                "content_url": body.get("content_url"),
                "content_html": body.get("content_html"),
            }
        ],
    )
    return {"lesson": lesson}


@APP.put("/api/lms/lessons/{lesson_id}")
def lms_update_lesson(lesson_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    patch: Dict[str, Any] = {}
    for key in (
        "title",
        "content",
        "content_type",
        "content_url",
        "content_html",
        "duration_minutes",
        "position",
        "release_at",
        "drip_offset_days",
        "requires_completion",
        "section_id",
    ):
        if key in body:
            patch[key] = body.get(key)
    if patch:
        new_version = int(lesson.get("version") or 1) + 1
        patch["version"] = new_version
        patch["updated_at"] = iso_utc_now()
        rest.patch_where("EFAIX_lms_lessons", {"id": f"eq.{lesson_id}"}, patch)
        rest.insert(
            "EFAIX_lms_lesson_versions",
            [
                {
                    "lesson_id": lesson_id,
                    "version": new_version,
                    "title": patch.get("title") or lesson.get("title"),
                    "content": patch.get("content"),
                    "content_type": patch.get("content_type") or lesson.get("content_type") or "text",
                    "content_url": patch.get("content_url"),
                    "content_html": patch.get("content_html"),
                }
            ],
        )
    return {"ok": True}


@APP.delete("/api/lms/lessons/{lesson_id}")
def lms_delete_lesson(lesson_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rest.delete_where("EFAIX_lms_lessons", {"id": f"eq.{lesson_id}"})
    return {"ok": True}


@APP.get("/api/lms/lessons/{lesson_id}/versions")
def lms_lesson_versions(lesson_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_can_manage_course(rest, user, course):
        raise HTTPException(status_code=403, detail="Course manager only")
    rows = rest.select_where(
        "EFAIX_lms_lesson_versions",
        filters={"lesson_id": f"eq.{lesson_id}"},
        order="created_at.desc",
        limit=2000,
    )
    return {"versions": rows}


@APP.post("/api/lms/lessons/{lesson_id}/progress")
def lms_update_lesson_progress(lesson_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    status = str(body.get("status") or "in_progress")
    if status not in {"in_progress", "completed"}:
        status = "in_progress"
    time_spent = int(body.get("time_spent_seconds") or body.get("seconds_spent") or 0)
    payload = {
        "lesson_id": lesson_id,
        "user_id": user.get("id"),
        "status": status,
        "time_spent_seconds": max(0, time_spent),
        "last_accessed_at": iso_utc_now(),
        "completed_at": iso_utc_now() if status == "completed" else None,
    }
    rest.upsert("EFAIX_lms_lesson_progress", [payload], conflict="lesson_id,user_id")
    if status == "completed":
        _lms_award_points(rest, str(user.get("id") or ""), 10, "lesson_completed", lesson_id)
        _lms_update_streak(rest, str(user.get("id") or ""))
    progress = _lms_update_course_progress(rest, user_id=str(user.get("id") or ""), course_id=str(course.get("id") or ""))
    return {"progress": progress}


@APP.get("/api/lms/courses/{course_id}/progress")
def lms_course_progress(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    rows = rest.select_where(
        "EFAIX_lms_course_progress",
        filters={"course_id": f"eq.{course_id}", "user_id": f"eq.{user.get('id')}"},
        limit=1,
    )
    if rows:
        return {"progress": rows[0]}
    return {"progress": _lms_update_course_progress(rest, user_id=str(user.get("id") or ""), course_id=course_id)}


@APP.get("/api/lms/courses/{course_id}/lesson-progress")
def lms_course_lesson_progress(course_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    course = _lms_course_row(rest, course_id)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    module_rows = rest.select_where(
        "EFAIX_lms_course_modules",
        filters={"course_id": f"eq.{course_id}"},
        columns="id",
        limit=2000,
    )
    module_ids = [str(row.get("id") or "") for row in module_rows if row.get("id")]
    if not module_ids:
        return {"progress": []}
    lesson_rows = rest.select_where(
        "EFAIX_lms_lessons",
        filters={"module_id": _lms_filter_in(module_ids)},
        columns="id",
        limit=5000,
    )
    lesson_ids = [str(row.get("id") or "") for row in lesson_rows if row.get("id")]
    if not lesson_ids:
        return {"progress": []}
    progress_rows = rest.select_where(
        "EFAIX_lms_lesson_progress",
        filters={
            "lesson_id": _lms_filter_in(lesson_ids),
            "user_id": f"eq.{user.get('id')}",
        },
        limit=5000,
    )
    return {"progress": progress_rows}


@APP.get("/api/lms/lessons/{lesson_id}/comments")
def lms_lesson_comments(lesson_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    comments = rest.select_where(
        "EFAIX_lms_lesson_comments",
        filters={"lesson_id": f"eq.{lesson_id}"},
        order="created_at.desc",
        limit=500,
    )
    return {"comments": comments}


@APP.post("/api/lms/lessons/{lesson_id}/comments")
def lms_add_lesson_comment(lesson_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    lesson = _lms_lesson_row(rest, lesson_id)
    course = _lms_course_for_lesson(rest, lesson)
    if not _lms_is_course_member(rest, user, course):
        raise HTTPException(status_code=403, detail="Course access required")
    text = str(body.get("body") or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Comment required")
    created = rest.insert(
        "EFAIX_lms_lesson_comments",
        [{"lesson_id": lesson_id, "author_id": user.get("id"), "body": text}],
    )
    return {"comment": created[0] if created else None}


@APP.delete("/api/lms/lessons/{lesson_id}/comments/{comment_id}")
def lms_delete_lesson_comment(lesson_id: str, comment_id: str, session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where(
        "EFAIX_lms_lesson_comments",
        filters={"id": f"eq.{comment_id}"},
        columns="author_id,lesson_id",
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Comment not found")
    row = rows[0]
    if str(row.get("lesson_id") or "") != lesson_id:
        raise HTTPException(status_code=404, detail="Comment not found")
    if not _is_admin_or_superadmin(user) and str(row.get("author_id") or "") != str(user.get("id") or ""):
        raise HTTPException(status_code=403, detail="Not allowed")
    rest.delete_where("EFAIX_lms_lesson_comments", {"id": f"eq.{comment_id}"})
    return {"ok": True}


@APP.get("/api/lms/gamification/summary")
def lms_gamification_summary(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    points = rest.select_where(
        "EFAIX_lms_points_ledger",
        filters={"user_id": f"eq.{user.get('id')}"},
        columns="points",
        limit=5000,
    )
    total_points = sum(int(p.get("points") or 0) for p in points)
    badge_rows = rest.select_where(
        "EFAIX_lms_user_badges",
        filters={"user_id": f"eq.{user.get('id')}"},
        columns="badge_id,awarded_at",
        limit=2000,
    )
    badge_ids = [str(row.get("badge_id") or "") for row in badge_rows if row.get("badge_id")]
    badges = (
        rest.select_where(
            "EFAIX_lms_badges",
            filters={"id": _lms_filter_in(badge_ids)},
            columns="id,name,description,icon_url,points",
            limit=2000,
        )
        if badge_ids
        else []
    )
    badge_map = {str(row.get("id") or ""): row for row in badges}
    streak_rows = rest.select_where("EFAIX_lms_streaks", filters={"user_id": f"eq.{user.get('id')}"}, limit=1)
    streak = streak_rows[0] if streak_rows else {"current_streak": 0, "longest_streak": 0}
    return {
        "points": total_points,
        "level": max(1, int(total_points / 100) + 1),
        "badges": [
            {**row, "badge": badge_map.get(str(row.get("badge_id") or ""))}
            for row in badge_rows
        ],
        "streak": streak,
    }


@APP.get("/api/lms/gamification/leaderboard")
def lms_leaderboard(course_id: Optional[str] = Query(default=None), session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    if course_id:
        course = _lms_course_row(rest, course_id)
        if not _lms_is_course_member(rest, user, course):
            raise HTTPException(status_code=403, detail="Course access required")
    elif not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    user_points = rest.select_where("EFAIX_lms_points_ledger", filters={}, columns="user_id,points", limit=10000)
    totals: Dict[str, int] = {}
    for row in user_points:
        uid = str(row.get("user_id") or "")
        totals[uid] = totals.get(uid, 0) + int(row.get("points") or 0)
    if course_id:
        enrollments = rest.select_where(
            "EFAIX_lms_enrollments",
            filters={"course_id": f"eq.{course_id}"},
            columns="user_id",
            limit=5000,
        )
        allowed = {str(r.get("user_id") or "") for r in enrollments if r.get("user_id")}
    else:
        allowed = set(totals.keys())
    leaderboard = [
        {"user_id": uid, "points": pts}
        for uid, pts in sorted(totals.items(), key=lambda item: item[1], reverse=True)
        if uid in allowed
    ][:100]
    user_ids = [row.get("user_id") for row in leaderboard if row.get("user_id")]
    users = (
        rest.select_where(
            "EFAIX_users",
            filters={"id": _lms_filter_in(user_ids)},
            columns="id,full_name,email",
            limit=2000,
        )
        if user_ids
        else []
    )
    user_map = {str(u.get("id") or ""): u for u in users}
    return {"leaderboard": [{**row, "user": user_map.get(str(row.get("user_id") or ""))} for row in leaderboard]}


@APP.get("/api/lms/goals")
def lms_goals(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_goals", filters={"user_id": f"eq.{user.get('id')}"}, limit=1)
    if rows:
        return {"goals": rows[0]}
    return {"goals": {"weekly_minutes": 0, "target_lessons": 0}}


@APP.post("/api/lms/goals")
def lms_update_goals(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    rest = _lms_rest()
    payload = {
        "user_id": user.get("id"),
        "weekly_minutes": int(body.get("weekly_minutes") or 0),
        "target_lessons": int(body.get("target_lessons") or 0),
        "updated_at": iso_utc_now(),
    }
    rest.upsert("EFAIX_lms_goals", [payload], conflict="user_id")
    return {"goals": payload}


@APP.get("/api/lms/badges")
def lms_badges(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    _require_lms_user(store, session)
    rest = _lms_rest()
    rows = rest.select_where("EFAIX_lms_badges", filters={}, order="points.desc", limit=2000)
    return {"badges": rows}


@APP.post("/api/lms/badges")
def lms_create_badge(body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    payload = {
        "name": name,
        "description": str(body.get("description") or "").strip() or None,
        "icon_url": str(body.get("icon_url") or "").strip() or None,
        "points": int(body.get("points") or 0),
    }
    created = rest.insert("EFAIX_lms_badges", [payload])
    return {"badge": created[0] if created else payload}


@APP.put("/api/lms/badges/{badge_id}")
def lms_update_badge(badge_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    patch: Dict[str, Any] = {}
    for key in ["name", "description", "icon_url", "points"]:
        if key in body:
            patch[key] = body.get(key)
    if patch:
        rest.patch_where("EFAIX_lms_badges", {"id": f"eq.{badge_id}"}, patch)
    return {"ok": True}


@APP.post("/api/lms/badges/{badge_id}/award")
def lms_award_badge(badge_id: str, body: Dict[str, Any], session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    user_id = str(body.get("user_id") or "").strip()
    if not user_id:
        email = str(body.get("email") or "").strip().lower()
        target = _lms_user_by_email(rest, email)
        if not target:
            raise HTTPException(status_code=404, detail="User not found")
        user_id = str(target.get("id") or "")
    rest.upsert("EFAIX_lms_user_badges", [{"user_id": user_id, "badge_id": badge_id}], conflict="user_id,badge_id")
    return {"ok": True}


@APP.get("/api/lms/analytics/overview")
def lms_analytics_overview(session: Optional[str] = Depends(_session_token)):
    store = STORE.load()
    user = _require_lms_user(store, session)
    if not _is_admin_or_superadmin(user):
        raise HTTPException(status_code=403, detail="Admin only")
    rest = _lms_rest()
    courses = _lms_courses_for_user(rest, user)
    course_ids = [str(c.get("id") or "") for c in courses if c.get("id")]
    if not course_ids:
        return {"course_count": 0, "active_learners": 0, "completion_avg": 0}
    progress = rest.select_where(
        "EFAIX_lms_course_progress",
        filters={"course_id": _lms_filter_in(course_ids)},
        columns="completion_percent,user_id",
        limit=10000,
    )
    completion_avg = (
        sum(float(p.get("completion_percent") or 0) for p in progress) / max(1, len(progress))
        if progress
        else 0
    )
    active = {str(p.get("user_id") or "") for p in progress if p.get("user_id")}
    return {"course_count": len(course_ids), "active_learners": len(active), "completion_avg": completion_avg}
