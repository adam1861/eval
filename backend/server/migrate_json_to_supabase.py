from __future__ import annotations

import json
import os
from pathlib import Path

from server.storage import default_paths, get_store


def main() -> None:
    url = str(os.environ.get("SUPABASE_URL") or "").strip()
    key = str(os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url or not key:
        raise SystemExit("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY env vars.")

    paths = default_paths()
    json_path = paths.store_path
    if not json_path.exists():
        raise SystemExit(f"Local store not found at {json_path}")

    data = json.loads(json_path.read_text(encoding="utf-8"))
    store = get_store(paths)
    # This will write the full snapshot into Supabase tables.
    store.save(data)
    print("Migration complete.")


if __name__ == "__main__":
    main()

