from __future__ import annotations

import json
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def iso_utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    # IDs are stored as native UUIDs in Supabase (see backend/supabase/schema.sql).
    # Keep the prefix parameter for backwards compatibility with existing call sites.
    return str(uuid.uuid4())


@dataclass(frozen=True)
class RuntimePaths:
    runtime_dir: Path
    store_path: Path
    jobs_dir: Path


def default_paths() -> RuntimePaths:
    backend_dir = Path(__file__).resolve().parents[1]
    runtime_dir = backend_dir / "runtime"
    return RuntimePaths(
        runtime_dir=runtime_dir,
        store_path=runtime_dir / "store.json",
        jobs_dir=runtime_dir / "jobs",
    )


class JsonStore:
    def __init__(self, paths: RuntimePaths):
        self._paths = paths
        # Re-entrant because update() calls load(), which also needs the lock.
        self._lock = threading.RLock()
        self._cache: Optional[Dict[str, Any]] = None

        self._paths.runtime_dir.mkdir(parents=True, exist_ok=True)
        self._paths.jobs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def jobs_dir(self) -> Path:
        return self._paths.jobs_dir

    def _seed(self) -> Dict[str, Any]:
        admin_id = new_id("usr")
        teacher_id = new_id("usr")
        student_id = new_id("usr")
        class_id = new_id("cls")
        school_id = new_id("sch")
        now = iso_utc_now()
        return {
            "version": 1,
            "created_at": now,
            "schools": [
                {
                    "id": school_id,
                    "name": "Default School",
                    "status": "active",
                    "createdAt": now,
                }
            ],
            "users": [
                {
                    "id": admin_id,
                    "fullName": "Admin User",
                    "email": "admin@EFAIX.local",
                    "password_hash": "",
                    "role": "admin",
                    "school": "",
                    "school_id": school_id,
                    "plan_level": "school",
                    "country": "",
                    "createdAt": now,
                    "practice_daily_count": 0,
                    "bot_daily_count": 0,
                },
                {
                    "id": teacher_id,
                    "fullName": "Teacher User",
                    "email": "teacher@EFAIX.local",
                    "password_hash": "",
                    "role": "teacher",
                    "school": "",
                    "school_id": school_id,
                    "plan_level": "school",
                    "country": "",
                    "createdAt": now,
                    "practice_daily_count": 0,
                    "bot_daily_count": 0,
                },
                {
                    "id": student_id,
                    "fullName": "Student User",
                    "email": "student@EFAIX.local",
                    "password_hash": "",
                    "role": "student",
                    "school": "",
                    "school_id": school_id,
                    "plan_level": "school",
                    "country": "",
                    "createdAt": now,
                    "practice_daily_count": 0,
                    "bot_daily_count": 0,
                    "learning_preferences": {
                        "daily_goal_minutes": 15,
                        "preferred_difficulty": "medium",
                        "focus_topics": ["Algebra"],
                    },
                },
            ],
            "sessions": [],
            "config": {
                "teacher_can_assign": True,
                "feature_flags": {"gamification": True, "reports": True},
                "admin_permissions": {
                    "can_manage_users": True,
                    "can_manage_classes": True,
                    "can_manage_tests": True,
                },
                "model_meta": {"mode": "pipeline", "updated_at": now},
                "environment": {"name": "local", "updated_at": now},
                "gamification": {
                    "enabled": True,
                    "xp_base": 10,
                    "daily_question_cap": 60,
                    "improvement_bonus_multiplier": 2,
                    "difficulty_multipliers": {"easy": 0.8, "medium": 1, "hard": 1.3},
                },
            },
            "classes": [
                {
                    "id": class_id,
                    "name": "Class A",
                    "school_id": school_id,
                    "teachers": [teacher_id],
                    "students": [student_id],
                    "createdAt": now,
                }
            ],
            "tests": [],
            "assignments": [],
            "quiz_sessions": [],
            "audit": [{"id": new_id("aud"), "ts": now, "action": "seed_store"}],
        }

    def _atomic_write(self, data: Dict[str, Any]) -> None:
        tmp = self._paths.store_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self._paths.store_path)

    def load(self) -> Dict[str, Any]:
        with self._lock:
            if self._cache is not None:
                return self._cache
            if not self._paths.store_path.exists():
                seeded = self._seed()
                self._atomic_write(seeded)
                self._cache = seeded
                return seeded
            raw = self._paths.store_path.read_text(encoding="utf-8")
            data = json.loads(raw) if raw.strip() else self._seed()
            if data.get("version") != 1:
                data = self._seed()
                self._atomic_write(data)
            # Lightweight migrations
            if "practice_sessions" in data and "quiz_sessions" not in data:
                data["quiz_sessions"] = data.pop("practice_sessions") or []
                self._atomic_write(data)
            self._cache = data
            return data

    def save(self, data: Dict[str, Any]) -> None:
        with self._lock:
            self._atomic_write(data)
            self._cache = data

    def update(self, fn) -> Dict[str, Any]:
        with self._lock:
            data = self.load()
            next_data = fn(data)
            self._atomic_write(next_data)
            self._cache = next_data
            return next_data

    def audit(self, *, actor: Optional[str], action: str, details: Optional[Dict[str, Any]] = None) -> None:
        def _apply(data: Dict[str, Any]) -> Dict[str, Any]:
            data.setdefault("audit", [])
            data["audit"].insert(
                0,
                {
                    "id": new_id("aud"),
                    "ts": iso_utc_now(),
                    "actor_id": actor,
                    "action": action,
                    "details": details or {},
                },
            )
            return data

        self.update(_apply)

    def get_user_profile(self, user_id: str) -> Optional[Dict[str, Any]]:
        uid = str(user_id or "").strip()
        if not uid:
            return None
        data = self.load()
        return next((u for u in data.get("users", []) if str(u.get("id") or "") == uid), None)


StoreLike = JsonStore  # for type hints / readability


def get_store(paths: RuntimePaths):
    """
    Select storage backend:
    - Supabase (if SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set)
    - Local JSON file store (fallback)
    """
    import os

    url = str(os.environ.get("SUPABASE_URL") or "").strip()
    key = str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if url and key:
        from server.supabase_store import SupabaseConfig, SupabaseStore

        store = SupabaseStore(paths, SupabaseConfig(url=url, service_role_key=key))
        setattr(store, "backend_kind", "supabase")
        return store
    store = JsonStore(paths)
    setattr(store, "backend_kind", "json")
    return store
