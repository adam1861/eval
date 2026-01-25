from __future__ import annotations

import hashlib
import os
from pathlib import Path
from typing import Optional

from pipeline.config import CACHE_ENV_FLAG


def cache_enabled(env: dict) -> bool:
    value = (env or {}).get(CACHE_ENV_FLAG, "")
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def cache_dir(env: Optional[dict]) -> Optional[str]:
    value = (env or {}).get("EFAIX_PIPELINE_CACHE_DIR", "")
    value = str(value).strip()
    return value or None


def _remote_cache_enabled(env: Optional[dict]) -> bool:
    value = str((env or {}).get("EFAIX_PIPELINE_REMOTE_CACHE") or "").strip().lower()
    if not value:
        return bool(str(os.environ.get("SUPABASE_URL") or "").strip()) and bool(
            str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        )
    return value in {"1", "true", "yes", "on"}


def _remote_cache_upload_enabled(env: Optional[dict]) -> bool:
    value = str((env or {}).get("EFAIX_PIPELINE_REMOTE_CACHE_UPLOAD") or "").strip().lower()
    if not value:
        return True
    return value in {"1", "true", "yes", "on"}


def _remote_cache_prefix(env: Optional[dict]) -> str:
    value = str((env or {}).get("EFAIX_PIPELINE_REMOTE_CACHE_PREFIX") or "").strip().strip("/")
    return value or "pipeline_cache"


def _storage_bucket(env: Optional[dict]) -> str:
    return str((env or {}).get("EFAIX_STORAGE_BUCKET") or os.environ.get("EFAIX_STORAGE_BUCKET") or "EFAIX-artifacts").strip()


def _remote_client():
    try:
        from server.supabase_storage import SupabaseStorageClient  # type: ignore
    except Exception:
        return None
    return SupabaseStorageClient.from_env()


def _content_type_for_suffix(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".json":
        return "application/json"
    if ext in {".txt", ".md"}:
        return "text/plain"
    return "application/octet-stream"


def hash_bytes(*parts: bytes) -> str:
    hasher = hashlib.sha256()
    for part in parts:
        hasher.update(part)
    return hasher.hexdigest()


def cache_path(job_dir: str, step: str, key: str, suffix: str, *, env: Optional[dict] = None) -> Path:
    root_value = cache_dir(env)
    root = Path(root_value) if root_value else (Path(job_dir) / ".cache")
    root.mkdir(parents=True, exist_ok=True)
    return root / f"{step}_{key}{suffix}"


def read_cached(path: Path, *, env: Optional[dict] = None) -> Optional[bytes]:
    if path.exists():
        return path.read_bytes()

    if not _remote_cache_enabled(env):
        return None

    client = _remote_client()
    if client is None:
        return None

    prefix = _remote_cache_prefix(env)
    key = f"{prefix}/{path.name}"
    try:
        data = client.download_bytes(bucket=_storage_bucket(env), key=key)
    except Exception:
        return None

    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    except Exception:
        pass
    return data


def write_cached(path: Path, payload: bytes, *, env: Optional[dict] = None) -> None:
    path.write_bytes(payload)

    if not env:
        return
    if not _remote_cache_enabled(env) or not _remote_cache_upload_enabled(env):
        return
    # Skip uploading large artifacts by default; they can dominate wall-clock time.
    try:
        raw_max = str((env or {}).get("EFAIX_PIPELINE_REMOTE_CACHE_MAX_BYTES") or "").strip()
        max_bytes = int(float(raw_max)) if raw_max else 0
    except Exception:
        max_bytes = 0
    if max_bytes > 0 and len(payload) > max_bytes:
        return

    client = _remote_client()
    if client is None:
        return

    prefix = _remote_cache_prefix(env)
    key = f"{prefix}/{path.name}"
    try:
        client.upload_bytes(key=key, data=payload, content_type=_content_type_for_suffix(path))
    except Exception:
        return
