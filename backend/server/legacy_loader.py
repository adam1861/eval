from __future__ import annotations

import importlib.util
from importlib.machinery import SourceFileLoader
from pathlib import Path
from types import ModuleType


def load_module(path: Path, name: str) -> ModuleType:
    path_str = str(path)
    spec = importlib.util.spec_from_file_location(name, path_str)
    if not spec or not spec.loader:
        loader = SourceFileLoader(name, path_str)
        spec = importlib.util.spec_from_file_location(name, path_str, loader=loader)
    if not spec or not spec.loader:
        raise RuntimeError(f"Cannot load module at {path_str}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)  # type: ignore[attr-defined]
    return module

