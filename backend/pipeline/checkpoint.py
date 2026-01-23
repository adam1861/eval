"""Checkpointing support for pipeline recovery."""
from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Optional

from pipeline.retry import safe_file_operation
from pipeline.state import PipelineState, model_dump_safe

logger = logging.getLogger(__name__)


def _redact_state_dict(state_dict: dict) -> dict:
    """
    Prevent secrets from being written to disk in checkpoint files.

    We intentionally do not persist `api_key` or sensitive env vars; the runner
    will re-inject the current configuration on resume.
    """
    out = dict(state_dict or {})
    out["api_key"] = ""

    env = out.get("env")
    if isinstance(env, dict):
        safe_env = {}
        for k, v in env.items():
            key = str(k)
            upper = key.upper()
            if upper in {"CEREBRAS_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"}:
                continue
            if any(token in upper for token in ("SECRET", "TOKEN", "PASSWORD", "API_KEY", "PRIVATE")):
                continue
            safe_env[key] = v
        out["env"] = safe_env
    return out


def checkpoint_enabled(state: PipelineState) -> bool:
    """Check if checkpointing is enabled."""
    value = (state.env or {}).get("EFAIX_ENABLE_CHECKPOINTS", "")
    if not value:
        # Default to enabled for production reliability
        return True
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def checkpoint_path(state: PipelineState, node_name: str) -> Path:
    """Get the checkpoint file path for a given node."""
    return Path(state.job_dir) / f".checkpoint_{node_name}.json"


def save_checkpoint(state: PipelineState, node_name: str) -> None:
    """Save pipeline state to disk for recovery."""
    if not checkpoint_enabled(state):
        return
    
    def _save():
        path = checkpoint_path(state, node_name)
        path.parent.mkdir(parents=True, exist_ok=True)
        
        # Save the full state (with secrets redacted).
        state_dict = _redact_state_dict(model_dump_safe(state))
        path.write_text(json.dumps(state_dict, indent=2), encoding="utf-8")
        
        # Also save a latest checkpoint pointer
        latest_path = Path(state.job_dir) / ".checkpoint_latest.json"
        latest_path.write_text(json.dumps({"node": node_name, "path": str(path)}, indent=2), encoding="utf-8")
        
        logger.debug(f"Checkpoint saved for node '{node_name}' at {path}")
    
    # Use retry logic for reliability
    safe_file_operation(_save, f"save_checkpoint({node_name})")


def resume_from_checkpoint(job_dir: str) -> Optional[PipelineState]:
    """Resume from the last successful checkpoint."""
    try:
        latest_path = Path(job_dir) / ".checkpoint_latest.json"
        if not latest_path.exists():
            logger.debug(f"No checkpoint found for job {job_dir}")
            return None
        
        latest_data = json.loads(latest_path.read_text(encoding="utf-8"))
        checkpoint_file = Path(latest_data["path"])
        
        if not checkpoint_file.exists():
            logger.warning(f"Checkpoint file {checkpoint_file} referenced but not found")
            return None
        
        state_data = json.loads(checkpoint_file.read_text(encoding="utf-8"))
        logger.info(f"Resuming from checkpoint: {latest_data.get('node', 'unknown')}")
        return PipelineState(**state_data)
    except json.JSONDecodeError as e:
        logger.warning(f"Failed to parse checkpoint JSON for job {job_dir}: {e}")
        return None
    except KeyError as e:
        logger.warning(f"Invalid checkpoint format for job {job_dir}: missing key {e}")
        return None
    except Exception as e:
        logger.error(f"Unexpected error resuming checkpoint for job {job_dir}: {e}", exc_info=True)
        return None


def clear_checkpoints(job_dir: str) -> None:
    """Clear all checkpoints for a job."""
    try:
        job_path = Path(job_dir)
        count = 0
        for checkpoint_file in job_path.glob(".checkpoint_*.json"):
            checkpoint_file.unlink()
            count += 1
        if count > 0:
            logger.debug(f"Cleared {count} checkpoint(s) for job {job_dir}")
    except Exception as e:
        logger.warning(f"Failed to clear checkpoints for job {job_dir}: {e}")


def list_checkpoints(job_dir: str) -> list[str]:
    """List all checkpoint nodes for a job."""
    try:
        job_path = Path(job_dir)
        nodes = []
        for checkpoint_file in sorted(job_path.glob(".checkpoint_*.json")):
            if checkpoint_file.name == ".checkpoint_latest.json":
                continue
            # Extract node name from filename
            node_name = checkpoint_file.stem.replace(".checkpoint_", "")
            nodes.append(node_name)
        return nodes
    except Exception:
        return []
