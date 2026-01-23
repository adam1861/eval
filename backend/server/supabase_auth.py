from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import requests


@dataclass(frozen=True)
class SupabaseAuthConfig:
    url: str
    publishable_key: str
    service_role_key: Optional[str] = None


class SupabaseAuthError(RuntimeError):
    pass


class SupabaseAuthClient:
    def __init__(self, cfg: SupabaseAuthConfig):
        self._cfg = cfg
        self._base = cfg.url.rstrip("/") + "/auth/v1"

    @classmethod
    def from_env(cls) -> Optional["SupabaseAuthClient"]:
        url = str(os.environ.get("SUPABASE_URL") or "").strip()
        publishable = str(os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "").strip()
        service = str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip() or None
        if not url or not publishable:
            return None
        return cls(SupabaseAuthConfig(url=url, publishable_key=publishable, service_role_key=service))

    def _headers_user(self, *, access_token: Optional[str] = None) -> Dict[str, str]:
        token = access_token or ""
        headers = {
            "apikey": self._cfg.publishable_key,
            "content-type": "application/json",
            "accept": "application/json",
        }
        if token:
            headers["authorization"] = f"Bearer {token}"
        return headers

    def _headers_admin(self) -> Dict[str, str]:
        if not self._cfg.service_role_key:
            raise SupabaseAuthError("SUPABASE_SERVICE_ROLE_KEY is required for admin user management endpoints")
        token = self._cfg.service_role_key
        return {
            "apikey": token,
            "authorization": f"Bearer {token}",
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
        access_token: Optional[str] = None,
        admin: bool = False,
    ) -> requests.Response:
        url = f"{self._base}/{path.lstrip('/')}"
        resp = requests.request(
            method,
            url,
            headers=(self._headers_admin() if admin else self._headers_user(access_token=access_token)),
            params=params,
            json=json_body,
            timeout=30,
        )
        return resp

    def sign_up(self, *, email: str, password: str, metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        resp = self._request(
            "POST",
            "signup",
            json_body={"email": email, "password": password, "data": metadata or {}},
        )
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase signup failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def sign_in_with_password(self, *, email: str, password: str) -> Dict[str, Any]:
        resp = self._request(
            "POST",
            "token",
            params={"grant_type": "password"},
            json_body={"email": email, "password": password},
        )
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase login failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def exchange_code_for_session(self, *, code: str, code_verifier: str) -> Dict[str, Any]:
        resp = self._request(
            "POST",
            "token",
            params={"grant_type": "pkce"},
            json_body={"auth_code": code, "code_verifier": code_verifier},
        )
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase code exchange failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def get_user(self, *, access_token: str) -> Dict[str, Any]:
        resp = self._request("GET", "user", access_token=access_token)
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase get user failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def update_user(self, *, access_token: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        resp = self._request("PUT", "user", access_token=access_token, json_body=updates)
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase update user failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def sign_out(self, *, access_token: str) -> None:
        resp = self._request("POST", "logout", access_token=access_token)
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase logout failed: {resp.status_code} {resp.text[:400]}")

    def admin_create_user(
        self,
        *,
        email: str,
        password: str,
        email_confirm: bool = True,
        user_metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        resp = self._request(
            "POST",
            "admin/users",
            json_body={
                "email": email,
                "password": password,
                "email_confirm": bool(email_confirm),
                "user_metadata": user_metadata or {},
            },
            admin=True,
        )
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase admin create user failed: {resp.status_code} {resp.text[:400]}")
        return resp.json() if resp.text.strip() else {}

    def admin_delete_user(self, *, user_id: str) -> None:
        resp = self._request("DELETE", f"admin/users/{user_id}", admin=True)
        if resp.status_code == 404:
            return
        if resp.status_code >= 300:
            raise SupabaseAuthError(f"Supabase admin delete user failed: {resp.status_code} {resp.text[:400]}")

    def oauth_authorize_url(self, *, provider: str, redirect_to: str, response_type: str = "token") -> str:
        params = {
            "provider": provider,
            "redirect_to": redirect_to,
            "response_type": response_type,
        }
        return f"{self._base}/authorize?{urlencode(params)}"

    def authorize_url(self, params: Dict[str, str]) -> str:
        return f"{self._base}/authorize?{urlencode(params)}"

    @staticmethod
    def new_code_verifier() -> str:
        # RFC 7636 allows 43-128 chars; urlsafe gives us a good charset.
        return secrets.token_urlsafe(64)[:96]
