from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict

from server.pipeline_runner import run_generation_job
from server.storage import default_paths, get_store


def _parse_args(argv: Any = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Run a single EFAIX generation job in an isolated process.")
    p.add_argument("--job-id", required=True)
    p.add_argument("--job-dir", required=True)
    p.add_argument("--test-id", required=True)
    p.add_argument("--payload", required=True, help="Path to a JSON payload file")
    return p.parse_args(argv)


def main(argv: Any = None) -> int:
    args = _parse_args(argv)
    payload_path = Path(str(args.payload))
    payload: Dict[str, Any] = {}
    if payload_path.exists():
        raw = payload_path.read_text(encoding="utf-8")
        parsed = json.loads(raw) if raw.strip() else {}
        if isinstance(parsed, dict):
            payload = parsed

    store = get_store(default_paths())
    on_update = getattr(store, "patch_test", lambda _tid, _patch: None)
    result = run_generation_job(
        job_id=str(args.job_id),
        job_dir=Path(str(args.job_dir)),
        payload=payload,
        test_id=str(args.test_id),
        on_update=on_update,
    )
    sys.stdout.write(json.dumps(result or {"status": "failed", "error": "unknown"}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

