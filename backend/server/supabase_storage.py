from __future__ import annotations

import os
from dataclasses import dataclass
import threading
from typing import Optional, Tuple

import requests


@dataclass(frozen=True)
class SupabaseStorageConfig:
    url: str
    service_role_key: str
    bucket: str


class SupabaseStorageError(RuntimeError):
    pass


def sb_uri(bucket: str, key: str) -> str:
    return f"sb://{bucket}/{key.lstrip('/')}"


def parse_sb_uri(value: str) -> Tuple[str, str]:
    raw = str(value or "").strip()
    if not raw.startswith("sb://"):
        raise ValueError("Not an sb:// URI")
    rest = raw[len("sb://") :]
    bucket, _, key = rest.partition("/")
    if not bucket or not key:
        raise ValueError("Invalid sb:// URI")
    return bucket, key


class SupabaseStorageClient:
    def __init__(self, cfg: SupabaseStorageConfig):
        self._cfg = cfg
        self._base = cfg.url.rstrip("/") + "/storage/v1"
        self._bucket_ready = False
        self._bucket_lock = threading.Lock()

    @classmethod
    def from_env(cls) -> Optional["SupabaseStorageClient"]:
        url = str(os.environ.get("SUPABASE_URL") or "").strip()
        service_key = str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        bucket = str(os.environ.get("EVAL_STORAGE_BUCKET") or "Eval-artifacts").strip()
        if not url or not service_key or not bucket:
            return None
        return cls(SupabaseStorageConfig(url=url, service_role_key=service_key, bucket=bucket))

    def _headers(self, *, content_type: Optional[str] = None, upsert: bool = False) -> dict:
        headers = {
            "apikey": self._cfg.service_role_key,
            "authorization": f"Bearer {self._cfg.service_role_key}",
        }
        if content_type:
            headers["content-type"] = content_type
        if upsert:
            headers["x-upsert"] = "true"
        return headers

    def _bucket_url(self, bucket: str) -> str:
        return f"{self._base}/bucket/{bucket}"

    def _is_bucket_not_found(self, resp: requests.Response) -> bool:
        # Supabase sometimes returns:
        # - 404 for missing buckets
        # - 400 with a JSON body containing statusCode=404 and message "Bucket not found"
        if resp.status_code == 404:
            return True
        if resp.status_code != 400:
            return False
        text = (resp.text or "")[:400]
        return "Bucket not found" in text

    def ensure_bucket(self) -> None:
        """
        Ensure the configured bucket exists.

        We use the service role key, so this can self-heal new deployments where the bucket
        hasn't been created yet. This prevents quiz generation uploads from failing with
        "Bucket not found" on Render.
        """
        if self._bucket_ready:
            return

        with self._bucket_lock:
            if self._bucket_ready:
                return

            bucket = self._cfg.bucket
            check = requests.get(self._bucket_url(bucket), headers=self._headers(), timeout=30)

            if check.status_code < 300:
                self._bucket_ready = True
                return

            if self._is_bucket_not_found(check):
                create_url = f"{self._base}/bucket"
                payload = {
                    "id": bucket,
                    "name": bucket,
                    "public": False,
                }
                created = requests.post(
                    create_url,
                    headers=self._headers(content_type="application/json"),
                    json=payload,
                    timeout=30,
                )
                # 409 (already exists) is OK, as are 2xx responses.
                if created.status_code >= 300 and created.status_code != 409:
                    raise SupabaseStorageError(
                        f"Supabase bucket create failed for {bucket}: {created.status_code} {created.text[:400]}"
                    )
                self._bucket_ready = True
                return

            raise SupabaseStorageError(
                f"Supabase bucket check failed for {bucket}: {check.status_code} {check.text[:400]}"
            )

    def upload_bytes(self, *, key: str, data: bytes, content_type: str) -> str:
        # Ensure the bucket exists before trying to upload.
        self.ensure_bucket()
        bucket = self._cfg.bucket
        url = f"{self._base}/object/{bucket}/{key.lstrip('/')}"
        resp = requests.post(url, headers=self._headers(content_type=content_type, upsert=True), data=data, timeout=60)
        if resp.status_code >= 300:
            # Self-heal if the bucket was deleted or never created.
            if self._is_bucket_not_found(resp):
                self._bucket_ready = False
                self.ensure_bucket()
                resp = requests.post(
                    url,
                    headers=self._headers(content_type=content_type, upsert=True),
                    data=data,
                    timeout=60,
                )
            if resp.status_code >= 300:
                raise SupabaseStorageError(f"Supabase upload failed: {resp.status_code} {resp.text[:400]}")
        return sb_uri(bucket, key)

    def download_bytes(self, *, bucket: str, key: str) -> bytes:
        url = f"{self._base}/object/{bucket}/{key.lstrip('/')}"
        resp = requests.get(url, headers=self._headers(), timeout=60)
        if resp.status_code >= 300:
            raise SupabaseStorageError(f"Supabase download failed: {resp.status_code} {resp.text[:400]}")
        return resp.content

    def delete(self, *, bucket: str, key: str) -> None:
        url = f"{self._base}/object/{bucket}/{key.lstrip('/')}"
        resp = requests.delete(url, headers=self._headers(), timeout=30)
        if resp.status_code == 404:
            return
        if resp.status_code >= 300:
            raise SupabaseStorageError(f"Supabase delete failed: {resp.status_code} {resp.text[:400]}")

    def create_signed_url(self, *, bucket: str, key: str, expires_in: int = 3600) -> str:
        """
        Create a signed URL for a private object.

        Supabase API: POST /storage/v1/object/sign/{bucket}/{path}
        Body: {"expiresIn": <seconds>}
        """
        expires = max(60, int(expires_in or 3600))
        url = f"{self._base}/object/sign/{bucket}/{key.lstrip('/')}"
        resp = requests.post(url, headers=self._headers(content_type="application/json"), json={"expiresIn": expires}, timeout=30)
        if resp.status_code >= 300:
            raise SupabaseStorageError(f"Supabase signed URL failed: {resp.status_code} {resp.text[:400]}")
        data = resp.json() if resp.content else {}
        signed = str(data.get("signedURL") or data.get("signedUrl") or "").strip()
        if not signed:
            raise SupabaseStorageError("Supabase signed URL response missing signedURL")
        if signed.startswith("http"):
            return signed
        # Supabase may return either an absolute path starting with:
        # - "/storage/v1/..." (newer) or
        # - "/object/..." (older / inconsistent depending on endpoint)
        base = self._cfg.url.rstrip("/")
        if signed.startswith("/storage/v1/"):
            return base + signed
        if signed.startswith("/object/"):
            return self._base + signed
        if signed.startswith("/"):
            return base + signed
        return base + "/" + signed
