from __future__ import annotations

import copy
import json
import logging
import os
import re
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import requests
from urllib.parse import urlparse

from server.storage import RuntimePaths, iso_utc_now, new_id
from server.supabase_storage import SupabaseStorageClient, SupabaseStorageError, parse_sb_uri


def _as_ts(value: Any) -> str:
    if not value:
        return iso_utc_now()
    return str(value)


def _now_ts() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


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


def _compute_expires_at(started_at: Any, time_limit_seconds: int) -> Optional[str]:
    raw = str(started_at or "").strip()
    if not raw:
        return None
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    dt = dt.astimezone(timezone.utc)
    return (dt + timedelta(seconds=time_limit_seconds)).isoformat().replace("+00:00", "Z")


@dataclass(frozen=True)
class SupabaseConfig:
    url: str
    service_role_key: str


class SupabaseRestError(RuntimeError):
    pass


_EFAIX_IDENTIFIER_RE = re.compile(r"\bEFAIX_[A-Za-z0-9_]+\b")


def _normalize_efaix_identifiers(text: str) -> str:
    if not text:
        return text
    return _EFAIX_IDENTIFIER_RE.sub(lambda m: m.group(0).lower(), text)


class SupabaseRest:
    def __init__(self, cfg: SupabaseConfig):
        self._cfg = cfg
        self._base = cfg.url.rstrip("/") + "/rest/v1"

    def _headers(self) -> Dict[str, str]:
        return {
            "apikey": self._cfg.service_role_key,
            "authorization": f"Bearer {self._cfg.service_role_key}",
            "content-type": "application/json",
            "accept": "application/json",
        }

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, str]] = None,
        json_body: Any = None,
        prefer: Optional[str] = None,
        head: bool = False,
    ) -> requests.Response:
        normalized_path = _normalize_efaix_identifiers(path.lstrip("/"))
        normalized_params: Optional[Dict[str, str]] = None
        if params:
            normalized_params = {}
            for key, value in params.items():
                normalized_key = _normalize_efaix_identifiers(str(key))
                normalized_value = _normalize_efaix_identifiers(str(value))
                normalized_params[normalized_key] = normalized_value

        url = f"{self._base}/{normalized_path}"
        headers = self._headers()
        if prefer:
            headers["prefer"] = prefer

        method_upper = str(method or "").upper()
        prefer_value = str(prefer or "")
        retry_safe_post = method_upper == "POST" and "resolution=merge-duplicates" in prefer_value
        retryable = method_upper in {"GET", "HEAD", "PUT", "PATCH", "DELETE"} or retry_safe_post

        max_attempts = 3 if retryable else 1
        base_backoff = 0.35
        last_exc: Optional[BaseException] = None
        for attempt in range(max_attempts):
            try:
                resp = requests.request(method_upper, url, headers=headers, params=normalized_params, json=json_body, timeout=30)
            except requests.RequestException as exc:
                last_exc = exc
                if attempt >= max_attempts - 1:
                    raise
                time.sleep(base_backoff * (2**attempt))
                continue

            if retryable and resp.status_code in {429, 502, 503, 504} and attempt < max_attempts - 1:
                retry_after = 0.0
                raw_retry_after = str(resp.headers.get("retry-after") or "").strip()
                if raw_retry_after:
                    try:
                        retry_after = max(0.0, float(raw_retry_after))
                    except ValueError:
                        retry_after = 0.0
                time.sleep(max(base_backoff * (2**attempt), retry_after))
                continue

            return resp

        if last_exc is not None:
            raise last_exc
        raise RuntimeError("Supabase request failed")

    def select_all(self, table: str, *, columns: str = "*", page_size: int = 1000) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        offset = 0
        while True:
            params = {"select": columns, "limit": str(page_size), "offset": str(offset)}
            resp = self._request("GET", table, params=params)
            if resp.status_code == 404:
                raise SupabaseRestError(
                    f"Supabase table '{table}' not found. Apply backend/supabase/schema.sql in Supabase SQL editor."
                )
            if resp.status_code >= 300:
                raise SupabaseRestError(f"Supabase select failed ({table}): {resp.status_code} {resp.text[:400]}")
            rows = resp.json() if resp.text.strip() else []
            if not rows:
                break
            out.extend(rows)
            if len(rows) < page_size:
                break
            offset += page_size
        return out

    def select_where(
        self,
        table: str,
        *,
        filters: Optional[Dict[str, str]] = None,
        columns: str = "*",
        limit: int = 100,
        offset: int = 0,
        order: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        params: Dict[str, str] = {"select": columns, "limit": str(limit), "offset": str(offset)}
        if filters:
            params.update(filters)
        if order:
            params["order"] = order
        resp = self._request("GET", table, params=params)
        if resp.status_code == 404:
            raise SupabaseRestError(
                f"Supabase table '{table}' not found. Apply backend/supabase/schema.sql in Supabase SQL editor."
            )
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase select failed ({table}): {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else []

    def rpc(self, fn: str, *, json_body: Any = None) -> Any:
        resp = self._request("POST", f"rpc/{fn}", json_body=json_body, prefer="return=representation")
        if resp.status_code == 404:
            raise SupabaseRestError(f"Supabase RPC '{fn}' not found. Apply backend/supabase/schema.sql in Supabase SQL editor.")
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase rpc failed ({fn}): {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else None

    def insert(self, table: str, rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Insert new rows and return the inserted data."""
        if not rows:
            return []
        # PostgREST requires that every object in an array has exactly the same keys.
        # Normalize by filling missing keys with null so mixed rows can be inserted.
        all_keys: set[str] = set()
        for row in rows:
            all_keys.update([str(k) for k in row.keys()])
        normalized: List[Dict[str, Any]] = []
        for row in rows:
            out = {k: row.get(k) for k in all_keys}
            normalized.append(out)
        resp = self._request(
            "POST",
            table,
            json_body=normalized,
            prefer="return=representation",
        )
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase insert failed ({table}): {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else []

    def upsert(self, table: str, rows: List[Dict[str, Any]], *, conflict: str = "id") -> None:
        if not rows:
            return
        # PostgREST requires that every object in an array has exactly the same keys.
        # Normalize by filling missing keys with null so mixed rows can be upserted.
        all_keys: set[str] = set()
        for row in rows:
            all_keys.update([str(k) for k in row.keys()])
        normalized: List[Dict[str, Any]] = []
        for row in rows:
            out = {k: row.get(k) for k in all_keys}
            normalized.append(out)
        resp = self._request(
            "POST",
            table,
            params={"on_conflict": conflict},
            json_body=normalized,
            prefer="resolution=merge-duplicates,return=minimal",
        )
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase upsert failed ({table}): {resp.status_code} {resp.text[:400]}")

    def delete_where(self, table: str, filters: Dict[str, str]) -> None:
        if not filters:
            raise ValueError("delete_where requires at least one filter")
        resp = self._request("DELETE", table, params=filters, prefer="return=minimal")
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase delete failed ({table}): {resp.status_code} {resp.text[:400]}")

    def delete_all(self, table: str) -> None:
        # PostgREST requires a filter; id is always not null for our tables.
        self.delete_where(table, {"id": "not.is.null"})

    def patch_where(self, table: str, filters: Dict[str, str], patch: Dict[str, Any]) -> None:
        if not filters:
            raise ValueError("patch_where requires at least one filter")
        if not patch:
            return
        resp = self._request("PATCH", table, params=filters, json_body=patch, prefer="return=minimal")
        if resp.status_code >= 300:
            raise SupabaseRestError(f"Supabase patch failed ({table}): {resp.status_code} {resp.text[:400]}")


class SupabaseStore:
    """
    A drop-in replacement for JsonStore that persists the same logical "store"
    structure into normalized Supabase tables.

    Notes:
    - This implements the legacy load()/update(fn)/audit() API so the rest of the
      backend can remain unchanged.
    - update(fn) is implemented as: load -> apply -> write, which is not
      transactional over HTTP; this is acceptable for single-user/local dev.
    """

    def __init__(self, paths: RuntimePaths, cfg: SupabaseConfig):
        self._paths = paths
        self._rest = SupabaseRest(cfg)
        self._lock = threading.RLock()
        self._cache: Optional[Dict[str, Any]] = None
        self._student_dash_cache: Dict[tuple, tuple[float, Dict[str, Any]]] = {}
        self._student_dash_inflight: Dict[tuple, threading.Event] = {}
        self._student_dash_cache_ttl_sec: float = 15.0

        self._paths.runtime_dir.mkdir(parents=True, exist_ok=True)
        self._paths.jobs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def jobs_dir(self) -> Path:
        return self._paths.jobs_dir

    def _seed_if_empty(self) -> None:
        if str(os.environ.get("EFAIX_SEED_DATA") or "").strip().lower() not in {"1", "true", "yes"}:
            return
        users = self._rest.select_all("EFAIX_users", columns="id")
        if users:
            return

        admin_id = new_id("usr")
        teacher_id = new_id("usr")
        student_id = new_id("usr")
        class_id = new_id("cls")
        school_id = new_id("sch")
        now = iso_utc_now()

        self._rest.upsert(
            "EFAIX_schools",
            [
                {
                    "id": school_id,
                    "name": "Default School",
                    "status": "active",
                    "plan_level": "school",
                    "created_at": now,
                    "updated_at": now,
                }
            ],
            conflict="id",
        )
        self._rest.upsert(
            "EFAIX_users",
            [
                {
                    "id": admin_id,
                    "full_name": "Admin User",
                    "email": "admin@EFAIX.local",
                    "password_hash": "",
                    "role": "admin",
                    "plan_level": "school",
                    "school": "",
                    "school_id": school_id,
                    "country": "",
                    "created_at": now,
                },
                {
                    "id": teacher_id,
                    "full_name": "Teacher User",
                    "email": "teacher@EFAIX.local",
                    "password_hash": "",
                    "role": "teacher",
                    "plan_level": "school",
                    "school": "",
                    "school_id": school_id,
                    "country": "",
                    "created_at": now,
                },
                {
                    "id": student_id,
                    "full_name": "Student User",
                    "email": "student@EFAIX.local",
                    "password_hash": "",
                    "role": "student",
                    "plan_level": "school",
                    "school": "",
                    "school_id": school_id,
                    "country": "",
                    "created_at": now,
                    "daily_goal_minutes": 15,
                    "preferred_difficulty": "medium",
                },
            ],
            conflict="id",
        )
        self._rest.upsert(
            "EFAIX_user_focus_topics",
            [{"user_id": student_id, "topic": "Algebra"}],
            conflict="user_id,topic",
        )
        self._rest.upsert(
            "EFAIX_classes",
            [{"id": class_id, "name": "Class A", "school_id": school_id, "created_at": now}],
            conflict="id",
        )
        self._rest.upsert(
            "EFAIX_class_teachers",
            [{"class_id": class_id, "user_id": teacher_id, "created_at": now}],
            conflict="class_id,user_id",
        )
        self._rest.upsert(
            "EFAIX_class_students",
            [{"class_id": class_id, "user_id": student_id, "created_at": now}],
            conflict="class_id,user_id",
        )
        # Config singleton should already exist via schema.sql, but ensure it.
        self._rest.upsert("EFAIX_config", [{"id": 1}], conflict="id")
        self._rest.upsert(
            "EFAIX_audit",
            [{"id": new_id("aud"), "ts": now, "actor_id": None, "action": "seed_store", "details_text": ""}],
            conflict="id",
        )

    def load(self) -> Dict[str, Any]:
        with self._lock:
            if self._cache is not None:
                return self._cache

            self._seed_if_empty()

            try:
                cfg_rows = self._rest.select_all("EFAIX_config")
            except SupabaseRestError as exc:
                if "EFAIX_config" not in str(exc):
                    raise
                logging.getLogger("EFAIX").warning(
                    "EFAIX_config table missing; using defaults until schema.sql is applied.",
                    exc_info=exc,
                )
                cfg_rows = []
            cfg = cfg_rows[0] if cfg_rows else {"id": 1}
            users = self._rest.select_all("EFAIX_users")
            schools = self._rest.select_all("EFAIX_schools")
            focus = self._rest.select_all("EFAIX_user_focus_topics")
            sessions = self._rest.select_all("EFAIX_sessions")
            classes = self._rest.select_all("EFAIX_classes")
            class_teachers = self._rest.select_all("EFAIX_class_teachers")
            class_students = self._rest.select_all("EFAIX_class_students")
            tests = self._rest.select_all("EFAIX_tests")
            assignments = self._rest.select_all("EFAIX_assignments")
            quiz_sessions = self._rest.select_all("EFAIX_quiz_sessions")
            quiz_responses = self._rest.select_all("EFAIX_quiz_responses")
            audit = self._rest.select_all("EFAIX_audit")
            test_requests = self._rest.select_all("EFAIX_test_requests")

            topics_by_user: Dict[str, List[str]] = {}
            for row in focus:
                uid = row.get("user_id")
                topic = row.get("topic")
                if uid and topic:
                    topics_by_user.setdefault(str(uid), []).append(str(topic))

            public_users: List[Dict[str, Any]] = []
            for u in users:
                uid = str(u.get("id"))
                public_users.append(
                    {
                        "id": uid,
                        "fullName": u.get("full_name") or "",
                        "email": u.get("email") or "",
                        "password_hash": u.get("password_hash") or "",
                        "role": u.get("role") or "student",
                        "plan_level": u.get("plan_level") or "free",
                        "school": u.get("school") or "",
                        "school_id": u.get("school_id") or None,
                        "country": u.get("country") or "",
                        "createdAt": u.get("created_at") or "",
                        "photo_url": u.get("photo_url") or "",
                        "course_name": u.get("course_name") or "",
                        "practice_daily_count": u.get("practice_daily_count") or 0,
                        "practice_daily_reset": u.get("practice_daily_reset"),
                        "bot_daily_count": u.get("bot_daily_count") or 0,
                        "bot_daily_reset": u.get("bot_daily_reset"),
                        "learning_preferences": {
                            "daily_goal_minutes": u.get("daily_goal_minutes"),
                            "preferred_difficulty": u.get("preferred_difficulty"),
                            "focus_topics": sorted(topics_by_user.get(uid, [])),
                        },
                    }
                )

            user_name_by_id: Dict[str, str] = {}
            for u in users:
                uid = str(u.get("id") or "").strip()
                if not uid:
                    continue
                name = str(u.get("full_name") or "").strip() or str(u.get("email") or "").strip()
                user_name_by_id[uid] = name

            teachers_by_class: Dict[str, List[str]] = {}
            students_by_class: Dict[str, List[str]] = {}
            for row in class_teachers:
                cid = str(row.get("class_id") or "")
                uid = str(row.get("user_id") or "")
                if cid and uid:
                    teachers_by_class.setdefault(cid, []).append(uid)
            for row in class_students:
                cid = str(row.get("class_id") or "")
                uid = str(row.get("user_id") or "")
                if cid and uid:
                    students_by_class.setdefault(cid, []).append(uid)

            public_classes: List[Dict[str, Any]] = []
            for c in classes:
                cid = str(c.get("id"))
                public_classes.append(
                    {
                        "id": cid,
                        "name": c.get("name") or "Class",
                        "teachers": sorted(teachers_by_class.get(cid, [])),
                        "students": sorted(students_by_class.get(cid, [])),
                        "school_id": c.get("school_id") or None,
                        "createdAt": c.get("created_at") or "",
                    }
                )

            class_name_by_id: Dict[str, str] = {}
            for c in classes:
                cid = str(c.get("id") or "").strip()
                if not cid:
                    continue
                class_name_by_id[cid] = str(c.get("name") or "Class")

            public_schools: List[Dict[str, Any]] = []
            for s in schools:
                public_schools.append(
                    {
                        "id": str(s.get("id") or ""),
                        "name": s.get("name") or "School",
                        "status": s.get("status") or "active",
                        "plan_level": s.get("plan_level") or s.get("planLevel") or "school",
                        "admin_id": s.get("admin_id") or None,
                        "adminId": s.get("admin_id") or None,
                        "createdAt": s.get("created_at") or "",
                        "updatedAt": s.get("updated_at") or "",
                    }
                )

            public_tests: List[Dict[str, Any]] = []
            for t in tests:
                public_tests.append(
                    {
                        "id": t.get("id"),
                        "jobId": t.get("job_id"),
                        "title": t.get("title") or "Untitled Test",
                        "kind": t.get("kind") or "practice",
                        "status": t.get("status") or "processing",
                        "questionLimit": t.get("question_limit") or 10,
                        "durationMinutes": t.get("duration_minutes"),
                        "questionType": t.get("question_type") or "mcq",
                        "mcqRatio": t.get("mcq_ratio"),
                        "createdAt": t.get("created_at") or "",
                        "ownerId": t.get("owner_id"),
                        "ownerName": user_name_by_id.get(str(t.get("owner_id") or "").strip(), ""),
                        "courseId": t.get("course_id"),
                        "comment": t.get("comment") or "",
                        "model": t.get("model") or "",
                        "quizLanguage": t.get("quiz_language"),
                        "quality": {"quality_score": t.get("quality_score")} if t.get("quality_score") is not None else None,
                        "error": t.get("error"),
                        "last_log": t.get("last_log"),
                        "paths": (
                            {"quiz_pdf": t.get("quiz_pdf_path"), "quiz_json": t.get("quiz_json_path")}
                            if (t.get("quiz_pdf_path") or t.get("quiz_json_path"))
                            else None
                        ),
                        "quizPdfPath": t.get("quiz_pdf_path"),
                        "quizJsonPath": t.get("quiz_json_path"),
                        "review": (
                            {"notes": t.get("review_notes"), "attempts": t.get("review_attempts")}
                            if (t.get("review_notes") or t.get("review_attempts") is not None)
                            else None
                        ),
                        "pipeline": {"language": t.get("pipeline_language")} if t.get("pipeline_language") else None,
                    }
                )

            public_assignments: List[Dict[str, Any]] = []
            for a in assignments:
                public_assignments.append(
                    {
                        "id": a.get("id"),
                        "test_id": a.get("test_id"),
                        "class_id": a.get("class_id"),
                        "class_name": class_name_by_id.get(str(a.get("class_id") or "").strip(), "Class"),
                        "student_id": a.get("student_id"),
                        "student_name": user_name_by_id.get(str(a.get("student_id") or "").strip(), "Student"),
                        "status": a.get("status"),
                        "dueDate": a.get("due_date"),
                        "createdAt": a.get("created_at"),
                        "progress": a.get("progress") or 0,
                        "finalScore": a.get("final_score"),
                        "course_name": a.get("course_name") or "",
                    }
                )

            responses_by_session: Dict[str, List[Dict[str, Any]]] = {}
            for r in quiz_responses:
                sid = str(r.get("session_id") or "")
                if not sid:
                    continue
                responses_by_session.setdefault(sid, []).append(
                    {
                        "ts": r.get("ts"),
                        "position": r.get("position") or "",
                        "evaluation": {
                            "metrics": {"is_correct": r.get("is_correct")},
                            "text": r.get("evaluation_text") or "",
                        },
                        "mastery": {"mastery_score": float(r.get("mastery")) if r.get("mastery") is not None else None},
                    }
                )

            public_sessions: List[Dict[str, Any]] = []
            for s in quiz_sessions:
                sid = str(s.get("id"))
                state = s.get("state_json")
                if isinstance(state, dict):
                    # Backward compatibility for pre-optimization rows that still store full state_json.
                    sess = dict(state)
                    sess.setdefault("id", sid)
                    sess.setdefault("test_id", s.get("test_id"))
                    sess.setdefault("user_id", s.get("user_id"))
                    sess.setdefault("type", s.get("kind") or "practice")
                    sess.setdefault("assignment_id", s.get("assignment_id"))
                    sess.setdefault("startedAt", s.get("started_at"))
                    sess.setdefault("updatedAt", s.get("completed_at") or s.get("started_at"))
                    sess.setdefault("done", str(s.get("status") or "").lower() == "completed")
                    tls = _parse_optional_positive_int(s.get("time_limit_seconds"), max_value=24 * 60 * 60)
                    if tls is not None:
                        sess.setdefault("timeLimitSeconds", tls)
                    if sess.get("timeLimitSeconds") and not sess.get("expiresAt") and sess.get("startedAt"):
                        expires_at = _compute_expires_at(sess.get("startedAt"), int(sess.get("timeLimitSeconds")))
                        if expires_at:
                            sess["expiresAt"] = expires_at
                    sess.setdefault("responses", responses_by_session.get(sid, []))
                    public_sessions.append(sess)
                    continue

                kind = str(s.get("kind") or "practice")
                status = str(s.get("status") or "in_progress")
                started_at = s.get("started_at") or _now_ts()
                completed_at = s.get("completed_at") or None
                question_limit = int(s.get("question_limit") or 10)
                answered_count = int(s.get("answered_count") or 0)
                tls = _parse_optional_positive_int(s.get("time_limit_seconds"), max_value=24 * 60 * 60)
                expires_at = s.get("expires_at") or (_compute_expires_at(started_at, tls) if tls is not None else None)

                asked = s.get("asked_question_ids")
                asked_list: List[str] = []
                if isinstance(asked, list):
                    asked_list = [str(x) for x in asked if str(x or "").strip()]

                current_question = s.get("current_question") if isinstance(s.get("current_question"), dict) else {}
                current_position = str(s.get("current_question_position") or "")

                done = status.lower() in {"completed", "expired"}
                sess: Dict[str, Any] = {
                    "id": sid,
                    "type": kind,
                    "assignment_id": s.get("assignment_id"),
                    "test_id": s.get("test_id"),
                    "user_id": s.get("user_id"),
                    "limit": question_limit,
                    "answered": answered_count,
                    "score": int(s.get("score") or 0),
                    "asked": asked_list,
                    "responses": responses_by_session.get(sid, []),
                    "current": {"question": current_question, "position": current_position},
                    "startedAt": started_at,
                    "updatedAt": completed_at or started_at,
                    "timeLimitSeconds": tls,
                    "expiresAt": expires_at,
                    "done": done,
                    "expired": status.lower() == "expired",
                }
                public_sessions.append(sess)

            public_audit: List[Dict[str, Any]] = []
            for row in audit:
                public_audit.append(
                    {
                        "id": row.get("id"),
                        "ts": row.get("ts"),
                        "actor_id": row.get("actor_id"),
                        "action": row.get("action"),
                        "details": row.get("details_text") or "",
                    }
                )

            public_requests: List[Dict[str, Any]] = []
            for r in test_requests:
                public_requests.append(
                    {
                        "id": r.get("id"),
                        "student_id": r.get("student_id"),
                        "student_name": user_name_by_id.get(str(r.get("student_id") or "").strip(), "Student"),
                        "message": r.get("message"),
                        "status": r.get("status"),
                        "createdAt": r.get("created_at"),
                    }
                )

            store: Dict[str, Any] = {
                "version": 1,
                "created_at": cfg.get("env_updated_at") or _now_ts(),
                "users": public_users,
                "sessions": [{"token": s.get("token"), "user_id": s.get("user_id"), "created_at": s.get("created_at")} for s in sessions],
                "config": {
                    "teacher_can_assign": bool(cfg.get("teacher_can_assign", True)),
                    "feature_flags": {
                        "gamification": bool(cfg.get("feature_gamification", True)),
                        "reports": bool(cfg.get("feature_reports", True)),
                    },
                    "admin_permissions": {
                        "can_manage_users": bool(cfg.get("admin_can_manage_users", True)),
                        "can_manage_classes": bool(cfg.get("admin_can_manage_classes", True)),
                        "can_manage_tests": bool(cfg.get("admin_can_manage_tests", True)),
                    },
                    "model_meta": {"mode": cfg.get("model_mode") or "pipeline", "updated_at": _as_ts(cfg.get("model_updated_at"))},
                    "environment": {"name": cfg.get("env_name") or "local", "updated_at": _as_ts(cfg.get("env_updated_at"))},
                    "gamification": {
                        "enabled": bool(cfg.get("gamification_enabled", True)),
                        "xp_base": int(cfg.get("xp_base") or 10),
                        "daily_question_cap": int(cfg.get("daily_question_cap") or 60),
                        "improvement_bonus_multiplier": float(cfg.get("improvement_bonus_multiplier") or 2),
                        "difficulty_multipliers": {
                            "easy": float(cfg.get("diff_mult_easy") or 0.8),
                            "medium": float(cfg.get("diff_mult_medium") or 1),
                            "hard": float(cfg.get("diff_mult_hard") or 1.3),
                        },
                    },
                },
                "schools": public_schools,
                "classes": public_classes,
                "tests": public_tests,
                "assignments": public_assignments,
                "quiz_sessions": public_sessions,
                "audit": public_audit,
                "test_requests": public_requests,
            }

            self._cache = store
            return store

    def get_user_profile(self, user_id: str) -> Optional[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return None

        rows = self._rest.select_where("EFAIX_users", filters={"id": f"eq.{uid}"}, limit=1)
        if not rows:
            return None
        row = rows[0] if isinstance(rows[0], dict) else {}

        focus_rows = self._rest.select_where(
            "EFAIX_user_focus_topics",
            filters={"user_id": f"eq.{uid}"},
            columns="topic",
            limit=1000,
        )
        topics: List[str] = []
        for f in focus_rows:
            t = str((f or {}).get("topic") or "").strip()
            if t:
                topics.append(t)
        topics = sorted(set(topics))

        profile: Dict[str, Any] = {
            "id": uid,
            "fullName": row.get("full_name") or "",
            "email": row.get("email") or "",
            "password_hash": row.get("password_hash") or "",
            "role": row.get("role") or "student",
            "plan_level": row.get("plan_level") or "free",
            "school": row.get("school") or "",
            "school_id": row.get("school_id") or None,
            "country": row.get("country") or "",
            "createdAt": row.get("created_at") or "",
            "photo_url": row.get("photo_url") or "",
            "course_name": row.get("course_name") or "",
            "practice_daily_count": row.get("practice_daily_count") or 0,
            "practice_daily_reset": row.get("practice_daily_reset"),
            "bot_daily_count": row.get("bot_daily_count") or 0,
            "bot_daily_reset": row.get("bot_daily_reset"),
            "learning_preferences": {
                "daily_goal_minutes": row.get("daily_goal_minutes"),
                "preferred_difficulty": row.get("preferred_difficulty"),
                "focus_topics": topics,
            },
        }

        with self._lock:
            if self._cache is not None:
                users = self._cache.get("users") or []
                if isinstance(users, list):
                    replaced = False
                    for idx, u in enumerate(users):
                        if str((u or {}).get("id") or "") == uid:
                            users[idx] = profile
                            replaced = True
                            break
                    if not replaced:
                        users.append(profile)
                    self._cache["users"] = users

        return profile

    def get_user_by_session_token(self, session_token: Optional[str]) -> Optional[Dict[str, Any]]:
        token = str(session_token or "").strip()
        if not token:
            return None
        rows = self._rest.select_where(
            "EFAIX_sessions",
            filters={"token": f"eq.{token}"},
            columns="user_id",
            limit=1,
        )
        if not rows:
            return None
        uid = str((rows[0] or {}).get("user_id") or "").strip()
        if not uid:
            return None
        return self.get_user_profile(uid)

    def read_config(self) -> Dict[str, Any]:
        rows = self._rest.select_where("EFAIX_config", filters={"id": "eq.1"}, limit=1)
        cfg = rows[0] if rows and isinstance(rows[0], dict) else {"id": 1}
        return {
            "teacher_can_assign": bool(cfg.get("teacher_can_assign", True)),
            "feature_flags": {
                "gamification": bool(cfg.get("feature_gamification", True)),
                "reports": bool(cfg.get("feature_reports", True)),
            },
            "admin_permissions": {
                "can_manage_users": bool(cfg.get("admin_can_manage_users", True)),
                "can_manage_classes": bool(cfg.get("admin_can_manage_classes", True)),
                "can_manage_tests": bool(cfg.get("admin_can_manage_tests", True)),
            },
            "model_meta": {"mode": cfg.get("model_mode") or "pipeline", "updated_at": _as_ts(cfg.get("model_updated_at"))},
            "environment": {"name": cfg.get("env_name") or "local", "updated_at": _as_ts(cfg.get("env_updated_at"))},
            "gamification": {
                "enabled": bool(cfg.get("gamification_enabled", True)),
                "xp_base": int(cfg.get("xp_base") or 10),
                "daily_question_cap": int(cfg.get("daily_question_cap") or 60),
                "improvement_bonus_multiplier": float(cfg.get("improvement_bonus_multiplier") or 2),
                "difficulty_multipliers": {
                    "easy": float(cfg.get("diff_mult_easy") or 0.8),
                    "medium": float(cfg.get("diff_mult_medium") or 1),
                    "hard": float(cfg.get("diff_mult_hard") or 1.3),
                },
            },
        }

    def student_dashboard_snapshot(self, *, user_id: str, response_limit: int = 2000) -> Dict[str, Any]:
        uid = str(user_id or "").strip()
        if not uid:
            return {"assignments": [], "quiz_sessions": [], "tests": []}

        limit_int = max(1, int(response_limit))
        key = (uid, limit_int)

        while True:
            now = time.monotonic()
            with self._lock:
                hit = self._student_dash_cache.get(key)
                if hit and hit[0] > now:
                    return hit[1]
                inflight = self._student_dash_inflight.get(key)
                if inflight is None:
                    inflight = threading.Event()
                    self._student_dash_inflight[key] = inflight
                    break
            # Another request is already building this snapshot (common when the UI
            # calls /overview and /plan in parallel). Wait briefly, then re-check.
            inflight.wait(timeout=20.0)

        try:
            # Assignments for this student (small, indexed).
            a_rows = self._rest.select_where(
                "EFAIX_assignments",
                filters={"student_id": f"eq.{uid}"},
                columns="id,test_id,student_id,status,created_at,progress,final_score",
                limit=1000,
                order="created_at.desc",
            )
            assignments: List[Dict[str, Any]] = []
            for a in a_rows:
                if not isinstance(a, dict):
                    continue
                assignments.append(
                    {
                        "id": a.get("id"),
                        "test_id": a.get("test_id"),
                        "student_id": a.get("student_id"),
                        "status": a.get("status"),
                        "createdAt": a.get("created_at"),
                        "progress": a.get("progress") or 0,
                        "finalScore": a.get("final_score"),
                    }
                )

            # Sessions for this user (for practice completion counts).
            s_rows = self._rest.select_where(
                "EFAIX_quiz_sessions",
                filters={"user_id": f"eq.{uid}"},
                columns="id,user_id,test_id,kind,status,question_limit,answered_count,score,started_at,completed_at",
                limit=1000,
                order="started_at.desc",
            )
            sessions: List[Dict[str, Any]] = []
            for s in s_rows:
                if not isinstance(s, dict):
                    continue
                status = str(s.get("status") or "in_progress").lower()
                done = status in {"completed", "expired"}
                sessions.append(
                    {
                        "id": s.get("id"),
                        "type": str(s.get("kind") or "practice"),
                        "test_id": s.get("test_id"),
                        "user_id": s.get("user_id"),
                        "limit": int(s.get("question_limit") or 10),
                        "answered": int(s.get("answered_count") or 0),
                        "score": int(s.get("score") or 0),
                        "startedAt": s.get("started_at") or _now_ts(),
                        "updatedAt": s.get("completed_at") or s.get("started_at") or _now_ts(),
                        "done": done,
                        "expired": status == "expired",
                        "responses": [],
                    }
                )

            # Recent response items for mastery/streak/progress. Join to sessions for user scoping.
            r_rows = self._rest.select_where(
                "EFAIX_quiz_responses",
                filters={"EFAIX_quiz_sessions.user_id": f"eq.{uid}"},
                columns="ts,position,is_correct,mastery,evaluation_text,EFAIX_quiz_sessions!inner(user_id)",
                limit=limit_int,
                order="ts.desc",
            )
            responses: List[Dict[str, Any]] = []
            for r in r_rows:
                if not isinstance(r, dict):
                    continue
                mastery_val = r.get("mastery")
                responses.append(
                    {
                        "ts": r.get("ts"),
                        "position": r.get("position") or "",
                        "evaluation": {
                            "metrics": {"is_correct": r.get("is_correct")},
                            "text": r.get("evaluation_text") or "",
                        },
                        "mastery": {"mastery_score": float(mastery_val) if mastery_val is not None else None},
                    }
                )

            # Tests needed for base_test_id selection: practice tests owned by user + assigned tests.
            test_ids: List[str] = []
            for a in assignments:
                tid = str(a.get("test_id") or "").strip()
                if tid:
                    test_ids.append(tid)
            test_ids = sorted(set(test_ids))[:200]

            tests: List[Dict[str, Any]] = []
            practice_rows = self._rest.select_where(
                "EFAIX_tests",
                filters={"owner_id": f"eq.{uid}", "kind": "eq.practice", "quiz_json_path": "not.is.null"},
                columns="id,kind,created_at,owner_id,quiz_json_path,quiz_pdf_path",
                limit=25,
                order="created_at.desc",
            )
            test_rows: List[Dict[str, Any]] = [r for r in practice_rows if isinstance(r, dict)]
            if test_ids:
                # PostgREST in() syntax: in.(a,b,c)
                in_list = ",".join(test_ids)
                assigned_rows = self._rest.select_where(
                    "EFAIX_tests",
                    filters={"id": f"in.({in_list})", "quiz_json_path": "not.is.null"},
                    columns="id,kind,created_at,owner_id,quiz_json_path,quiz_pdf_path",
                    limit=min(200, len(test_ids)),
                    order="created_at.desc",
                )
                test_rows.extend([r for r in assigned_rows if isinstance(r, dict)])

            seen: set[str] = set()
            for t in test_rows:
                tid = str(t.get("id") or "").strip()
                if not tid or tid in seen:
                    continue
                seen.add(tid)
                tests.append(
                    {
                        "id": t.get("id"),
                        "kind": t.get("kind") or "practice",
                        "createdAt": t.get("created_at") or "",
                        "ownerId": t.get("owner_id"),
                        "paths": {"quiz_pdf": t.get("quiz_pdf_path"), "quiz_json": t.get("quiz_json_path")},
                        "quizPdfPath": t.get("quiz_pdf_path"),
                        "quizJsonPath": t.get("quiz_json_path"),
                    }
                )

            # Provide responses via a synthetic session so existing aggregation logic can remain unchanged.
            sessions.append(
                {
                    "id": "__agg__",
                    "type": "meta",
                    "test_id": None,
                    "user_id": uid,
                    "limit": 0,
                    "answered": 0,
                    "score": 0,
                    "asked": [],
                    "responses": responses,
                    "current": {"question": {}, "position": ""},
                    "startedAt": _now_ts(),
                    "updatedAt": _now_ts(),
                    "timeLimitSeconds": None,
                    "expiresAt": None,
                    "done": True,
                    "expired": False,
                }
            )

            out = {"assignments": assignments, "quiz_sessions": sessions, "tests": tests}
            with self._lock:
                self._student_dash_cache[key] = (time.monotonic() + float(self._student_dash_cache_ttl_sec), out)
            return out
        finally:
            with self._lock:
                evt = self._student_dash_inflight.pop(key, None)
            if evt is not None:
                evt.set()

    def student_practice_history_snapshot(self, *, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return []

        limit_int = max(1, int(limit))
        sessions_rows = self._rest.select_where(
            "EFAIX_quiz_sessions",
            filters={"user_id": f"eq.{uid}", "kind": "eq.practice", "status": "in.(completed,expired)"},
            columns="id,test_id,status,question_limit,answered_count,score,started_at,completed_at",
            limit=limit_int,
            order="completed_at.desc",
        )

        session_ids: List[str] = []
        test_ids: List[str] = []
        sessions: List[Dict[str, Any]] = []
        for s in sessions_rows:
            if not isinstance(s, dict):
                continue
            sid = str(s.get("id") or "").strip()
            tid = str(s.get("test_id") or "").strip()
            if sid:
                session_ids.append(sid)
            if tid:
                test_ids.append(tid)
            sessions.append(
                {
                    "id": sid,
                    "test_id": tid,
                    "limit": int(s.get("question_limit") or 10),
                    "answered": int(s.get("answered_count") or 0),
                    "score": int(s.get("score") or 0),
                    "updatedAt": s.get("completed_at") or s.get("started_at") or _now_ts(),
                }
            )

        tests_by_id: Dict[str, str] = {}
        test_ids = sorted(set([t for t in test_ids if t]))[:200]
        if test_ids:
            in_list = ",".join(test_ids)
            test_rows = self._rest.select_where(
                "EFAIX_tests",
                filters={"id": f"in.({in_list})"},
                columns="id,title",
                limit=min(200, len(test_ids)),
            )
            for t in test_rows:
                if not isinstance(t, dict):
                    continue
                tid = str(t.get("id") or "").strip()
                if tid:
                    tests_by_id[tid] = str(t.get("title") or "Practice")

        responses_by_session: Dict[str, List[Dict[str, Any]]] = {sid: [] for sid in session_ids if sid}
        session_ids = sorted(set([s for s in session_ids if s]))[:200]
        if session_ids:
            in_list = ",".join(session_ids)
            r_rows = self._rest.select_where(
                "EFAIX_quiz_responses",
                filters={"session_id": f"in.({in_list})"},
                columns="session_id,ts,position,is_correct,mastery,evaluation_text",
                limit=max(500, limit_int * 60),
                order="ts.desc",
            )
            for r in r_rows:
                if not isinstance(r, dict):
                    continue
                sid = str(r.get("session_id") or "").strip()
                if not sid:
                    continue
                mastery_val = r.get("mastery")
                responses_by_session.setdefault(sid, []).append(
                    {
                        "ts": r.get("ts"),
                        "position": r.get("position") or "",
                        "evaluation": {"metrics": {"is_correct": r.get("is_correct")}, "text": r.get("evaluation_text") or ""},
                        "mastery": {"mastery_score": float(mastery_val) if mastery_val is not None else None},
                    }
                )

        out: List[Dict[str, Any]] = []
        for s in sessions:
            sid = str(s.get("id") or "").strip()
            tid = str(s.get("test_id") or "").strip()
            out.append(
                {
                    "id": sid,
                    "test_id": tid,
                    "title": tests_by_id.get(tid) or "Practice",
                    "completed_at": s.get("updatedAt"),
                    "question_count": s.get("limit"),
                    "time_spent": max(1, int(s.get("answered") or 0)),
                    "score": int(round((int(s.get("score") or 0) / max(1, int(s.get("limit") or 1))) * 100)),
                    "responses": responses_by_session.get(sid, []),
                }
            )
        return out

    def save(self, data: Dict[str, Any]) -> None:
        # Persist full store snapshot back into tables.
        users = data.get("users") or []
        sessions = data.get("sessions") or []
        cfg = data.get("config") or {}
        schools = data.get("schools") or []
        classes = data.get("classes") or []
        tests = data.get("tests") or []
        assignments = data.get("assignments") or []
        quiz_sessions = data.get("quiz_sessions") or []
        audit = data.get("audit") or []
        test_requests = data.get("test_requests") or []

        # Config
        ff = (cfg.get("feature_flags") or {}) if isinstance(cfg, dict) else {}
        ap = (cfg.get("admin_permissions") or {}) if isinstance(cfg, dict) else {}
        gm = (cfg.get("gamification") or {}) if isinstance(cfg, dict) else {}
        dm = (gm.get("difficulty_multipliers") or {}) if isinstance(gm, dict) else {}
        env = (cfg.get("environment") or {}) if isinstance(cfg, dict) else {}
        mm = (cfg.get("model_meta") or {}) if isinstance(cfg, dict) else {}
        cfg_row = {
            "id": 1,
            "teacher_can_assign": bool(cfg.get("teacher_can_assign", True)),
            "feature_gamification": bool(ff.get("gamification", True)),
            "feature_reports": bool(ff.get("reports", True)),
            "admin_can_manage_users": bool(ap.get("can_manage_users", True)),
            "admin_can_manage_classes": bool(ap.get("can_manage_classes", True)),
            "admin_can_manage_tests": bool(ap.get("can_manage_tests", True)),
            "model_mode": str(mm.get("mode") or "pipeline"),
            "model_updated_at": str(mm.get("updated_at") or iso_utc_now()),
            "env_name": str(env.get("name") or "local"),
            "env_updated_at": str(env.get("updated_at") or iso_utc_now()),
            "gamification_enabled": bool(gm.get("enabled", True)),
            "xp_base": int(gm.get("xp_base") or 10),
            "daily_question_cap": int(gm.get("daily_question_cap") or 60),
            "improvement_bonus_multiplier": float(gm.get("improvement_bonus_multiplier") or 2),
            "diff_mult_easy": float(dm.get("easy") or 0.8),
            "diff_mult_medium": float(dm.get("medium") or 1),
            "diff_mult_hard": float(dm.get("hard") or 1.3),
        }
        self._rest.upsert("EFAIX_config", [cfg_row], conflict="id")

        # Schools
        school_rows: List[Dict[str, Any]] = []
        for s in schools:
            if not isinstance(s, dict):
                continue
            sid = str(s.get("id") or "").strip()
            if not sid:
                continue
            admin_id = s.get("admin_id") or s.get("adminId") or None
            if admin_id:
                admin_id = str(admin_id).strip() or None
            school_rows.append(
                {
                    "id": sid,
                    "name": str(s.get("name") or "School"),
                    "status": str(s.get("status") or "active"),
                    "plan_level": str(s.get("plan_level") or s.get("planLevel") or "school"),
                    "admin_id": admin_id,
                    "created_at": str(s.get("createdAt") or s.get("created_at") or iso_utc_now()),
                    "updated_at": str(s.get("updatedAt") or s.get("updated_at") or iso_utc_now()),
                }
            )
        if school_rows:
            self._rest.upsert("EFAIX_schools", school_rows, conflict="id")

        # Users + focus topics
        user_rows: List[Dict[str, Any]] = []
        focus_rows: List[Dict[str, Any]] = []
        for u in users:
            if not isinstance(u, dict):
                continue
            uid = str(u.get("id") or "")
            if not uid:
                continue
            lp = u.get("learning_preferences") or {}
            user_rows.append(
                {
                    "id": uid,
                    "full_name": str(u.get("fullName") or u.get("full_name") or ""),
                    "email": str(u.get("email") or ""),
                    "password_hash": str(u.get("password_hash") or ""),
                    "role": str(u.get("role") or "student"),
                    "plan_level": str(u.get("plan_level") or u.get("planLevel") or "free"),
                    "school": str(u.get("school") or ""),
                    "school_id": u.get("school_id") or u.get("schoolId") or None,
                    "country": str(u.get("country") or ""),
                    "created_at": str(u.get("createdAt") or u.get("created_at") or iso_utc_now()),
                    "photo_url": str(u.get("photo_url") or u.get("photoUrl") or ""),
                    "course_name": str(u.get("course_name") or u.get("courseName") or ""),
                    "daily_goal_minutes": lp.get("daily_goal_minutes") if isinstance(lp, dict) else None,
                    "preferred_difficulty": lp.get("preferred_difficulty") if isinstance(lp, dict) else None,
                    "practice_daily_count": int(u.get("practice_daily_count") or u.get("practiceDailyCount") or 0),
                    "practice_daily_reset": u.get("practice_daily_reset") or u.get("practiceDailyReset"),
                    "bot_daily_count": int(u.get("bot_daily_count") or u.get("botDailyCount") or 0),
                    "bot_daily_reset": u.get("bot_daily_reset") or u.get("botDailyReset"),
                }
            )
            topics = (lp.get("focus_topics") or []) if isinstance(lp, dict) else []
            for topic in topics:
                t = str(topic).strip()
                if not t:
                    continue
                # id is generated by DB; de-dupe by unique (user_id, topic).
                focus_rows.append({"user_id": uid, "topic": t})

        self._rest.upsert("EFAIX_users", user_rows, conflict="id")
        self._rest.delete_all("EFAIX_user_focus_topics")
        self._rest.upsert("EFAIX_user_focus_topics", focus_rows, conflict="user_id,topic")

        # Sessions
        sess_rows: List[Dict[str, Any]] = []
        for s in sessions:
            if not isinstance(s, dict):
                continue
            token = str(s.get("token") or "")
            uid = str(s.get("user_id") or "")
            if not token or not uid:
                continue
            sess_rows.append({"token": token, "user_id": uid, "created_at": str(s.get("created_at") or iso_utc_now())})
        self._rest.delete_where("EFAIX_sessions", {"token": "not.is.null"})
        if sess_rows:
            # sessions table uses token PK
            self._rest.upsert("EFAIX_sessions", sess_rows, conflict="token")

        # Classes + membership
        class_rows: List[Dict[str, Any]] = []
        teacher_rows: List[Dict[str, Any]] = []
        student_rows: List[Dict[str, Any]] = []
        for c in classes:
            if not isinstance(c, dict):
                continue
            cid = str(c.get("id") or "")
            if not cid:
                continue
            class_rows.append(
                {
                    "id": cid,
                    "name": str(c.get("name") or "Class"),
                    "school_id": c.get("school_id") or c.get("schoolId") or None,
                    "created_at": str(c.get("createdAt") or iso_utc_now()),
                }
            )
            for uid in c.get("teachers") or []:
                uid_s = str(uid or "").strip()
                if uid_s:
                    teacher_rows.append({"class_id": cid, "user_id": uid_s, "created_at": iso_utc_now()})
            for uid in c.get("students") or []:
                uid_s = str(uid or "").strip()
                if uid_s:
                    student_rows.append({"class_id": cid, "user_id": uid_s, "created_at": iso_utc_now()})

        self._rest.upsert("EFAIX_classes", class_rows, conflict="id")
        self._rest.delete_all("EFAIX_class_teachers")
        self._rest.delete_all("EFAIX_class_students")
        self._rest.upsert("EFAIX_class_teachers", teacher_rows, conflict="class_id,user_id")
        self._rest.upsert("EFAIX_class_students", student_rows, conflict="class_id,user_id")

        # Tests
        test_rows: List[Dict[str, Any]] = []
        for t in tests:
            if not isinstance(t, dict):
                continue
            tid = str(t.get("id") or "")
            if not tid:
                continue
            
            # Validate required fields before attempting to save
            # Skip tests with missing owner_id to prevent NOT NULL constraint violations
            owner_id = str(t.get("ownerId") or t.get("owner_id") or "").strip()
            if not owner_id:
                # Log and skip invalid test record
                logging.warning(f"Skipping test {tid} with missing owner_id during save")
                continue
            
            paths = t.get("paths") or {}
            review = t.get("review") or {}
            pipeline = t.get("pipeline") or {}
            quality = t.get("quality") or {}
            test_rows.append(
                {
                    "id": tid,
                    "job_id": str(t.get("jobId") or t.get("job_id") or ""),
                    "title": str(t.get("title") or "Untitled Test"),
                    "kind": str(t.get("kind") or "practice"),
                    "status": str(t.get("status") or "processing"),
                    "question_limit": int(t.get("questionLimit") or t.get("limit") or 10),
                    "duration_minutes": _parse_optional_positive_int(t.get("durationMinutes") or t.get("duration_minutes"), max_value=24 * 60),
                    "question_type": str(t.get("questionType") or t.get("question_type") or "mcq").strip().lower() or "mcq",
                    "mcq_ratio": _parse_optional_positive_int(t.get("mcqRatio") or t.get("mcq_ratio"), max_value=100),
                    "created_at": str(t.get("createdAt") or t.get("created_at") or iso_utc_now()),
                    "owner_id": owner_id,
                    "comment": str(t.get("comment") or ""),
                    "model": str(t.get("model") or ""),
                    "quiz_language": t.get("quizLanguage") or t.get("quiz_language"),
                    "quality_score": quality.get("quality_score") if isinstance(quality, dict) else None,
                    "error": t.get("error"),
                    "last_log": t.get("last_log"),
                    "quiz_json_path": (paths.get("quiz_json") if isinstance(paths, dict) else None) or t.get("quizJsonPath"),
                    "quiz_pdf_path": (paths.get("quiz_pdf") if isinstance(paths, dict) else None) or t.get("quizPdfPath"),
                    "review_notes": (review.get("notes") if isinstance(review, dict) else None),
                    "review_attempts": (review.get("attempts") if isinstance(review, dict) else None),
                    "pipeline_language": (pipeline.get("language") if isinstance(pipeline, dict) else None),
                }
            )
        self._rest.upsert("EFAIX_tests", test_rows, conflict="id")

        # Assignments
        assignment_rows: List[Dict[str, Any]] = []
        for a in assignments:
            if not isinstance(a, dict):
                continue
            aid = str(a.get("id") or "")
            if not aid:
                continue
            assignment_rows.append(
                {
                    "id": aid,
                    "test_id": str(a.get("test_id") or ""),
                    "class_id": str(a.get("class_id") or ""),
                    "student_id": str(a.get("student_id") or ""),
                    "status": str(a.get("status") or "not_started"),
                    "due_date": a.get("dueDate") or a.get("due_date"),
                    "created_at": str(a.get("createdAt") or a.get("created_at") or iso_utc_now()),
                    "progress": int(a.get("progress") or 0),
                    "final_score": a.get("finalScore"),
                }
            )
        self._rest.upsert("EFAIX_assignments", assignment_rows, conflict="id")

        # Quiz sessions + responses (replace-all for simplicity)
        session_rows: List[Dict[str, Any]] = []
        response_rows: List[Dict[str, Any]] = []
        for s in quiz_sessions:
            if not isinstance(s, dict):
                continue
            sid = str(s.get("id") or "")
            if not sid:
                continue
            kind = str(s.get("type") or s.get("kind") or "practice")
            expired = bool(s.get("expired")) or str(s.get("status") or "").lower() == "expired"
            done = bool(s.get("done")) or str(s.get("status") or "").lower() == "completed" or expired
            status = "expired" if expired else ("completed" if done else "in_progress")
            started_at = str(s.get("startedAt") or s.get("started_at") or iso_utc_now())
            completed_at = str(s.get("updatedAt") or s.get("completed_at") or iso_utc_now()) if done else None
            question_limit = int(s.get("limit") or s.get("questionLimit") or 10)
            answered = int(s.get("answered") or 0)
            time_spent = _parse_optional_positive_int(s.get("timeSpentSeconds") or s.get("time_spent"))
            time_limit_seconds = _parse_optional_positive_int(s.get("timeLimitSeconds") or s.get("time_limit_seconds"), max_value=24 * 60 * 60)
            assignment_id = s.get("assignment_id") or s.get("assignmentId")
            expires_at = s.get("expiresAt") or s.get("expires_at")
            current = s.get("current") or {}
            current_position = str((current.get("position") if isinstance(current, dict) else "") or "")
            current_question = (current.get("question") if isinstance(current, dict) else None) or {}
            asked = s.get("asked") or []
            asked_ids: List[str] = []
            if isinstance(asked, list):
                asked_ids = [str(x) for x in asked if str(x or "").strip()]
            session_rows.append(
                {
                    "id": sid,
                    "test_id": str(s.get("test_id") or s.get("testId") or ""),
                    "user_id": str(s.get("user_id") or s.get("userId") or ""),
                    "kind": kind,
                    "status": status,
                    "assignment_id": str(assignment_id) if assignment_id else None,
                    "started_at": started_at,
                    "completed_at": completed_at,
                    "question_limit": question_limit,
                    "answered_count": answered,
                    "expires_at": expires_at,
                    "time_limit_seconds": time_limit_seconds,
                    "time_spent": time_spent,
                    "score": s.get("score"),
                    "current_question_index": answered,
                    "current_question_position": current_position,
                    "asked_question_ids": asked_ids,
                    "current_question": current_question if isinstance(current_question, dict) else {},
                }
            )
            for idx, r in enumerate(s.get("responses") or []):
                if not isinstance(r, dict):
                    continue
                rid = new_id("rsp")
                ev = r.get("evaluation") or {}
                metrics = (ev.get("metrics") or {}) if isinstance(ev, dict) else {}
                mastery = r.get("mastery") or {}
                response_rows.append(
                    {
                        "id": rid,
                        "session_id": sid,
                        "ts": str(r.get("ts") or iso_utc_now()),
                        "position": str(r.get("position") or ""),
                        "is_correct": metrics.get("is_correct") if isinstance(metrics, dict) else None,
                        "mastery": (mastery.get("mastery_score") if isinstance(mastery, dict) else None),
                        "evaluation_text": str(ev.get("text") or "") if isinstance(ev, dict) else "",
                    }
                )
        self._rest.upsert("EFAIX_quiz_sessions", session_rows, conflict="id")
        self._rest.delete_all("EFAIX_quiz_responses")
        self._rest.upsert("EFAIX_quiz_responses", response_rows, conflict="id")

        # Audit (replace-all)
        audit_rows: List[Dict[str, Any]] = []
        for row in audit:
            if not isinstance(row, dict):
                continue
            aid = str(row.get("id") or "")
            if not aid:
                continue
            details = row.get("details")
            details_text = details if isinstance(details, str) else json.dumps(details or {}, ensure_ascii=False)
            audit_rows.append(
                {
                    "id": aid,
                    "ts": str(row.get("ts") or iso_utc_now()),
                    "actor_id": row.get("actor_id"),
                    "action": str(row.get("action") or ""),
                    "details_text": details_text,
                }
            )
        self._rest.delete_all("EFAIX_audit")
        if audit_rows:
            self._rest.insert("EFAIX_audit", audit_rows)

        # Test requests (replace-all)
        req_rows: List[Dict[str, Any]] = []
        for r in test_requests:
            if not isinstance(r, dict):
                continue
            rid = str(r.get("id") or "")
            if not rid:
                continue
            req_rows.append(
                {
                    "id": rid,
                    "student_id": str(r.get("student_id") or ""),
                    "message": str(r.get("message") or ""),
                    "status": str(r.get("status") or "open"),
                    "created_at": str(r.get("createdAt") or r.get("created_at") or iso_utc_now()),
                }
            )
        self._rest.delete_all("EFAIX_test_requests")
        self._rest.upsert("EFAIX_test_requests", req_rows, conflict="id")

        with self._lock:
            self._cache = data

    def update(self, fn) -> Dict[str, Any]:
        with self._lock:
            data = copy.deepcopy(self.load())
            next_data = fn(data)
            if next_data is None:
                next_data = data
            if not isinstance(next_data, dict):
                raise TypeError("update(fn) must return a dict store")
            self.save(next_data)
            return next_data

    def patch_test(self, test_id: str, patch: Dict[str, Any]) -> None:
        """
        Lightweight per-test patch update used by the generation pipeline.

        This avoids the expensive load()->save() rewrite of every table, which can
        stall the API under traffic and can be disruptive if called frequently.
        """
        tid = str(test_id or "").strip()
        if not tid:
            return
        if not isinstance(patch, dict) or not patch:
            return

        row: Dict[str, Any] = {}
        if "status" in patch:
            row["status"] = str(patch.get("status") or "")
        if "error" in patch:
            row["error"] = patch.get("error")
        if "last_log" in patch:
            row["last_log"] = patch.get("last_log")

        # Persist paths
        paths = patch.get("paths")
        if isinstance(paths, dict):
            if "quiz_json" in paths:
                row["quiz_json_path"] = paths.get("quiz_json")
            if "quiz_pdf" in paths:
                row["quiz_pdf_path"] = paths.get("quiz_pdf")
        if "quizJsonPath" in patch:
            row["quiz_json_path"] = patch.get("quizJsonPath")
        if "quizPdfPath" in patch:
            row["quiz_pdf_path"] = patch.get("quizPdfPath")

        # Review/pipeline metadata
        review = patch.get("review")
        if isinstance(review, dict):
            if "notes" in review:
                row["review_notes"] = review.get("notes")
            if "attempts" in review:
                row["review_attempts"] = review.get("attempts")
        pipeline = patch.get("pipeline")
        if isinstance(pipeline, dict) and "language" in pipeline:
            row["pipeline_language"] = pipeline.get("language")

        # Quality score (optional)
        quality = patch.get("quality")
        if isinstance(quality, dict):
            qs = quality.get("quality_score")
            if qs is not None:
                row["quality_score"] = qs

        if not row:
            return

        self._rest.patch_where("EFAIX_tests", {"id": f"eq.{tid}"}, row)

        with self._lock:
            if self._cache is not None:
                tests = self._cache.get("tests") or []
                for idx, t in enumerate(tests):
                    if isinstance(t, dict) and str(t.get("id") or "") == tid:
                        updated = dict(t)
                        updated.update(patch)
                        tests[idx] = updated
                        self._cache["tests"] = tests
                        break

    # ========================================================================
    # QUIZ SESSIONS (lightweight ops)
    # ========================================================================

    def patch_quiz_session_time_limit(
        self,
        *,
        session_id: str,
        time_limit_seconds: int,
        expires_at: Optional[str],
    ) -> None:
        sid = str(session_id or "").strip()
        tls = _parse_optional_positive_int(time_limit_seconds, max_value=24 * 60 * 60)
        if not sid or tls is None:
            return
        patch: Dict[str, Any] = {"time_limit_seconds": tls}
        if expires_at:
            patch["expires_at"] = expires_at
        self._rest.patch_where("EFAIX_quiz_sessions", {"id": f"eq.{sid}"}, patch)
        with self._lock:
            if self._cache is not None:
                sessions = self._cache.get("quiz_sessions") or []
                for idx, s in enumerate(sessions):
                    if not isinstance(s, dict) or str(s.get("id") or "").strip() != sid:
                        continue
                    updated = dict(s)
                    updated["timeLimitSeconds"] = tls
                    if expires_at:
                        updated["expiresAt"] = expires_at
                    sessions[idx] = updated
                    self._cache["quiz_sessions"] = sessions
                    break

    def create_assigned_quiz_session(
        self,
        *,
        session_id: str,
        test_id: str,
        user_id: str,
        assignment_id: str,
        question_limit: int,
        started_at: str,
        current_question: Dict[str, Any],
        current_position: str,
        time_limit_seconds: Optional[int],
        expires_at: Optional[str],
    ) -> Dict[str, Any]:
        sid = str(session_id or "").strip()
        tid = str(test_id or "").strip()
        uid = str(user_id or "").strip()
        aid = str(assignment_id or "").strip()
        if not sid or not tid or not uid or not aid:
            raise ValueError("create_assigned_quiz_session requires session_id, test_id, user_id, assignment_id")

        qlimit = max(1, int(question_limit or 10))
        tls = _parse_optional_positive_int(time_limit_seconds, max_value=24 * 60 * 60)

        self._rest.insert(
            "EFAIX_quiz_sessions",
            [
                {
                    "id": sid,
                    "test_id": tid,
                    "user_id": uid,
                    "kind": "assigned",
                    "status": "in_progress",
                    "assignment_id": aid,
                    "started_at": started_at or _now_ts(),
                    "question_limit": qlimit,
                    "answered_count": 0,
                    "expires_at": expires_at,
                    "time_limit_seconds": tls,
                    "time_spent": None,
                    "score": 0,
                    "current_question_index": 0,
                    "current_question_position": str(current_position or ""),
                    "asked_question_ids": [],
                    "current_question": current_question or {},
                }
            ],
        )

        # Mark assignment started.
        self._rest.patch_where("EFAIX_assignments", {"id": f"eq.{aid}"}, {"status": "in_progress", "progress": 0})

        public_session: Dict[str, Any] = {
            "id": sid,
            "type": "assigned",
            "assignment_id": aid,
            "test_id": tid,
            "user_id": uid,
            "limit": qlimit,
            "answered": 0,
            "score": 0,
            "asked": [],
            "responses": [],
            "current": {"question": current_question or {}, "position": str(current_position or "")},
            "startedAt": started_at,
            "updatedAt": started_at,
            "timeLimitSeconds": tls,
            "expiresAt": expires_at,
            "done": False,
            "expired": False,
        }

        with self._lock:
            if self._cache is not None:
                self._cache.setdefault("quiz_sessions", [])
                self._cache["quiz_sessions"].insert(0, public_session)
                assignments = self._cache.get("assignments") or []
                for idx, a in enumerate(assignments):
                    if not isinstance(a, dict) or str(a.get("id") or "").strip() != aid:
                        continue
                    updated = dict(a)
                    updated["status"] = "in_progress"
                    updated["progress"] = 0
                    assignments[idx] = updated
                    self._cache["assignments"] = assignments
                    break

        return public_session

    def record_assigned_answer(
        self,
        *,
        session_id: str,
        assignment_id: str,
        answered: int,
        limit: int,
        score: int,
        asked_question_ids: List[str],
        response_item: Dict[str, Any],
        next_question: Optional[Dict[str, Any]],
        next_position: str,
        time_limit_seconds: Optional[int],
        expires_at: Optional[str],
        done: bool,
    ) -> None:
        sid = str(session_id or "").strip()
        aid = str(assignment_id or "").strip()
        if not sid or not aid:
            raise ValueError("record_assigned_answer requires session_id and assignment_id")

        answered_count = max(0, int(answered or 0))
        question_limit = max(1, int(limit or 10))
        score_count = max(0, int(score or 0))
        asked_list = [str(x) for x in (asked_question_ids or []) if str(x or "").strip()]

        tls = _parse_optional_positive_int(time_limit_seconds, max_value=24 * 60 * 60)

        patch: Dict[str, Any] = {
            "answered_count": answered_count,
            "question_limit": question_limit,
            "score": score_count,
            "asked_question_ids": asked_list,
            "current_question_position": str(next_position or ""),
            "current_question": next_question or {},
            "status": "completed" if done else "in_progress",
        }
        if tls is not None:
            patch["time_limit_seconds"] = tls
        if expires_at:
            patch["expires_at"] = expires_at
        self._rest.patch_where("EFAIX_quiz_sessions", {"id": f"eq.{sid}"}, patch)

        ts = str(response_item.get("ts") or _now_ts())
        evaluation = response_item.get("evaluation") or {}
        metrics = evaluation.get("metrics") or {}
        mastery = response_item.get("mastery") or {}
        try:
            self._rest.upsert(
                "EFAIX_quiz_responses",
                [
                    {
                        "id": new_id("rsp"),
                        "session_id": sid,
                        "ts": ts,
                        "position": str(response_item.get("position") or ""),
                        "is_correct": bool(metrics.get("is_correct")) if metrics.get("is_correct") is not None else None,
                        "mastery": mastery.get("mastery_score"),
                        "evaluation_text": str(evaluation.get("text") or ""),
                    }
                ],
                conflict="id",
            )
        except Exception:
            logging.getLogger("EFAIX").warning("Best-effort quiz response insert failed", exc_info=True)

        progress = int(round((answered_count / max(1, question_limit)) * 100))
        assignment_patch: Dict[str, Any] = {"progress": progress}
        if done:
            assignment_patch["status"] = "completed"
            assignment_patch["final_score"] = int(round((score_count / max(1, question_limit)) * 100))
        try:
            self._rest.patch_where("EFAIX_assignments", {"id": f"eq.{aid}"}, assignment_patch)
        except Exception:
            logging.getLogger("EFAIX").warning("Best-effort assignment patch failed", exc_info=True)

        with self._lock:
            if self._cache is None:
                return
            sessions = self._cache.get("quiz_sessions") or []
            for idx, s in enumerate(sessions):
                if not isinstance(s, dict) or str(s.get("id") or "").strip() != sid:
                    continue
                updated = dict(s)
                updated["asked"] = asked_list
                updated["answered"] = answered_count
                updated["score"] = score_count
                updated["done"] = bool(done)
                updated["expired"] = False
                if tls is not None:
                    updated["timeLimitSeconds"] = tls
                if expires_at:
                    updated["expiresAt"] = expires_at
                updated.setdefault("responses", []).append(
                    {
                        "ts": ts,
                        "position": str(response_item.get("position") or ""),
                        "evaluation": {
                            "metrics": {"is_correct": metrics.get("is_correct")},
                            "text": str(evaluation.get("text") or ""),
                        },
                        "mastery": {"mastery_score": mastery.get("mastery_score")},
                    }
                )
                updated["current"] = {"question": next_question or {}, "position": str(next_position or "")}
                updated["updatedAt"] = _now_ts()
                sessions[idx] = updated
                self._cache["quiz_sessions"] = sessions
                break

            assignments = self._cache.get("assignments") or []
            for idx, a in enumerate(assignments):
                if not isinstance(a, dict) or str(a.get("id") or "").strip() != aid:
                    continue
                updated = dict(a)
                updated["progress"] = progress
                if done:
                    updated["status"] = "completed"
                    updated["finalScore"] = assignment_patch.get("final_score")
                assignments[idx] = updated
                self._cache["assignments"] = assignments
                break

    def finalize_quiz_session(
        self,
        *,
        session_id: str,
        expired: bool,
        completed_at: str,
        time_spent_seconds: int,
        answered: int,
        limit: int,
        score: int,
        assignment_id: Optional[str] = None,
    ) -> None:
        sid = str(session_id or "").strip()
        if not sid:
            raise ValueError("finalize_quiz_session requires session_id")
        status = "expired" if expired else "completed"
        patch = {
            "status": status,
            "completed_at": completed_at or _now_ts(),
            "time_spent": max(0, int(time_spent_seconds or 0)),
            "answered_count": max(0, int(answered or 0)),
            "question_limit": max(1, int(limit or 10)),
            "score": max(0, int(score or 0)),
        }
        self._rest.patch_where("EFAIX_quiz_sessions", {"id": f"eq.{sid}"}, patch)

        aid = str(assignment_id or "").strip()
        if aid:
            answered_count = max(0, int(answered or 0))
            question_limit = max(1, int(limit or 10))
            score_count = max(0, int(score or 0))
            self._rest.patch_where(
                "EFAIX_assignments",
                {"id": f"eq.{aid}"},
                {
                    "progress": int(round((answered_count / max(1, question_limit)) * 100)),
                    "status": "completed",
                    "final_score": int(round((score_count / max(1, question_limit)) * 100)),
                },
            )

        with self._lock:
            if self._cache is None:
                return
            sessions = self._cache.get("quiz_sessions") or []
            for idx, s in enumerate(sessions):
                if not isinstance(s, dict) or str(s.get("id") or "").strip() != sid:
                    continue
                updated = dict(s)
                updated["done"] = True
                updated["expired"] = bool(expired)
                updated["updatedAt"] = completed_at or _now_ts()
                updated["timeSpentSeconds"] = max(0, int(time_spent_seconds or 0))
                sessions[idx] = updated
                self._cache["quiz_sessions"] = sessions
                break

            if aid:
                answered_count = max(0, int(answered or 0))
                question_limit = max(1, int(limit or 10))
                score_count = max(0, int(score or 0))
                assignments = self._cache.get("assignments") or []
                for idx, a in enumerate(assignments):
                    if not isinstance(a, dict) or str(a.get("id") or "").strip() != aid:
                        continue
                    updated = dict(a)
                    updated["progress"] = int(round((answered_count / max(1, question_limit)) * 100))
                    updated["status"] = "completed"
                    updated["finalScore"] = int(round((score_count / max(1, question_limit)) * 100))
                    assignments[idx] = updated
                    self._cache["assignments"] = assignments
                    break

    def insert_test(self, test: Dict[str, Any]) -> None:
        tid = str(test.get("id") or "").strip()
        if not tid:
            return
        paths = test.get("paths") or {}
        quality = test.get("quality") or {}
        review = test.get("review") or {}
        pipeline = test.get("pipeline") or {}
        row = {
            "id": tid,
            "job_id": str(test.get("jobId") or test.get("job_id") or ""),
            "title": str(test.get("title") or "Untitled Test"),
            "kind": str(test.get("kind") or "practice"),
            "status": str(test.get("status") or "processing"),
            "question_limit": int(test.get("questionLimit") or test.get("limit") or 10),
            "duration_minutes": _parse_optional_positive_int(test.get("durationMinutes") or test.get("duration_minutes"), max_value=24 * 60),
            "question_type": str(test.get("questionType") or test.get("question_type") or "mcq").strip().lower() or "mcq",
            "mcq_ratio": _parse_optional_positive_int(test.get("mcqRatio") or test.get("mcq_ratio"), max_value=100),
            "created_at": str(test.get("createdAt") or test.get("created_at") or iso_utc_now()),
            "owner_id": str(test.get("ownerId") or test.get("owner_id") or ""),
            "course_id": test.get("courseId") or test.get("course_id"),
            "comment": str(test.get("comment") or ""),
            "model": str(test.get("model") or ""),
            "quiz_language": test.get("quizLanguage") or test.get("quiz_language"),
            "quality_score": (quality.get("quality_score") if isinstance(quality, dict) else None),
            "error": test.get("error"),
            "last_log": test.get("last_log"),
            "quiz_json_path": (paths.get("quiz_json") if isinstance(paths, dict) else None) or test.get("quizJsonPath"),
            "quiz_pdf_path": (paths.get("quiz_pdf") if isinstance(paths, dict) else None) or test.get("quizPdfPath"),
            "review_notes": (review.get("notes") if isinstance(review, dict) else None),
            "review_attempts": (review.get("attempts") if isinstance(review, dict) else None),
            "pipeline_language": (pipeline.get("language") if isinstance(pipeline, dict) else None),
        }
        self._rest.upsert("EFAIX_tests", [row], conflict="id")
        with self._lock:
            if self._cache is not None:
                tests = self._cache.get("tests") or []
                tests.append(test)
                self._cache["tests"] = tests

    def upsert_user_profile(self, profile: Dict[str, Any]) -> None:
        uid = str(profile.get("id") or "").strip()
        email = str(profile.get("email") or "").strip().lower()
        if not uid or not email:
            raise ValueError("upsert_user_profile requires id and email")

        full_name = str(profile.get("fullName") or profile.get("full_name") or "User").strip() or "User"
        role = str(profile.get("role") or "student").strip().lower()
        if role not in {"admin", "teacher", "student", "superadmin"}:
            role = "student"
        plan_level = str(profile.get("plan_level") or profile.get("planLevel") or "free").strip().lower()
        if plan_level in {"school_basic", "school_advanced"}:
            plan_level = "school"
        if plan_level not in {"free", "pro", "school"}:
            plan_level = "free"

        prefs = profile.get("learning_preferences") if isinstance(profile.get("learning_preferences"), dict) else {}
        daily_goal = prefs.get("daily_goal_minutes") if isinstance(prefs, dict) else None
        preferred_diff = prefs.get("preferred_difficulty") if isinstance(prefs, dict) else None

        row = {
            "id": uid,
            "full_name": full_name,
            "email": email,
            "password_hash": str(profile.get("password_hash") or ""),
            "role": role,
            "plan_level": plan_level,
            "school": str(profile.get("school") or ""),
            "school_id": profile.get("school_id") or profile.get("schoolId") or None,
            "country": str(profile.get("country") or ""),
            "created_at": str(profile.get("createdAt") or profile.get("created_at") or iso_utc_now()),
            "daily_goal_minutes": daily_goal,
            "preferred_difficulty": preferred_diff,
            "photo_url": str(profile.get("photo_url") or profile.get("photoUrl") or ""),
            "course_name": str(profile.get("course_name") or profile.get("courseName") or ""),
            "practice_daily_count": int(profile.get("practice_daily_count") or profile.get("practiceDailyCount") or 0),
            "practice_daily_reset": profile.get("practice_daily_reset") or profile.get("practiceDailyReset"),
            "bot_daily_count": int(profile.get("bot_daily_count") or profile.get("botDailyCount") or 0),
            "bot_daily_reset": profile.get("bot_daily_reset") or profile.get("botDailyReset"),
        }
        self._rest.upsert("EFAIX_users", [row], conflict="id")

        # Replace focus topics if present.
        focus_topics = prefs.get("focus_topics") if isinstance(prefs, dict) else None
        if isinstance(focus_topics, list):
            topics = sorted({str(t).strip() for t in focus_topics if str(t).strip()})
            self._rest.delete_where("EFAIX_user_focus_topics", {"user_id": f"eq.{uid}"})
            if topics:
                self._rest.insert("EFAIX_user_focus_topics", [{"user_id": uid, "topic": t} for t in topics])

        with self._lock:
            if self._cache is None:
                return
            users = self._cache.get("users") or []
            replaced = False
            for idx, u in enumerate(users):
                if isinstance(u, dict) and str(u.get("id") or "") == uid:
                    users[idx] = {**u, **profile}
                    replaced = True
                    break
            if not replaced:
                users.append(profile)
            self._cache["users"] = users

    def insert_session_token(self, *, token: str, user_id: str, created_at: Optional[str] = None) -> None:
        tok = str(token or "").strip()
        uid = str(user_id or "").strip()
        if not tok or not uid:
            raise ValueError("insert_session_token requires token and user_id")
        row = {"token": tok, "user_id": uid, "created_at": str(created_at or _now_ts())}
        self._rest.upsert("EFAIX_sessions", [row], conflict="token")
        with self._lock:
            if self._cache is None:
                return
            sessions = self._cache.get("sessions") or []
            sessions = [s for s in sessions if str((s or {}).get("token") or "") != tok]
            sessions.append({"token": tok, "user_id": uid, "created_at": row["created_at"]})
            self._cache["sessions"] = sessions

    def delete_session_token(self, *, token: str) -> None:
        tok = str(token or "").strip()
        if not tok:
            return
        self._rest.delete_where("EFAIX_sessions", {"token": f"eq.{tok}"})
        with self._lock:
            if self._cache is None:
                return
            self._cache["sessions"] = [s for s in (self._cache.get("sessions") or []) if str((s or {}).get("token") or "") != tok]

    def patch_user(self, user_id: str, patch: Dict[str, Any]) -> None:
        """
        Lightweight per-user patch update for profile changes.

        This avoids the expensive load()->save() rewrite of every table, which can
        fail if there are invalid records in other tables (e.g., incomplete tests).
        """
        uid = str(user_id or "").strip()
        if not uid:
            return
        if not isinstance(patch, dict) or not patch:
            return

        row: Dict[str, Any] = {}
        # Handle photo_url updates
        if "photo_url" in patch:
            row["photo_url"] = str(patch.get("photo_url") or "")

        # Handle other profile fields
        if "fullName" in patch:
            row["full_name"] = str(patch.get("fullName") or "")
        if "school" in patch:
            row["school"] = str(patch.get("school") or "")
        if "school_id" in patch or "schoolId" in patch:
            row["school_id"] = patch.get("school_id") or patch.get("schoolId") or None
        if "country" in patch:
            row["country"] = str(patch.get("country") or "")
        if "course_name" in patch:
            row["course_name"] = str(patch.get("course_name") or "")
        if "role" in patch:
            role = str(patch.get("role") or "").strip().lower()
            if role in {"admin", "teacher", "student", "superadmin"}:
                row["role"] = role
        if "plan_level" in patch or "planLevel" in patch:
            plan_level = str(patch.get("plan_level") or patch.get("planLevel") or "").strip().lower()
            if plan_level in {"school_basic", "school_advanced"}:
                plan_level = "school"
            if plan_level in {"free", "pro", "school"}:
                row["plan_level"] = plan_level
        if "practice_daily_count" in patch or "practiceDailyCount" in patch:
            row["practice_daily_count"] = int(patch.get("practice_daily_count") or patch.get("practiceDailyCount") or 0)
        if "practice_daily_reset" in patch or "practiceDailyReset" in patch:
            row["practice_daily_reset"] = patch.get("practice_daily_reset") or patch.get("practiceDailyReset")
        if "bot_daily_count" in patch or "botDailyCount" in patch:
            row["bot_daily_count"] = int(patch.get("bot_daily_count") or patch.get("botDailyCount") or 0)
        if "bot_daily_reset" in patch or "botDailyReset" in patch:
            row["bot_daily_reset"] = patch.get("bot_daily_reset") or patch.get("botDailyReset")

        # Handle learning preferences
        if "learning_preferences" in patch:
            prefs = patch.get("learning_preferences")
            if isinstance(prefs, dict):
                if "daily_goal_minutes" in prefs:
                    row["daily_goal_minutes"] = prefs.get("daily_goal_minutes")
                if "preferred_difficulty" in prefs:
                    row["preferred_difficulty"] = prefs.get("preferred_difficulty")
                if "focus_topics" in prefs:
                    raw_topics = prefs.get("focus_topics")
                    topics: List[str] = []
                    if isinstance(raw_topics, str):
                        topics = [t.strip() for t in raw_topics.split(",") if t.strip()]
                    elif isinstance(raw_topics, list):
                        topics = [str(t).strip() for t in raw_topics if str(t).strip()]
                    topics = sorted(set(topics))
                    try:
                        self._rest.delete_where("EFAIX_user_focus_topics", {"user_id": f"eq.{uid}"})
                    except Exception:
                        pass
                    if topics:
                        try:
                            self._rest.insert("EFAIX_user_focus_topics", [{"user_id": uid, "topic": t} for t in topics])
                        except Exception:
                            pass

        if not row:
            # focus_topics might still have been updated above.
            return

        self._rest.patch_where("EFAIX_users", {"id": f"eq.{uid}"}, row)

        with self._lock:
            if self._cache is not None:
                users = self._cache.get("users") or []
                for idx, u in enumerate(users):
                    if isinstance(u, dict) and str(u.get("id") or "") == uid:
                        updated = dict(u)
                        updated.update(patch)
                        users[idx] = updated
                        self._cache["users"] = users
                        break

    def patch_config(self, patch: Dict[str, Any]) -> None:
        if not isinstance(patch, dict) or not patch:
            return

        row: Dict[str, Any] = {}

        if "teacher_can_assign" in patch:
            row["teacher_can_assign"] = bool(patch.get("teacher_can_assign"))

        ff = patch.get("feature_flags") or patch.get("featureFlags")
        if isinstance(ff, dict):
            if "gamification" in ff:
                row["feature_gamification"] = bool(ff.get("gamification"))
            if "reports" in ff:
                row["feature_reports"] = bool(ff.get("reports"))

        ap = patch.get("admin_permissions") or patch.get("adminPermissions")
        if isinstance(ap, dict):
            if "can_manage_users" in ap:
                row["admin_can_manage_users"] = bool(ap.get("can_manage_users"))
            if "can_manage_classes" in ap:
                row["admin_can_manage_classes"] = bool(ap.get("can_manage_classes"))
            if "can_manage_tests" in ap:
                row["admin_can_manage_tests"] = bool(ap.get("can_manage_tests"))

        mm = patch.get("model_meta") or patch.get("modelMeta")
        if isinstance(mm, dict):
            if "mode" in mm:
                row["model_mode"] = str(mm.get("mode") or "pipeline")
            row["model_updated_at"] = _as_ts(mm.get("updated_at") or mm.get("updatedAt") or _now_ts())

        env = patch.get("environment")
        if isinstance(env, dict):
            if "name" in env:
                row["env_name"] = str(env.get("name") or "local")
            row["env_updated_at"] = _as_ts(env.get("updated_at") or env.get("updatedAt") or _now_ts())

        gm = patch.get("gamification")
        if isinstance(gm, dict):
            if "enabled" in gm:
                row["gamification_enabled"] = bool(gm.get("enabled"))
            if "xp_base" in gm:
                row["xp_base"] = int(gm.get("xp_base") or 10)
            if "daily_question_cap" in gm:
                row["daily_question_cap"] = int(gm.get("daily_question_cap") or 60)
            if "improvement_bonus_multiplier" in gm:
                row["improvement_bonus_multiplier"] = float(gm.get("improvement_bonus_multiplier") or 2)
            dm = gm.get("difficulty_multipliers")
            if isinstance(dm, dict):
                if "easy" in dm:
                    row["diff_mult_easy"] = float(dm.get("easy") or 0.8)
                if "medium" in dm:
                    row["diff_mult_medium"] = float(dm.get("medium") or 1)
                if "hard" in dm:
                    row["diff_mult_hard"] = float(dm.get("hard") or 1.3)

        if "support_ticket_limit" in patch:
            row["support_ticket_limit"] = int(patch.get("support_ticket_limit") or 10)

        if not row:
            return

        self._rest.patch_where("EFAIX_config", {"id": "eq.1"}, row)

        with self._lock:
            if self._cache is None:
                return
            cfg = self._cache.get("config") or {}
            cfg = dict(cfg) if isinstance(cfg, dict) else {}
            cfg.update(patch)
            self._cache["config"] = cfg

    def delete_test(self, test_id: str) -> None:
        tid = str(test_id or "").strip()
        if not tid:
            raise ValueError("delete_test requires test_id")

        self._rest.delete_where("EFAIX_tests", {"id": f"eq.{tid}"})

        with self._lock:
            if self._cache is None:
                return
            self._cache["tests"] = [t for t in (self._cache.get("tests") or []) if str((t or {}).get("id") or "") != tid]
            self._cache["assignments"] = [
                a for a in (self._cache.get("assignments") or []) if str((a or {}).get("test_id") or (a or {}).get("testId") or "") != tid
            ]
            self._cache["quiz_sessions"] = [
                s for s in (self._cache.get("quiz_sessions") or []) if str((s or {}).get("test_id") or (s or {}).get("testId") or "") != tid
            ]

    def delete_user_record(self, user_id: str) -> None:
        uid = str(user_id or "").strip()
        if not uid:
            raise ValueError("delete_user_record requires user_id")
        storage = SupabaseStorageClient.from_env()
        if storage is not None:
            storage_targets: set[tuple[str, str]] = set()

            def _extract_storage_target(value: Any) -> Optional[tuple[str, str]]:
                raw = str(value or "").strip()
                if not raw:
                    return None
                if raw.startswith("sb://"):
                    try:
                        return parse_sb_uri(raw)
                    except Exception:
                        return None
                if "storage/v1/object/" in raw:
                    try:
                        path = urlparse(raw).path
                    except Exception:
                        return None
                    marker = "/storage/v1/object/"
                    idx = path.find(marker)
                    if idx == -1:
                        return None
                    rest = path[idx + len(marker) :].lstrip("/")
                    bucket, _, key = rest.partition("/")
                    if bucket and key:
                        return bucket, key
                return None

            def _add_storage_value(value: Any) -> None:
                target = _extract_storage_target(value)
                if target:
                    storage_targets.add(target)

            def _select_all_where(table: str, *, filters: Dict[str, str], columns: str) -> List[Dict[str, Any]]:
                out: List[Dict[str, Any]] = []
                offset = 0
                page_size = 1000
                while True:
                    rows = self._rest.select_where(table, filters=filters, columns=columns, limit=page_size, offset=offset)
                    if not rows:
                        break
                    out.extend(rows)
                    if len(rows) < page_size:
                        break
                    offset += page_size
                return out

            user_rows = self._rest.select_where("EFAIX_users", filters={"id": f"eq.{uid}"}, columns="photo_url", limit=1)
            if user_rows:
                _add_storage_value(user_rows[0].get("photo_url"))

            test_rows = _select_all_where(
                "EFAIX_tests",
                filters={"owner_id": f"eq.{uid}"},
                columns="quiz_json_path,quiz_pdf_path",
            )
            for row in test_rows:
                _add_storage_value(row.get("quiz_json_path"))
                _add_storage_value(row.get("quiz_pdf_path"))

            job_rows = _select_all_where(
                "EFAIX_generation_jobs",
                filters={"owner_id": f"eq.{uid}"},
                columns="id",
            )
            job_ids = [str(r.get("id") or "").strip() for r in job_rows if str(r.get("id") or "").strip()]
            for i in range(0, len(job_ids), 50):
                chunk = job_ids[i : i + 50]
                in_list = ",".join(chunk)
                file_rows = _select_all_where(
                    "EFAIX_generation_job_files",
                    filters={"job_queue_id": f"in.({in_list})"},
                    columns="bucket,object_key",
                )
                for row in file_rows:
                    bucket = str(row.get("bucket") or "").strip()
                    key = str(row.get("object_key") or "").strip()
                    if bucket and key:
                        storage_targets.add((bucket, key))

            bot_rows = _select_all_where(
                "EFAIX_bot_project_files",
                filters={"user_id": f"eq.{uid}"},
                columns="storage_path",
            )
            for row in bot_rows:
                _add_storage_value(row.get("storage_path"))

            support_rows = _select_all_where(
                "EFAIX_support_tickets",
                filters={"user_id": f"eq.{uid}"},
                columns="screenshot_url",
            )
            for row in support_rows:
                _add_storage_value(row.get("screenshot_url"))

            for bucket, key in sorted(storage_targets):
                try:
                    storage.delete(bucket=bucket, key=key)
                except SupabaseStorageError as exc:
                    logging.getLogger("EFAIX").warning(
                        "Failed to delete storage object for user %s (%s/%s): %s",
                        uid,
                        bucket,
                        key,
                        exc,
                    )
        self._rest.delete_where("EFAIX_users", {"id": f"eq.{uid}"})
        with self._lock:
            if self._cache is None:
                return
            self._cache["users"] = [u for u in (self._cache.get("users") or []) if str((u or {}).get("id") or "") != uid]
            self._cache["sessions"] = [s for s in (self._cache.get("sessions") or []) if str((s or {}).get("user_id") or "") != uid]
            self._cache["assignments"] = [
                a for a in (self._cache.get("assignments") or []) if str((a or {}).get("student_id") or "") != uid
            ]
            self._cache["tests"] = [
                t for t in (self._cache.get("tests") or []) if str((t or {}).get("owner_id") or (t or {}).get("ownerId") or "") != uid
            ]
            self._cache["quiz_sessions"] = [
                s for s in (self._cache.get("quiz_sessions") or []) if str((s or {}).get("user_id") or "") != uid
            ]

    def create_test_request(self, *, student_id: str, message: str, student_name: Optional[str] = None) -> Dict[str, Any]:
        sid = str(student_id or "").strip()
        if not sid:
            raise ValueError("create_test_request requires student_id")
        now = _now_ts()
        rid = new_id("req")
        row = {"id": rid, "student_id": sid, "message": str(message or ""), "status": "open", "created_at": now}
        self._rest.insert("EFAIX_test_requests", [row])
        public = {
            "id": rid,
            "student_id": sid,
            "student_name": str(student_name or "Student"),
            "message": str(message or ""),
            "createdAt": now,
            "status": "open",
        }
        with self._lock:
            if self._cache is not None:
                self._cache.setdefault("test_requests", [])
                self._cache["test_requests"].insert(0, public)
        return public

    def delete_assignment_and_sessions(self, *, assignment_id: str) -> None:
        aid = str(assignment_id or "").strip()
        if not aid:
            raise ValueError("delete_assignment_and_sessions requires assignment_id")
        try:
            self._rest.delete_where("EFAIX_quiz_sessions", {"assignment_id": f"eq.{aid}"})
        except Exception:
            pass
        self._rest.delete_where("EFAIX_assignments", {"id": f"eq.{aid}"})
        with self._lock:
            if self._cache is None:
                return
            self._cache["assignments"] = [a for a in (self._cache.get("assignments") or []) if str((a or {}).get("id") or "") != aid]
            self._cache["quiz_sessions"] = [
                s for s in (self._cache.get("quiz_sessions") or []) if str((s or {}).get("assignment_id") or "") != aid
            ]

    def create_practice_quiz_session(
        self,
        *,
        session_id: str,
        test_id: str,
        user_id: str,
        question_limit: int,
        started_at: str,
        current_question: Dict[str, Any],
        current_position: str,
        time_limit_seconds: Optional[int],
        expires_at: Optional[str],
    ) -> Dict[str, Any]:
        sid = str(session_id or "").strip()
        tid = str(test_id or "").strip()
        uid = str(user_id or "").strip()
        if not sid or not tid or not uid:
            raise ValueError("create_practice_quiz_session requires session_id, test_id, user_id")

        qlimit = max(1, int(question_limit or 10))
        tls = _parse_optional_positive_int(time_limit_seconds, max_value=24 * 60 * 60)

        self._rest.insert(
            "EFAIX_quiz_sessions",
            [
                {
                    "id": sid,
                    "test_id": tid,
                    "user_id": uid,
                    "kind": "practice",
                    "status": "in_progress",
                    "assignment_id": None,
                    "started_at": started_at or _now_ts(),
                    "question_limit": qlimit,
                    "answered_count": 0,
                    "expires_at": expires_at,
                    "time_limit_seconds": tls,
                    "time_spent": None,
                    "score": 0,
                    "current_question_index": 0,
                    "current_question_position": str(current_position or ""),
                    "asked_question_ids": [],
                    "current_question": current_question or {},
                }
            ],
        )

        public_session: Dict[str, Any] = {
            "id": sid,
            "type": "practice",
            "assignment_id": None,
            "test_id": tid,
            "user_id": uid,
            "limit": qlimit,
            "answered": 0,
            "score": 0,
            "asked": [],
            "responses": [],
            "current": {"question": current_question or {}, "position": str(current_position or "")},
            "startedAt": started_at,
            "updatedAt": started_at,
            "timeLimitSeconds": tls,
            "expiresAt": expires_at,
            "done": False,
            "expired": False,
        }

        with self._lock:
            if self._cache is not None:
                self._cache.setdefault("quiz_sessions", [])
                self._cache["quiz_sessions"].insert(0, public_session)

        return public_session

    def record_practice_answer(
        self,
        *,
        session_id: str,
        answered: int,
        limit: int,
        score: int,
        asked_question_ids: List[str],
        response_item: Dict[str, Any],
        next_question: Optional[Dict[str, Any]],
        next_position: str,
        time_limit_seconds: Optional[int],
        expires_at: Optional[str],
        done: bool,
    ) -> None:
        sid = str(session_id or "").strip()
        if not sid:
            raise ValueError("record_practice_answer requires session_id")

        answered_count = max(0, int(answered or 0))
        question_limit = max(1, int(limit or 10))
        score_count = max(0, int(score or 0))
        asked_list = [str(x) for x in (asked_question_ids or []) if str(x or "").strip()]
        tls = _parse_optional_positive_int(time_limit_seconds, max_value=24 * 60 * 60)

        patch: Dict[str, Any] = {
            "answered_count": answered_count,
            "question_limit": question_limit,
            "score": score_count,
            "asked_question_ids": asked_list,
            "current_question_position": str(next_position or ""),
            "current_question": next_question or {},
            "status": "completed" if done else "in_progress",
        }
        if tls is not None:
            patch["time_limit_seconds"] = tls
        if expires_at:
            patch["expires_at"] = expires_at
        self._rest.patch_where("EFAIX_quiz_sessions", {"id": f"eq.{sid}"}, patch)

        ts = str(response_item.get("ts") or _now_ts())
        evaluation = response_item.get("evaluation") or {}
        metrics = evaluation.get("metrics") or {}
        mastery = response_item.get("mastery") or {}
        try:
            self._rest.upsert(
                "EFAIX_quiz_responses",
                [
                    {
                        "id": new_id("rsp"),
                        "session_id": sid,
                        "ts": ts,
                        "position": str(response_item.get("position") or ""),
                        "is_correct": bool(metrics.get("is_correct")) if metrics.get("is_correct") is not None else None,
                        "mastery": mastery.get("mastery_score"),
                        "evaluation_text": str(evaluation.get("text") or ""),
                    }
                ],
                conflict="id",
            )
        except Exception:
            logging.getLogger("EFAIX").warning("Best-effort quiz response insert failed", exc_info=True)

        with self._lock:
            if self._cache is None:
                return
            sessions = self._cache.get("quiz_sessions") or []
            for idx, s in enumerate(sessions):
                if not isinstance(s, dict) or str(s.get("id") or "").strip() != sid:
                    continue
                updated = dict(s)
                updated["asked"] = asked_list
                updated["answered"] = answered_count
                updated["score"] = score_count
                updated["done"] = bool(done)
                updated["expired"] = False
                if tls is not None:
                    updated["timeLimitSeconds"] = tls
                if expires_at:
                    updated["expiresAt"] = expires_at
                updated.setdefault("responses", []).append(
                    {
                        "ts": ts,
                        "position": str(response_item.get("position") or ""),
                        "evaluation": {
                            "metrics": {"is_correct": metrics.get("is_correct")},
                            "text": str(evaluation.get("text") or ""),
                        },
                        "mastery": {"mastery_score": mastery.get("mastery_score")},
                    }
                )
                updated["current"] = {"question": next_question or {}, "position": str(next_position or "")}
                updated["updatedAt"] = _now_ts()
                sessions[idx] = updated
                self._cache["quiz_sessions"] = sessions
                break

    def insert_class(self, cls: Dict[str, Any]) -> None:
        cid = str(cls.get("id") or "").strip()
        if not cid:
            raise ValueError("insert_class requires class id")
        name = str(cls.get("name") or "Class").strip() or "Class"
        created_at = str(cls.get("createdAt") or cls.get("created_at") or iso_utc_now())
        school_id = cls.get("school_id") or cls.get("schoolId") or None
        self._rest.upsert(
            "EFAIX_classes",
            [{"id": cid, "name": name, "school_id": school_id, "created_at": created_at}],
            conflict="id",
        )

        with self._lock:
            if self._cache is None:
                return
            classes = self._cache.get("classes") or []
            # De-dupe any existing entry.
            classes = [c for c in classes if not (isinstance(c, dict) and str(c.get("id") or "") == cid)]
            classes.append(
                {
                    "id": cid,
                    "name": name,
                    "school_id": school_id,
                    "teachers": sorted([str(x) for x in (cls.get("teachers") or []) if str(x).strip()]),
                    "students": sorted([str(x) for x in (cls.get("students") or []) if str(x).strip()]),
                    "createdAt": created_at,
                }
            )
            self._cache["classes"] = classes

    def insert_school(self, school: Dict[str, Any]) -> None:
        sid = str(school.get("id") or "").strip()
        if not sid:
            raise ValueError("insert_school requires school id")
        name = str(school.get("name") or "School").strip() or "School"
        status = str(school.get("status") or "active").strip() or "active"
        plan_level = str(school.get("plan_level") or school.get("planLevel") or "school").strip().lower()
        if plan_level in {"school_basic", "school_advanced"}:
            plan_level = "school"
        if plan_level not in {"school"}:
            plan_level = "school"
        admin_id = school.get("admin_id") or school.get("adminId") or None
        if admin_id:
            admin_id = str(admin_id).strip() or None
        created_at = str(school.get("createdAt") or school.get("created_at") or iso_utc_now())
        updated_at = str(school.get("updatedAt") or school.get("updated_at") or created_at)
        row: Dict[str, Any] = {
            "id": sid,
            "name": name,
            "status": status,
            "plan_level": plan_level,
            "admin_id": admin_id,
            "created_at": created_at,
            "updated_at": updated_at,
        }
        self._rest.upsert(
            "EFAIX_schools",
            [row],
            conflict="id",
        )

        with self._lock:
            if self._cache is None:
                return
            schools = self._cache.get("schools") or []
            schools = [s for s in schools if not (isinstance(s, dict) and str(s.get("id") or "") == sid)]
            schools.append(
                {
                    "id": sid,
                    "name": name,
                    "status": status,
                    "plan_level": plan_level,
                    "admin_id": admin_id,
                    "adminId": admin_id,
                    "createdAt": created_at,
                    "updatedAt": updated_at,
                }
            )
            self._cache["schools"] = schools

    def patch_school(self, school_id: str, patch: Dict[str, Any]) -> None:
        sid = str(school_id or "").strip()
        if not sid:
            raise ValueError("patch_school requires school id")
        row: Dict[str, Any] = {"updated_at": iso_utc_now()}
        if "admin_id" in patch:
            row["admin_id"] = patch.get("admin_id") or None
        if "name" in patch:
            row["name"] = str(patch.get("name") or "School").strip() or "School"
        if "status" in patch:
            row["status"] = str(patch.get("status") or "active").strip() or "active"
        if "plan_level" in patch or "planLevel" in patch:
            plan_level = str(patch.get("plan_level") or patch.get("planLevel") or "school").strip().lower()
            if plan_level in {"school_basic", "school_advanced"}:
                plan_level = "school"
            if plan_level not in {"school"}:
                plan_level = "school"
            row["plan_level"] = plan_level
        self._rest.patch_where("EFAIX_schools", {"id": f"eq.{sid}"}, row)

        with self._lock:
            if self._cache is None:
                return
            schools = self._cache.get("schools") or []
            for idx, s in enumerate(schools):
                if isinstance(s, dict) and str(s.get("id") or "") == sid:
                    s = dict(s)
                    if "admin_id" in patch:
                        s["admin_id"] = patch.get("admin_id") or None
                        s["adminId"] = patch.get("admin_id") or None
                    if "name" in patch:
                        s["name"] = str(patch.get("name") or "School").strip() or "School"
                    if "status" in patch:
                        s["status"] = str(patch.get("status") or "active").strip() or "active"
                    if "plan_level" in patch or "planLevel" in patch:
                        plan_level = str(patch.get("plan_level") or patch.get("planLevel") or "school").strip().lower()
                        if plan_level in {"school_basic", "school_advanced"}:
                            plan_level = "school"
                        if plan_level not in {"school"}:
                            plan_level = "school"
                        s["plan_level"] = plan_level
                    s["updatedAt"] = row["updated_at"]
                    schools[idx] = s
                    break
            self._cache["schools"] = schools

    def delete_school(self, school_id: str) -> None:
        sid = str(school_id or "").strip()
        if not sid:
            raise ValueError("delete_school requires school id")
        self._rest.delete_where("EFAIX_schools", {"id": f"eq.{sid}"})
        with self._lock:
            if self._cache is None:
                return
            self._cache["schools"] = [s for s in (self._cache.get("schools") or []) if str((s or {}).get("id") or "") != sid]

    def delete_class(self, class_id: str) -> None:
        cid = str(class_id or "").strip()
        if not cid:
            raise ValueError("delete_class requires class id")

        # Remove assignments + memberships. (Schema uses cascade, but be explicit.)
        try:
            self._rest.delete_where("EFAIX_assignments", {"class_id": f"eq.{cid}"})
        except Exception:
            pass
        try:
            self._rest.delete_where("EFAIX_class_teachers", {"class_id": f"eq.{cid}"})
        except Exception:
            pass
        try:
            self._rest.delete_where("EFAIX_class_students", {"class_id": f"eq.{cid}"})
        except Exception:
            pass

        self._rest.delete_where("EFAIX_classes", {"id": f"eq.{cid}"})

        with self._lock:
            if self._cache is None:
                return
            self._cache["classes"] = [c for c in (self._cache.get("classes") or []) if str((c or {}).get("id") or "") != cid]
            self._cache["assignments"] = [
                a for a in (self._cache.get("assignments") or []) if str((a or {}).get("class_id") or (a or {}).get("classId") or "") != cid
            ]

    def _cache_update_class_members(self, *, class_id: str, field: str, user_id: str, add: bool) -> None:
        cid = str(class_id or "").strip()
        uid = str(user_id or "").strip()
        if not cid or not uid:
            return
        if self._cache is None:
            return
        classes = self._cache.get("classes") or []
        for idx, c in enumerate(classes):
            if not isinstance(c, dict) or str(c.get("id") or "") != cid:
                continue
            updated = dict(c)
            existing = [str(x) for x in (updated.get(field) or []) if str(x).strip()]
            if add:
                existing = sorted(set([*existing, uid]))
            else:
                existing = [x for x in existing if x != uid]
            updated[field] = existing
            classes[idx] = updated
            self._cache["classes"] = classes
            break

    def add_class_teacher(self, *, class_id: str, user_id: str) -> None:
        cid = str(class_id or "").strip()
        uid = str(user_id or "").strip()
        if not cid or not uid:
            raise ValueError("add_class_teacher requires class_id and user_id")
        now = _now_ts()
        self._rest.upsert(
            "EFAIX_class_teachers",
            [{"class_id": cid, "user_id": uid, "created_at": now}],
            conflict="class_id,user_id",
        )
        with self._lock:
            self._cache_update_class_members(class_id=cid, field="teachers", user_id=uid, add=True)

    def remove_class_teacher(self, *, class_id: str, user_id: str) -> None:
        cid = str(class_id or "").strip()
        uid = str(user_id or "").strip()
        if not cid or not uid:
            raise ValueError("remove_class_teacher requires class_id and user_id")
        self._rest.delete_where("EFAIX_class_teachers", {"class_id": f"eq.{cid}", "user_id": f"eq.{uid}"})
        with self._lock:
            self._cache_update_class_members(class_id=cid, field="teachers", user_id=uid, add=False)

    def add_class_student(self, *, class_id: str, user_id: str) -> None:
        cid = str(class_id or "").strip()
        uid = str(user_id or "").strip()
        if not cid or not uid:
            raise ValueError("add_class_student requires class_id and user_id")
        now = _now_ts()
        self._rest.upsert(
            "EFAIX_class_students",
            [{"class_id": cid, "user_id": uid, "created_at": now}],
            conflict="class_id,user_id",
        )
        with self._lock:
            self._cache_update_class_members(class_id=cid, field="students", user_id=uid, add=True)

    def remove_class_student(self, *, class_id: str, user_id: str) -> None:
        cid = str(class_id or "").strip()
        uid = str(user_id or "").strip()
        if not cid or not uid:
            raise ValueError("remove_class_student requires class_id and user_id")
        self._rest.delete_where("EFAIX_class_students", {"class_id": f"eq.{cid}", "user_id": f"eq.{uid}"})
        with self._lock:
            self._cache_update_class_members(class_id=cid, field="students", user_id=uid, add=False)

    def create_assignments_for_class(
        self,
        *,
        test_id: str,
        class_id: str,
        student_ids: List[str],
        due_date: Optional[str] = None,
        course_name: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        tid = str(test_id or "").strip()
        cid = str(class_id or "").strip()
        students = [str(s or "").strip() for s in (student_ids or []) if str(s or "").strip()]
        if not tid or not cid:
            raise ValueError("create_assignments_for_class requires test_id and class_id")
        if not students:
            return []

        existing_students: set[str] = set()
        try:
            rows = self._rest.select_where(
                "EFAIX_assignments",
                filters={"test_id": f"eq.{tid}", "class_id": f"eq.{cid}"},
                columns="student_id",
                limit=2000,
            )
            for r in rows or []:
                sid = str((r or {}).get("student_id") or "").strip()
                if sid:
                    existing_students.add(sid)
        except Exception:
            # Best-effort de-dupe; safe to proceed.
            existing_students = set()

        now = _now_ts()
        new_rows: List[Dict[str, Any]] = []
        created: List[Dict[str, Any]] = []

        class_name = "Class"
        user_name_by_id: Dict[str, str] = {}
        # Convert course_name to string, defaulting to empty if None
        course = str(course_name or "")
        with self._lock:
            if self._cache is not None:
                for c in self._cache.get("classes") or []:
                    if isinstance(c, dict) and str(c.get("id") or "").strip() == cid:
                        class_name = str(c.get("name") or "Class")
                        break
                for u in self._cache.get("users") or []:
                    if not isinstance(u, dict):
                        continue
                    uid = str(u.get("id") or "").strip()
                    if not uid:
                        continue
                    name = str(u.get("fullName") or "").strip() or str(u.get("email") or "").strip()
                    if name:
                        user_name_by_id[uid] = name

        for sid in students:
            if sid in existing_students:
                continue
            aid = new_id("asg")
            new_rows.append(
                {
                    "id": aid,
                    "test_id": tid,
                    "class_id": cid,
                    "student_id": sid,
                    "status": "not_started",
                    "due_date": due_date,
                    "created_at": now,
                    "progress": 0,
                    "final_score": None,
                    "course_name": course,
                }
            )
            created.append(
                {
                    "id": aid,
                    "test_id": tid,
                    "class_id": cid,
                    "class_name": class_name,
                    "student_id": sid,
                    "student_name": user_name_by_id.get(sid, "Student"),
                    "status": "not_started",
                    "dueDate": due_date,
                    "createdAt": now,
                    "progress": 0,
                    "finalScore": None,
                    "course_name": course,
                }
            )

        if new_rows:
            self._rest.insert("EFAIX_assignments", new_rows)
            with self._lock:
                if self._cache is not None:
                    self._cache.setdefault("assignments", [])
                    self._cache["assignments"].extend(created)

        return created

    def enqueue_generation_job(
        self,
        *,
        queue_id: str,
        test_id: str,
        job_id: str,
        owner_id: str,
        params: Dict[str, Any],
        files: List[Dict[str, Any]],
    ) -> None:
        now = _now_ts()
        row = {
            "id": queue_id,
            "test_id": test_id,
            "job_id": job_id,
            "owner_id": owner_id,
            "status": "queued",
            "attempts": 0,
            "max_attempts": int(params.get("max_attempts") or 3),
            "created_at": now,
            "updated_at": now,
            "kind": str(params.get("kind") or "practice"),
            "model": str(params.get("model") or "qwen-3-32b"),
            "include_difficulty": bool(params.get("include_difficulty", True)),
            "quiz_language": params.get("quiz_language"),
            "question_limit": int(params.get("question_limit") or 10),
            "raw_bank_questions": int(params.get("raw_bank_questions") or max(60, int(params.get("question_limit") or 10))),
            "question_type": str(params.get("question_type") or "mcq").strip().lower() or "mcq",
            "mcq_ratio": _parse_optional_positive_int(params.get("mcq_ratio"), max_value=100),
            "question_review_max": params.get("question_review_max"),
            "duration_minutes": params.get("duration_minutes"),
            "error": None,
            "worker_id": None,
            "claimed_at": None,
        }
        self._rest.upsert("EFAIX_generation_jobs", [row], conflict="id")

        file_rows: List[Dict[str, Any]] = []
        for f in files:
            bucket = str(f.get("bucket") or "").strip()
            key = str(f.get("key") or f.get("object_key") or "").strip()
            name = str(f.get("name") or f.get("filename") or "").strip() or (key.split("/")[-1] if key else "upload.bin")
            if not bucket or not key:
                continue
            file_rows.append(
                {
                    "job_queue_id": queue_id,
                    "bucket": bucket,
                    "object_key": key,
                    "filename": name,
                    "content_type": f.get("content_type"),
                    "size_bytes": f.get("size_bytes"),
                    "created_at": now,
                }
            )
        if file_rows:
            self._rest.upsert("EFAIX_generation_job_files", file_rows, conflict="job_queue_id,bucket,object_key")

    def count_active_generation_jobs(self, *, owner_id: str, limit: int = 50) -> int:
        oid = str(owner_id or "").strip()
        if not oid:
            return 0
        rows = self._rest.select_where(
            "EFAIX_generation_jobs",
            filters={"owner_id": f"eq.{oid}", "status": "in.(queued,running)"},
            columns="id",
            limit=max(1, min(200, int(limit))),
            order="created_at.desc",
        )
        return len(rows or [])

    def list_generation_job_files_for_job(self, *, job_id: str) -> List[Dict[str, Any]]:
        jid = str(job_id or "").strip()
        if not jid:
            return []
        jobs = self._rest.select_where(
            "EFAIX_generation_jobs",
            filters={"job_id": f"eq.{jid}"},
            columns="id,created_at",
            limit=5,
            order="created_at.desc",
        )
        if not jobs:
            return []
        queue_id = str(jobs[0].get("id") or "").strip()
        if not queue_id:
            return []
        return self.list_generation_job_files(queue_id)

    def list_generation_job_files_for_test(self, *, test_id: str) -> List[Dict[str, Any]]:
        tid = str(test_id or "").strip()
        if not tid:
            return []
        jobs = self._rest.select_where(
            "EFAIX_generation_jobs",
            filters={"test_id": f"eq.{tid}"},
            columns="id,created_at",
            limit=5,
            order="created_at.desc",
        )
        if not jobs:
            return []
        queue_id = str(jobs[0].get("id") or "").strip()
        if not queue_id:
            return []
        return self.list_generation_job_files(queue_id)

    def claim_generation_job(self, *, worker_id: str) -> Optional[Dict[str, Any]]:
        wid = str(worker_id or "").strip() or "worker"
        try:
            rows = self._rest.rpc("EFAIX_claim_generation_job", json_body={"p_worker_id": wid})
            if isinstance(rows, list) and rows:
                return rows[0]
        except Exception:
            pass

    # ========================================================================
    # COURSES
    # ========================================================================

    def list_courses(self, user_id: str) -> List[Dict[str, Any]]:
        """List all courses for a user."""
        try:
            resp = self._rest._request(
                "GET",
                "EFAIX_courses",
                params={
                    "user_id": f"eq.{user_id}",
                    "order": "created_at.desc",
                    "select": "*",
                },
            )
            resp.raise_for_status()
            rows = resp.json()
            return [
                {
                    "id": row["id"],
                    "name": row["name"],
                    "userId": row["user_id"],
                    "createdAt": row["created_at"],
                    "updatedAt": row.get("updated_at"),
                }
                for row in rows
            ]
        except requests.exceptions.HTTPError as e:
            status_code = e.response.status_code if e.response else 0
            self._log.error(f"Failed to list courses (HTTP {status_code}): {e}", exc_info=True)
            # Check for common RLS/permission issues
            if status_code == 401 or status_code == 403:
                self._log.error(
                    "Database access denied. This usually means:\n"
                    "1. The EFAIX_courses table doesn't have proper Row Level Security (RLS) configured\n"
                    "2. The SUPABASE_SERVICE_ROLE_KEY may be incorrect\n"
                    "Solution: Run backend/supabase/RLS.sql on your Supabase instance"
                )
            elif status_code == 404:
                self._log.error(
                    "Table 'EFAIX_courses' not found. Run backend/supabase/schema.sql"
                )
            return []
        except Exception as e:
            self._log.error(f"Failed to list courses: {e}", exc_info=True)
            return []

    def create_course(self, user_id: str, name: str) -> Dict[str, Any]:
        """Create a new course."""
        try:
            resp = self._rest._request(
                "POST",
                "EFAIX_courses",
                json_body={"user_id": user_id, "name": name},
                prefer="return=representation",
            )
            resp.raise_for_status()
            rows = resp.json()
            if not rows:
                raise RuntimeError("No course returned after creation")
            row = rows[0]
            return {
                "id": row["id"],
                "name": row["name"],
                "userId": row["user_id"],
                "createdAt": row["created_at"],
                "updatedAt": row.get("updated_at"),
            }
        except requests.exceptions.HTTPError as e:
            status_code = e.response.status_code if e.response else 0
            self._log.error(f"Failed to create course (HTTP {status_code}): {e}", exc_info=True)
            # Check for common RLS/permission issues
            if status_code == 401 or status_code == 403:
                self._log.error(
                    "Database access denied. This usually means:\n"
                    "1. The EFAIX_courses table doesn't have proper Row Level Security (RLS) configured\n"
                    "2. The SUPABASE_SERVICE_ROLE_KEY may be incorrect\n"
                    "Solution: Run backend/supabase/RLS.sql on your Supabase instance"
                )
                raise RuntimeError(
                    "Course creation failed due to database permissions. "
                    "Please contact your administrator to configure Row Level Security."
                ) from e
            elif status_code == 404:
                self._log.error(
                    "Table 'EFAIX_courses' not found. Run backend/supabase/schema.sql"
                )
                raise RuntimeError(
                    "Courses feature not available. Please contact your administrator to run database migrations."
                ) from e
            raise
        except Exception as e:
            self._log.error(f"Failed to create course: {e}", exc_info=True)
            raise

    def update_course(self, course_id: str, user_id: str, name: str) -> Dict[str, Any]:
        """Update a course name."""
        try:
            resp = self._rest._request(
                "PATCH",
                "EFAIX_courses",
                params={"id": f"eq.{course_id}", "user_id": f"eq.{user_id}"},
                json_body={"name": name},
                prefer="return=representation",
            )
            resp.raise_for_status()
            rows = resp.json()
            if not rows:
                raise RuntimeError("Course not found or not authorized")
            row = rows[0]
            return {
                "id": row["id"],
                "name": row["name"],
                "userId": row["user_id"],
                "createdAt": row["created_at"],
                "updatedAt": row.get("updated_at"),
            }
        except Exception as e:
            self._log.error(f"Failed to update course: {e}", exc_info=True)
            raise

    def delete_course(self, course_id: str, user_id: str) -> None:
        """Delete a course. Tests with this course_id will have course_id set to null."""
        try:
            resp = self._rest._request(
                "DELETE",
                "EFAIX_courses",
                params={"id": f"eq.{course_id}", "user_id": f"eq.{user_id}"},
            )
            resp.raise_for_status()
        except Exception as e:
            self._log.error(f"Failed to delete course: {e}", exc_info=True)
            raise

    def list_user_tests(self, user_id: str) -> List[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return []
        try:
            owner_name = ""
            try:
                owner_rows = self._rest.select_where(
                    "EFAIX_users",
                    filters={"id": f"eq.{uid}"},
                    columns="full_name,email",
                    limit=1,
                )
                if owner_rows:
                    row = owner_rows[0]
                    owner_name = str(row.get("full_name") or row.get("email") or "").strip()
            except Exception:
                owner_name = ""

            rows: List[Dict[str, Any]] = []
            offset = 0
            page_size = 500
            while True:
                page = self._rest.select_where(
                    "EFAIX_tests",
                    filters={"owner_id": f"eq.{uid}"},
                    order="created_at.desc",
                    columns="*",
                    limit=page_size,
                    offset=offset,
                )
                if not page:
                    break
                rows.extend(page)
                if len(page) < page_size:
                    break
                offset += page_size

            result: List[Dict[str, Any]] = []
            for t in rows:
                payload: Dict[str, Any] = {
                    "id": t.get("id"),
                    "jobId": t.get("job_id"),
                    "title": t.get("title") or "Untitled Test",
                    "kind": t.get("kind") or "practice",
                    "status": t.get("status") or "processing",
                    "questionLimit": t.get("question_limit") or 10,
                    "durationMinutes": t.get("duration_minutes"),
                    "questionType": t.get("question_type") or "mcq",
                    "mcqRatio": t.get("mcq_ratio"),
                    "createdAt": t.get("created_at") or "",
                    "ownerId": t.get("owner_id"),
                    "courseId": t.get("course_id"),
                    "comment": t.get("comment") or "",
                    "model": t.get("model") or "",
                    "quizLanguage": t.get("quiz_language"),
                    "quality": {"quality_score": t.get("quality_score")} if t.get("quality_score") is not None else None,
                    "error": t.get("error"),
                    "last_log": t.get("last_log"),
                    "paths": (
                        {"quiz_pdf": t.get("quiz_pdf_path"), "quiz_json": t.get("quiz_json_path")}
                        if (t.get("quiz_pdf_path") or t.get("quiz_json_path"))
                        else None
                    ),
                    "quizPdfPath": t.get("quiz_pdf_path"),
                    "quizJsonPath": t.get("quiz_json_path"),
                    "review": (
                        {"notes": t.get("review_notes"), "attempts": t.get("review_attempts")}
                        if (t.get("review_notes") or t.get("review_attempts") is not None)
                        else None
                    ),
                    "pipeline": {"language": t.get("pipeline_language")} if t.get("pipeline_language") else None,
                }
                if owner_name:
                    payload["ownerName"] = owner_name
                result.append(payload)
            return result
        except Exception:
            logging.getLogger("EFAIX").error("Failed to list user tests", exc_info=True)
            return []

    def list_course_quizzes(self, course_id: str, user_id: str) -> List[Dict[str, Any]]:
        """List all quizzes in a course."""
        try:
            resp = self._rest._request(
                "GET",
                "EFAIX_tests",
                params={
                    "course_id": f"eq.{course_id}",
                    "owner_id": f"eq.{user_id}",
                    "order": "created_at.desc",
                    "select": "*",
                },
            )
            resp.raise_for_status()
            rows = resp.json()
            
            # Convert rows to the same format as load() produces
            result = []
            for t in rows:
                result.append({
                    "id": t.get("id"),
                    "jobId": t.get("job_id"),
                    "title": t.get("title") or "Untitled Test",
                    "kind": t.get("kind") or "practice",
                    "status": t.get("status") or "processing",
                    "questionLimit": t.get("question_limit") or 10,
                    "durationMinutes": t.get("duration_minutes"),
                    "questionType": t.get("question_type") or "mcq",
                    "mcqRatio": t.get("mcq_ratio"),
                    "createdAt": t.get("created_at") or "",
                    "ownerId": t.get("owner_id"),
                    "courseId": t.get("course_id"),
                    "comment": t.get("comment") or "",
                    "model": t.get("model") or "",
                    "quizLanguage": t.get("quiz_language"),
                    "quality": {"quality_score": t.get("quality_score")} if t.get("quality_score") is not None else None,
                    "error": t.get("error"),
                    "last_log": t.get("last_log"),
                    "quizPdfPath": t.get("quiz_pdf_path"),
                    "quizJsonPath": t.get("quiz_json_path"),
                })
            return result
        except Exception as e:
            self._log.error(f"Failed to list course quizzes: {e}", exc_info=True)
            return []

        # Fallback (single-worker safe): select then conditional patch.
        rows = self._rest.select_where(
            "EFAIX_generation_jobs",
            filters={"status": "eq.queued"},
            columns="*",
            limit=1,
            order="created_at.asc",
        )
        if not rows:
            return None
        job = rows[0]
        jid = str(job.get("id") or "")
        if not jid:
            return None
        try:
            self._rest.patch_where(
                "EFAIX_generation_jobs",
                {"id": f"eq.{jid}", "status": "eq.queued"},
                {"status": "running", "worker_id": wid, "claimed_at": _now_ts(), "updated_at": _now_ts(), "attempts": int(job.get("attempts") or 0) + 1},
            )
        except Exception:
            return None
        job["status"] = "running"
        job["worker_id"] = wid
        return job

    def list_generation_job_files(self, queue_id: str) -> List[Dict[str, Any]]:
        qid = str(queue_id or "").strip()
        if not qid:
            return []
        return self._rest.select_where(
            "EFAIX_generation_job_files",
            filters={"job_queue_id": f"eq.{qid}"},
            columns="bucket,object_key,filename,content_type,size_bytes,created_at",
            limit=200,
            order="created_at.asc",
        )

    def update_generation_job(self, queue_id: str, patch: Dict[str, Any]) -> None:
        qid = str(queue_id or "").strip()
        if not qid or not isinstance(patch, dict) or not patch:
            return
        patch = dict(patch)
        patch.setdefault("updated_at", _now_ts())
        self._rest.patch_where("EFAIX_generation_jobs", {"id": f"eq.{qid}"}, patch)

    def audit(self, *, actor: Optional[str], action: str, details: Optional[Dict[str, Any]] = None) -> None:
        details_text = json.dumps(details or {}, ensure_ascii=False)
        row = {"id": new_id("aud"), "ts": _now_ts(), "actor_id": actor, "action": action, "details_text": details_text}
        # Audit logs are append-only, so use insert instead of upsert
        # Make audit resilient - don't fail the request if audit logging fails
        try:
            self._rest.insert("EFAIX_audit", [row])
        except Exception as e:
            # Log the error but don't raise - audit failures shouldn't break the app
            logging.getLogger("EFAIX.store").warning(f"Failed to write audit log: {e}", exc_info=True)
        # Keep cache in sync if present.
        with self._lock:
            if self._cache is not None:
                self._cache.setdefault("audit", [])
                self._cache["audit"].insert(0, {"id": row["id"], "ts": row["ts"], "actor_id": actor, "action": action, "details": details or {}})
