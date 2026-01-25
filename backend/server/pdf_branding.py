from __future__ import annotations

import base64
import io
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Optional, Tuple


def _repo_root() -> Path:
    # backend/server/pdf_branding.py -> backend/server -> backend -> repo root
    return Path(__file__).resolve().parents[2]


def _logo_svg_candidates() -> list[Path]:
    root = _repo_root()
    env = str(os.environ.get("EVAL_PDF_LOGO_SVG_PATH") or "").strip()
    candidates: list[Path] = []
    if env:
        candidates.append(Path(env))
    candidates.extend(
        [
            root / "Eval_interface" / "public" / "Eval_logo_full.svg",
            root / "Eval_interface" / "public" / "Eval_logo.svg",
            root / "Eval_interface" / "public" / "full logo.svg",
            root / "Eval_interface" / "public" / "logo.svg",
        ]
    )
    return candidates


@lru_cache(maxsize=1)
def load_logo_png_bytes() -> Optional[bytes]:
    """
    Returns PNG bytes for the Eval full logo.

    We extract a PNG embedded inside `full logo.svg` (data:image/png;base64,...)
    so we don't need extra SVG rendering dependencies on the backend.
    """
    for svg_path in _logo_svg_candidates():
        try:
            if not svg_path.exists():
                continue
            raw = svg_path.read_text(encoding="utf-8", errors="ignore")
            m = re.search(r"data:image/png;base64,([A-Za-z0-9+/=\r\n]+)", raw)
            if not m:
                continue
            b64 = re.sub(r"\s+", "", m.group(1))
            data = base64.b64decode(b64)
            if data.startswith(b"\x89PNG\r\n\x1a\n"):
                return data
        except Exception:
            continue
    return None


@lru_cache(maxsize=1)
def _logo_reader():
    try:
        from reportlab.lib.utils import ImageReader
    except Exception:
        return None
    data = load_logo_png_bytes()
    if not data:
        return None
    try:
        return ImageReader(io.BytesIO(data))
    except Exception:
        return None


def draw_Eval_header(
    canv,
    doc,
    *,
    title: Optional[str] = None,
    subtitle: Optional[str] = None,
    show_page_number: bool = True,
) -> None:
    """
    Draws a branded header on every page (logo + optional title/subtitle).
    Use as `onFirstPage` / `onLaterPages` callback for ReportLab `doc.build(...)`.
    """
    from reportlab.lib import colors

    page_w, page_h = doc.pagesize
    margin_l = getattr(doc, "leftMargin", 48)
    margin_r = getattr(doc, "rightMargin", 48)

    header_h = 54
    y_top = page_h - 24
    y0 = y_top - header_h

    canv.saveState()
    # Light header background
    canv.setFillColor(colors.HexColor("#F7F9FF"))
    canv.setStrokeColor(colors.HexColor("#E5ECFF"))
    canv.rect(margin_l, y0, page_w - margin_l - margin_r, header_h, stroke=1, fill=1)

    # Logo (left)
    logo = _logo_reader()
    x = margin_l + 12
    y = y0 + 12
    if logo is not None:
        # Keep logo height consistent; width is scaled by aspect ratio.
        target_h = header_h - 24
        canv.drawImage(logo, x, y, height=target_h, width=target_h * 3.4, preserveAspectRatio=True, mask="auto")
        text_x = x + target_h * 3.4 + 10
    else:
        text_x = x

    # Title/subtitle (right of logo)
    if title:
        canv.setFillColor(colors.HexColor("#0F172A"))
        canv.setFont("Helvetica-Bold", 12)
        canv.drawString(text_x, y0 + header_h - 22, title[:90])
    if subtitle:
        canv.setFillColor(colors.HexColor("#64748B"))
        canv.setFont("Helvetica", 9)
        canv.drawString(text_x, y0 + 14, subtitle[:120])

    if show_page_number:
        canv.setFillColor(colors.HexColor("#94A3B8"))
        canv.setFont("Helvetica", 8)
        canv.drawRightString(page_w - margin_r, y0 + 14, f"Page {canv.getPageNumber()}")

    canv.restoreState()


def header_spacer_height() -> int:
    # Should roughly match the header drawing (y0 to top margin).
    return 66

