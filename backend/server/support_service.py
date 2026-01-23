"""
Support ticket management service for EFAIX.

This module provides functionality for:
- Creating and managing support tickets
- Uploading screenshots for support tickets
- Superadmin ticket management dashboard
- AI-powered chatbot support
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from server.storage import iso_utc_now, new_id
from server.supabase_store import SupabaseRest
from server.supabase_storage import SupabaseStorageClient, parse_sb_uri

logger = logging.getLogger("EFAIX.support")


class SupportTicketService:
    """Service for managing support tickets with Supabase backend."""
    
    def __init__(self, supabase: SupabaseRest, storage_client: Optional[SupabaseStorageClient] = None):
        self.supabase = supabase
        self.storage_client = storage_client
        self.rate_limits: Dict[str, List[float]] = {}
        self.rate_limit_window = 3600  # 1 hour (kept for backward compatibility)
        self._cached_limit: Optional[int] = None
        self._cached_period: Optional[str] = None
        self._cache_time: float = 0
        self._cache_ttl = 60  # Cache config for 60 seconds
    
    def _require_superadmin(self, user_role: str) -> None:
        """Check if user is a superadmin, raise HTTPException if not."""
        if user_role != "superadmin":
            raise HTTPException(status_code=403, detail="Superadmin only")
    
    def _resolve_screenshot_url(self, screenshot_url: Optional[str]) -> Optional[str]:
        """
        Resolve a screenshot storage reference to a signed URL.
        
        Args:
            screenshot_url: Storage bucket reference (e.g., sb://support-screenshots/path)
        
        Returns:
            Signed URL for viewing the screenshot, or None if no screenshot or error
        """
        if not screenshot_url or not self.storage_client:
            return screenshot_url
        
        # Check if it's a storage bucket reference
        if not screenshot_url.startswith("sb://"):
            return screenshot_url
        
        try:
            # Parse the bucket reference
            bucket, key = parse_sb_uri(screenshot_url)
            
            # Create a signed URL (valid for 1 hour)
            signed_url = self.storage_client.create_signed_url(
                bucket=bucket,
                key=key,
                expires_in=3600
            )
            
            return signed_url
        except Exception as e:
            logger.warning("Failed to resolve screenshot URL %s: %s", screenshot_url, e)
            return None
    
    def _resolve_ticket_screenshot(self, ticket: Dict[str, Any]) -> Dict[str, Any]:
        """
        Resolve screenshot URL in a ticket dict (modifies in place and returns).
        
        Args:
            ticket: Ticket dictionary
        
        Returns:
            Modified ticket dictionary with resolved screenshot URL
        """
        if "screenshot_url" in ticket and ticket["screenshot_url"]:
            original_url = ticket["screenshot_url"]
            resolved = self._resolve_screenshot_url(original_url)
            # Update to resolved URL if successful, otherwise keep original or set to None
            if resolved:
                ticket["screenshot_url"] = resolved
            elif resolved is None:
                # Resolution failed, keep original URL as fallback
                # This allows the frontend to potentially display an error or placeholder
                logger.debug("Keeping original screenshot URL after resolution failure: %s", original_url)
        return ticket
    
    def _fetch_config_from_db(self) -> Optional[Dict[str, Any]]:
        """Fetch config from database, returns None on error."""
        try:
            config = self.supabase.select_where(
                "EFAIX_config",
                filters={"id": "eq.1"},
                limit=1
            )
            if config and isinstance(config, list) and len(config) > 0:
                return config[0]
        except Exception as e:
            logger.warning("Failed to fetch config from database: %s", e)
        return None
    
    def get_rate_limit_max(self) -> int:
        """Get the maximum tickets per window from config, with caching."""
        now = time.time()
        
        # Return cached value if still valid
        if self._cached_limit is not None and (now - self._cache_time) < self._cache_ttl:
            return self._cached_limit
        
        # Fetch from database
        config = self._fetch_config_from_db()
        if config:
            limit = config.get("support_ticket_limit", 10)
            self._cached_limit = int(limit) if limit is not None else 10
            # Also cache the period
            period = config.get("support_ticket_period", "daily")
            self._cached_period = str(period) if period is not None else "daily"
            self._cache_time = now
            return self._cached_limit
        
        # Fallback to default
        return 10
    
    def get_rate_limit_period(self) -> str:
        """Get the ticket renewal period from config, with caching."""
        now = time.time()
        
        # Return cached value if still valid
        if self._cached_period is not None and (now - self._cache_time) < self._cache_ttl:
            return self._cached_period
        
        # Fetch from database (this will also update cache)
        self.get_rate_limit_max()
        
        return self._cached_period or "daily"
    
    def _get_period_start(self, period: str) -> float:
        """
        Get the start timestamp for the current period.
        
        Args:
            period: 'daily', 'weekly', or 'monthly'
        
        Returns:
            Unix timestamp for start of period
        """
        from datetime import datetime, timezone, timedelta
        
        now = datetime.now(timezone.utc)
        
        if period == "daily":
            # Start of current day (midnight UTC)
            start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        elif period == "weekly":
            # Start of current week (Monday midnight UTC)
            days_since_monday = now.weekday()
            start = now.replace(hour=0, minute=0, second=0, microsecond=0)
            start = start - timedelta(days=days_since_monday)
        elif period == "monthly":
            # Start of current month (1st day midnight UTC)
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        else:
            # Default to daily
            start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        
        return start.timestamp()
    
    def _get_user_ticket_count_in_period(self, user_id: str, period_start: float) -> int:
        """
        Get the number of tickets submitted by user in current period.
        
        Args:
            user_id: User ID
            period_start: Unix timestamp for start of period
        
        Returns:
            Number of tickets submitted in current period
        """
        try:
            # Query tickets created since period start
            from datetime import datetime, timezone
            period_start_iso = datetime.fromtimestamp(period_start, tz=timezone.utc).isoformat()
            
            tickets = self.supabase.select_where(
                "EFAIX_support_tickets",
                filters={
                    "user_id": f"eq.{user_id}",
                    "created_at": f"gte.{period_start_iso}"
                }
            )
            
            if tickets and isinstance(tickets, list):
                return len(tickets)
            return 0
        except Exception as e:
            logger.error("Failed to count tickets for user %s: %s", user_id, e)
            return 0
    
    def check_rate_limit(self, user_id: str) -> bool:
        """Check if user has exceeded support ticket rate limit for current period."""
        rate_limit_max = self.get_rate_limit_max()
        period = self.get_rate_limit_period()
        period_start = self._get_period_start(period)
        
        # Get count of tickets in current period from database
        current_count = self._get_user_ticket_count_in_period(user_id, period_start)
        
        return current_count < rate_limit_max
    
    def record_submission(self, user_id: str) -> None:
        """
        Record a support ticket submission for rate limiting.
        Note: With period-based limits, we don't need to maintain in-memory state
        as we query the database directly. This method is kept for backward compatibility.
        """
        # No-op: we now query the database directly in check_rate_limit
        pass
    
    def get_rate_limit_remaining(self, user_id: str) -> int:
        """Get number of tickets user can still submit in current period."""
        rate_limit_max = self.get_rate_limit_max()
        period = self.get_rate_limit_period()
        period_start = self._get_period_start(period)
        
        # Get count of tickets in current period from database
        current_count = self._get_user_ticket_count_in_period(user_id, period_start)
        
        return max(0, rate_limit_max - current_count)
    
    def sanitize_diagnostics(self, diagnostics: Dict[str, Any], user_id: str) -> Dict[str, Any]:
        """
        Sanitize diagnostics payload to remove sensitive information.
        
        Defense in depth: even if frontend sanitizes, we do it again server-side.
        """
        if not isinstance(diagnostics, dict):
            return {}
        
        sanitized = {}
        
        # Safe fields to keep
        safe_fields = {
            "timestamp", "role", "route", "url", "appVersion", "environment",
            "browser", "device", "screenSize", "error", "lastActions", "network",
        }
        
        for key in safe_fields:
            if key in diagnostics:
                sanitized[key] = diagnostics[key]
        
        # Hash the userId
        salt = os.environ.get("EFAIX_SUPPORT_SALT")
        if not salt:
            # Don't hard-fail in production if this env var is missing; degrade gracefully.
            # This hash is only used for diagnostics correlation (not authorization).
            logger.warning("EFAIX_SUPPORT_SALT is not set; falling back to an insecure hash")
            salt = "insecure-default"
        hashed = hashlib.sha256(f"{salt}:{user_id}".encode()).hexdigest()[:16]
        sanitized["userIdHash"] = hashed
        
        # Sanitize URL - remove sensitive query params
        if "url" in sanitized and sanitized["url"]:
            url = str(sanitized["url"])
            sensitive_params = ["token", "key", "secret", "password", "auth", "session"]
            for param in sensitive_params:
                url = re.sub(rf"([?&]){param}=[^&]*", r"\1" + param + "=REDACTED", url, flags=re.IGNORECASE)
            sanitized["url"] = url
        
        # Sanitize error - truncate stack traces
        if "error" in sanitized and isinstance(sanitized["error"], dict):
            error = dict(sanitized["error"])
            if "stack" in error and isinstance(error["stack"], str):
                error["stack"] = error["stack"][:5000]
            if "message" in error:
                error["message"] = re.sub(r"Bearer [A-Za-z0-9._-]+", "Bearer [REDACTED]", str(error["message"]))
            sanitized["error"] = error
        
        # Sanitize network requests
        if "network" in sanitized and isinstance(sanitized["network"], list):
            safe_requests = []
            for req in sanitized["network"][:20]:  # Max 20 requests
                if not isinstance(req, dict):
                    continue
                safe_req = {}
                if "endpoint" in req:
                    endpoint = str(req["endpoint"])
                    endpoint = re.sub(r"Bearer [A-Za-z0-9._-]+", "Bearer [REDACTED]", endpoint)
                    safe_req["endpoint"] = endpoint
                if "method" in req:
                    safe_req["method"] = str(req["method"])[:10]
                if "status" in req:
                    safe_req["status"] = req["status"]
                if "duration" in req:
                    safe_req["duration"] = req["duration"]
                if "error" in req:
                    safe_req["error"] = str(req["error"])[:200]
                safe_requests.append(safe_req)
            sanitized["network"] = safe_requests
        
        return sanitized
    
    def create_ticket(
        self,
        user_id: str,
        user_role: str,
        category: str,
        severity: str,
        summary: str,
        steps: str = "",
        expected: str = "",
        actual: str = "",
        details: str = "",
        diagnostics: Optional[Dict[str, Any]] = None,
        screenshot_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Create a new support ticket.
        
        Args:
            user_id: User ID creating the ticket
            user_role: User role
            category: Ticket category
            severity: Ticket severity (low/medium/high)
            summary: Short summary of the issue
            steps: Steps to reproduce (optional)
            expected: Expected behavior (optional)
            actual: Actual behavior (optional)
            details: Additional details (optional)
            diagnostics: Diagnostic information (optional)
            screenshot_url: URL to screenshot (optional)
        
        Returns:
            Created ticket data
        """
        # Validate required fields
        summary = str(summary or "").strip()
        if not summary:
            raise HTTPException(status_code=400, detail="Summary is required")
        if len(summary) > 500:
            raise HTTPException(status_code=400, detail="Summary too long (max 500 characters)")
        
        # Validate category
        valid_categories = {"bug", "account", "quiz_generation", "payments", "usability", "other"}
        category_map = {
            "bug": "bug",
            "account": "account",
            "quiz generation": "quiz_generation",
            "quiz_generation": "quiz_generation",
            "payments": "payments",
            "billing": "payments",
            "billing & payments": "payments",
            "usability": "usability",
            "ux": "usability",
            "other": "other",
        }
        
        category_normalized = category.lower().strip()
        category = category_map.get(category_normalized, "other")
        
        # Validate severity
        valid_severities = {"low", "medium", "high"}
        severity = str(severity or "medium").strip().lower()
        if severity not in valid_severities:
            severity = "medium"
        
        # Check rate limit
        if not self.check_rate_limit(user_id):
            raise HTTPException(
                status_code=429,
                detail="Too many support tickets. Please wait before submitting another."
            )
        
        # Sanitize diagnostics
        sanitized_diagnostics = self.sanitize_diagnostics(diagnostics or {}, user_id)
        
        # Create ticket
        ticket_id = new_id("tkt")
        ticket_data = {
            "id": ticket_id,
            "user_id": user_id,
            "category": category,
            "severity": severity,
            "status": "open",
            "summary": summary[:500],
            "steps": str(steps or "")[:2000],
            "expected_behavior": str(expected or "")[:1000],
            "actual_behavior": str(actual or "")[:1000],
            "additional_details": str(details or "")[:2000],
            "diagnostics": sanitized_diagnostics,
            "screenshot_url": screenshot_url,
            "created_at": iso_utc_now(),
            "updated_at": iso_utc_now(),
        }
        
        # Insert into database
        try:
            result = self.supabase.insert("EFAIX_support_tickets", [ticket_data])
            if not result:
                raise HTTPException(status_code=500, detail="Failed to create ticket")
            
            # Record rate limit
            self.record_submission(user_id)
            
            logger.info(
                "Support ticket created: id=%s category=%s severity=%s user=%s",
                ticket_id, category, severity, user_id
            )
            
            return result[0] if isinstance(result, list) else result
            
        except Exception as e:
            logger.error("Failed to create support ticket: %s", e)
            raise HTTPException(status_code=500, detail=f"Failed to create ticket: {str(e)}")
    
    def get_ticket(self, ticket_id: str, user_id: str, user_role: str) -> Optional[Dict[str, Any]]:
        """
        Get a specific ticket.
        
        Args:
            ticket_id: Ticket ID
            user_id: User ID requesting the ticket
            user_role: User role
        
        Returns:
            Ticket data or None if not found or not authorized
        """
        try:
            # Superadmins can view all tickets, users can only view their own
            if user_role == "superadmin":
                tickets = self.supabase.select_where(
                    "EFAIX_support_tickets",
                    filters={"id": f"eq.{ticket_id}"},
                    limit=1
                )
            else:
                tickets = self.supabase.select_where(
                    "EFAIX_support_tickets",
                    filters={"id": f"eq.{ticket_id}", "user_id": f"eq.{user_id}"},
                    limit=1
                )
            
            if not tickets:
                return None
            
            ticket = tickets[0] if isinstance(tickets, list) else tickets
            
            # Resolve screenshot URL for superadmins
            if user_role == "superadmin":
                ticket = self._resolve_ticket_screenshot(ticket)
            
            return ticket
            
        except Exception as e:
            logger.error("Failed to get ticket %s: %s", ticket_id, e)
            return None
    
    def list_tickets(
        self,
        user_id: str,
        user_role: str,
        status: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """
        List tickets for a user or all tickets for superadmin.
        
        Args:
            user_id: User ID
            user_role: User role
            status: Filter by status (optional)
            limit: Maximum number of tickets to return
            offset: Pagination offset
        
        Returns:
            List of tickets
        """
        try:
            filters = {}
            
            # Superadmins see all tickets, regular users see only their own
            if user_role != "superadmin":
                filters["user_id"] = f"eq.{user_id}"
            
            if status:
                filters["status"] = f"eq.{status}"
            
            tickets = self.supabase.select_where(
                "EFAIX_support_tickets",
                filters=filters,
                order="created_at.desc",
                limit=limit,
                offset=offset,
            )
            
            tickets_list = tickets if isinstance(tickets, list) else []
            
            # Resolve screenshot URLs for superadmins
            # Note: This processes tickets sequentially. For large lists, consider implementing
            # batch URL generation. However, pagination (limit param, default 20) mitigates this.
            if user_role == "superadmin":
                tickets_list = [self._resolve_ticket_screenshot(ticket) for ticket in tickets_list]
            
            return tickets_list
            
        except Exception as e:
            logger.error("Failed to list tickets: %s", e)
            return []
    
    def update_ticket_status(
        self,
        ticket_id: str,
        new_status: str,
        user_id: str,
        user_role: str,
    ) -> bool:
        """
        Update ticket status. Only superadmins can update to any status,
        regular users can only close their own tickets.
        
        Args:
            ticket_id: Ticket ID
            new_status: New status
            user_id: User ID performing the update
            user_role: User role
        
        Returns:
            True if successful, False otherwise
        """
        valid_statuses = {"open", "in_progress", "waiting_user", "resolved", "closed"}
        if new_status not in valid_statuses:
            raise HTTPException(status_code=400, detail="Invalid status")
        
        try:
            # Get the ticket first
            ticket = self.get_ticket(ticket_id, user_id, user_role)
            if not ticket:
                raise HTTPException(status_code=404, detail="Ticket not found")
            
            # Check permissions
            if user_role != "superadmin":
                # Regular users can only close their own tickets
                if ticket["user_id"] != user_id or new_status != "closed":
                    raise HTTPException(status_code=403, detail="Not authorized")
            
            update_data: Dict[str, Any] = {
                "status": new_status,
                "updated_at": iso_utc_now(),
            }
            
            if new_status == "resolved" and user_role == "superadmin":
                update_data["resolved_at"] = iso_utc_now()
                update_data["resolved_by"] = user_id
            
            self.supabase.patch_where(
                "EFAIX_support_tickets",
                {"id": f"eq.{ticket_id}"},
                update_data
            )
            
            logger.info(
                "Ticket %s status updated to %s by user %s",
                ticket_id, new_status, user_id
            )
            
            return True
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Failed to update ticket status: %s", e)
            return False
    
    def add_response(
        self,
        ticket_id: str,
        message: str,
        responder_id: str,
        responder_role: str,
        is_internal: bool = False,
    ) -> bool:
        """
        Add a response to a ticket.
        
        Args:
            ticket_id: Ticket ID
            message: Response message
            responder_id: User ID of responder
            responder_role: Role of responder
            is_internal: Whether this is an internal note (superadmin only)
        
        Returns:
            True if successful, False otherwise
        """
        message = str(message or "").strip()
        if not message:
            raise HTTPException(status_code=400, detail="Message is required")
        
        # Only superadmins can create internal notes
        if is_internal and responder_role != "superadmin":
            raise HTTPException(status_code=403, detail="Not authorized to create internal notes")
        
        try:
            response_data = {
                "ticket_id": ticket_id,
                "responder_id": responder_id,
                "message": message[:5000],
                "is_internal": is_internal,
                "created_at": iso_utc_now(),
            }
            
            self.supabase.insert("EFAIX_support_responses", [response_data])
            
            # Update ticket to show activity
            self.supabase.patch_where(
                "EFAIX_support_tickets",
                {"id": f"eq.{ticket_id}"},
                {"updated_at": iso_utc_now()}
            )
            
            logger.info(
                "Response added to ticket %s by user %s (internal=%s)",
                ticket_id, responder_id, is_internal
            )
            
            return True
            
        except Exception as e:
            logger.error("Failed to add response to ticket: %s", e)
            return False
    
    def get_ticket_responses(
        self,
        ticket_id: str,
        user_id: str,
        user_role: str,
    ) -> List[Dict[str, Any]]:
        """
        Get all responses for a ticket.
        
        Args:
            ticket_id: Ticket ID
            user_id: User ID requesting responses
            user_role: User role
        
        Returns:
            List of responses
        """
        try:
            # First check if user has access to this ticket
            ticket = self.get_ticket(ticket_id, user_id, user_role)
            if not ticket:
                return []
            
            filters = {"ticket_id": f"eq.{ticket_id}"}
            
            # Regular users can't see internal notes
            if user_role != "superadmin":
                filters["is_internal"] = "eq.false"
            
            responses = self.supabase.select_where(
                "EFAIX_support_responses",
                filters=filters,
                order="created_at.asc",
            )
            
            return responses if isinstance(responses, list) else []
            
        except Exception as e:
            logger.error("Failed to get ticket responses: %s", e)
            return []
    
    def get_ticket_stats(self, user_role: str) -> Dict[str, Any]:
        """
        Get statistics about support tickets. Superadmin only.
        
        Args:
            user_role: User role
        
        Returns:
            Dictionary with ticket statistics
        """
        if user_role != "superadmin":
            raise HTTPException(status_code=403, detail="Superadmin only")
        
        try:
            # Get counts by status
            all_tickets = self.supabase.select_all("EFAIX_support_tickets")
            tickets = all_tickets if isinstance(all_tickets, list) else []
            
            stats = {
                "total": len(tickets),
                "open": len([t for t in tickets if t.get("status") == "open"]),
                "in_progress": len([t for t in tickets if t.get("status") == "in_progress"]),
                "waiting_user": len([t for t in tickets if t.get("status") == "waiting_user"]),
                "resolved": len([t for t in tickets if t.get("status") == "resolved"]),
                "closed": len([t for t in tickets if t.get("status") == "closed"]),
                "by_severity": {
                    "high": len([t for t in tickets if t.get("severity") == "high"]),
                    "medium": len([t for t in tickets if t.get("severity") == "medium"]),
                    "low": len([t for t in tickets if t.get("severity") == "low"]),
                },
                "by_category": {},
            }
            
            # Count by category
            for ticket in tickets:
                category = ticket.get("category", "other")
                stats["by_category"][category] = stats["by_category"].get(category, 0) + 1
            
            return stats
            
        except Exception as e:
            logger.error("Failed to get ticket stats: %s", e)
            return {
                "total": 0,
                "open": 0,
                "in_progress": 0,
                "waiting_user": 0,
                "resolved": 0,
                "closed": 0,
                "by_severity": {"high": 0, "medium": 0, "low": 0},
                "by_category": {},
            }
    
    def get_ticket_limit_config(self, user_role: str) -> Dict[str, Any]:
        """
        Get the current ticket limit configuration. Superadmin only.
        
        Args:
            user_role: User role
        
        Returns:
            Dictionary with ticket limit configuration
        """
        self._require_superadmin(user_role)
        
        config = self._fetch_config_from_db()
        if config:
            limit = config.get("support_ticket_limit", 10)
            period = config.get("support_ticket_period", "daily")
            return {
                "support_ticket_limit": int(limit) if limit is not None else 10,
                "support_ticket_period": str(period) if period is not None else "daily",
                # Keep for backward compatibility
                "rate_limit_window_hours": self.rate_limit_window / 3600,
            }
        
        return {
            "support_ticket_limit": 10,
            "support_ticket_period": "daily",
            "rate_limit_window_hours": 1,
        }
    
    def update_ticket_limit_config(
        self,
        user_role: str,
        new_limit: int,
        new_period: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Update the ticket limit configuration. Superadmin only.
        
        Args:
            user_role: User role
            new_limit: New ticket limit value
            new_period: New period ('daily', 'weekly', 'monthly') - optional
        
        Returns:
            Updated configuration
        """
        self._require_superadmin(user_role)
        
        # Validate new limit
        if not isinstance(new_limit, int) or new_limit < 1 or new_limit > 1000:
            raise HTTPException(
                status_code=400,
                detail="Ticket limit must be between 1 and 1000"
            )
        
        # Validate new period if provided
        valid_periods = {"daily", "weekly", "monthly"}
        if new_period is not None:
            new_period = str(new_period).lower()
            if new_period not in valid_periods:
                raise HTTPException(
                    status_code=400,
                    detail="Period must be 'daily', 'weekly', or 'monthly'"
                )
        
        try:
            # Build update data
            update_data: Dict[str, Any] = {"support_ticket_limit": new_limit}
            if new_period is not None:
                update_data["support_ticket_period"] = new_period
            
            # Update config
            self.supabase.patch_where(
                "EFAIX_config",
                {"id": "eq.1"},
                update_data
            )
            
            # Invalidate cache
            self._cached_limit = None
            self._cached_period = None
            self._cache_time = 0
            
            logger.info("Ticket limit updated to %d, period: %s", new_limit, new_period or "(unchanged)")
            
            # Fetch updated config
            config = self._fetch_config_from_db()
            if config:
                return {
                    "support_ticket_limit": int(config.get("support_ticket_limit", new_limit)),
                    "support_ticket_period": str(config.get("support_ticket_period", new_period or "daily")),
                    "rate_limit_window_hours": self.rate_limit_window / 3600,
                }
            
            return {
                "support_ticket_limit": new_limit,
                "support_ticket_period": new_period or "daily",
                "rate_limit_window_hours": self.rate_limit_window / 3600,
            }
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Failed to update ticket limit config: %s", e)
            raise HTTPException(
                status_code=500,
                detail=f"Failed to update ticket limit: {str(e)}"
            )
    def delete_ticket(
        self,
        ticket_id: str,
        user_id: str,
        user_role: str,
    ) -> bool:
        """
        Delete a support ticket. Superadmin only.
        
        Note: Deletion is performed in order (responses first, then ticket) to minimize
        potential data integrity issues. While true transaction support isn't available
        over REST, this order ensures the worst case is orphaned responses rather than
        an orphaned ticket.
        
        Args:
            ticket_id: Ticket ID
            user_id: User ID performing the deletion
            user_role: User role
        
        Returns:
            True if successful, False otherwise
        """
        if user_role != "superadmin":
            raise HTTPException(status_code=403, detail="Superadmin only")
        
        try:
            # Get the ticket first to verify it exists
            ticket = self.get_ticket(ticket_id, user_id, user_role)
            if not ticket:
                raise HTTPException(status_code=404, detail="Ticket not found")
            
            # Delete associated responses first
            self.supabase.delete_where(
                "EFAIX_support_responses",
                {"ticket_id": f"eq.{ticket_id}"}
            )
            
            # Delete the ticket
            self.supabase.delete_where(
                "EFAIX_support_tickets",
                {"id": f"eq.{ticket_id}"}
            )
            
            logger.info(
                "Ticket %s deleted by user %s",
                ticket_id, user_id
            )
            
            return True
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Failed to delete ticket: %s", e)
            raise HTTPException(status_code=500, detail=f"Failed to delete ticket: {str(e)}")
