import json
import argparse
import os
import base64
import io
import re
from pathlib import Path
from datetime import datetime, timezone

from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.units import inch
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.lib.utils import ImageReader
from xml.sax.saxutils import escape


def _load_logo_reader() -> ImageReader | None:
    """
    Extract PNG bytes from the frontend's `EFAIX_logo_full.svg` (embedded base64 PNG)
    and return a ReportLab ImageReader.
    """
    try:
        repo_root = Path(__file__).resolve().parents[2]
        svg_path = repo_root / "EFAIX_interface" / "public" / "EFAIX_logo_full.svg"
        if not svg_path.exists():
            return None
        raw = svg_path.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"data:image/png;base64,([A-Za-z0-9+/=\r\n]+)", raw)
        if not m:
            return None
        b64 = re.sub(r"\s+", "", m.group(1))
        data = base64.b64decode(b64)
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            return None
        return ImageReader(io.BytesIO(data))
    except Exception:
        return None


def _draw_header(canv, doc, *, title: str) -> None:
    page_w, page_h = doc.pagesize
    left = getattr(doc, "leftMargin", 54)
    right = getattr(doc, "rightMargin", 54)

    header_h = 54
    y_top = page_h - 24
    y0 = y_top - header_h

    canv.saveState()
    canv.setFillColor(colors.HexColor("#F7F9FF"))
    canv.setStrokeColor(colors.HexColor("#E5ECFF"))
    canv.rect(left, y0, page_w - left - right, header_h, stroke=1, fill=1)

    logo = _load_logo_reader()
    x = left + 12
    y = y0 + 12
    if logo is not None:
        target_h = header_h - 24
        canv.drawImage(logo, x, y, height=target_h, width=target_h * 3.4, preserveAspectRatio=True, mask="auto")
        text_x = x + target_h * 3.4 + 10
    else:
        text_x = x

    canv.setFillColor(colors.HexColor("#0F172A"))
    canv.setFont("Helvetica-Bold", 12)
    canv.drawString(text_x, y0 + header_h - 22, title[:90])

    canv.setFillColor(colors.HexColor("#94A3B8"))
    canv.setFont("Helvetica", 8)
    canv.drawRightString(page_w - right, y0 + 14, f"Page {canv.getPageNumber()}")
    canv.restoreState()


def _format_utc_now() -> str:
    try:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    except Exception:
        return ""


def _difficulty_badge(difficulty: str) -> tuple[str, colors.Color, colors.Color]:
    d = str(difficulty or "").strip().lower().replace("_", " ")
    if not d or d == "unknown":
        return ("Unspecified", colors.HexColor("#EEF2FF"), colors.HexColor("#1D4ED8"))
    if d in {"easy"}:
        return (d.title(), colors.HexColor("#ECFDF5"), colors.HexColor("#16A34A"))
    if d in {"hard", "very hard"}:
        return (d.title(), colors.HexColor("#FEF2F2"), colors.HexColor("#DC2626"))
    return (d.title(), colors.HexColor("#FFF7ED"), colors.HexColor("#F97316"))


def create_pdf_quiz(json_path, pdf_path, limit=None):
    """
    Generates a PDF quiz from a JSON file.
    """
    try:
        with open(json_path, 'r', encoding='utf-8') as f:
            quiz_data = json.load(f)
    except FileNotFoundError:
        print(f"Error: Input JSON file not found at '{json_path}'")
        return
    except json.JSONDecodeError:
        print(f"Error: Could not decode JSON from '{json_path}'")
        return

    doc = SimpleDocTemplate(
        pdf_path,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=66,
        bottomMargin=0.75 * inch,
        title="EFAIX Quiz",
    )
    styles = getSampleStyleSheet()

    # Custom styles (match the report PDF aesthetic)
    title_style = ParagraphStyle("Title", parent=styles["Title"], alignment=TA_CENTER, spaceAfter=10, textColor=colors.HexColor("#0F172A"))
    subtitle_style = ParagraphStyle("Subtitle", parent=styles["Normal"], alignment=TA_CENTER, spaceAfter=14, textColor=colors.HexColor("#64748B"))
    h1_style = ParagraphStyle("H1", parent=styles["Heading1"], spaceBefore=14, spaceAfter=10, textColor=colors.HexColor("#0F172A"))
    h2_style = ParagraphStyle("H2", parent=styles["Heading2"], spaceBefore=12, spaceAfter=8, textColor=colors.HexColor("#0F172A"))
    h3_style = ParagraphStyle("H3", parent=styles["Heading3"], spaceBefore=10, spaceAfter=6, textColor=colors.HexColor("#0F172A"))
    question_style = ParagraphStyle("Question", parent=styles["BodyText"], leading=14, textColor=colors.HexColor("#0F172A"), spaceBefore=0, spaceAfter=6)
    meta_style = ParagraphStyle("Meta", parent=styles["BodyText"], fontSize=9, leading=12, textColor=colors.HexColor("#64748B"))
    option_style = ParagraphStyle("Option", parent=styles["BodyText"], leftIndent=12, spaceAfter=4, leading=13, textColor=colors.HexColor("#0F172A"))
    answer_line_style = ParagraphStyle("AnswerLine", parent=styles["BodyText"], fontSize=9, leading=12, textColor=colors.HexColor("#94A3B8"), spaceBefore=6)
    
    story = []
    answer_key = []
    q_counter = 0
    max_q = int(limit) if limit is not None else None

    # Cover-ish intro
    root_title_raw = quiz_data.get("title", "Quiz") if isinstance(quiz_data, dict) else "Quiz"
    root_title = escape(str(root_title_raw or "Quiz"))
    generated_at = _format_utc_now()
    header_title = f"Quiz — {str(root_title_raw or 'Quiz')}".strip()

    story.append(Paragraph(root_title, title_style))
    story.append(Paragraph("Generated by EFAIX • " + escape(generated_at) if generated_at else "Generated by EFAIX", subtitle_style))

    summary_rows = [
        [Paragraph("<b>Instructions</b>", meta_style), Paragraph("Choose the best answer for each question.", meta_style)],
        [Paragraph("<b>Tip</b>", meta_style), Paragraph("Work steadily — pacing matters.", meta_style)],
    ]
    summary = Table(summary_rows, colWidths=[doc.width * 0.18, doc.width * 0.82])
    summary.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#E5ECFF")),
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F7F9FF")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(summary)
    story.append(Spacer(1, 0.25 * inch))

    def build_story(node, level=0):
        nonlocal q_counter
        style_map = {0: title_style, 1: h1_style, 2: h2_style, 3: h3_style}
        
        if isinstance(node, dict):
            title_raw = node.get("title", "Quiz Section")
            title = escape(str(title_raw))
            style = style_map.get(level, h3_style) if level > 0 else h1_style
            if level > 0:
                story.append(Paragraph(title, style))
            elif str(title_raw).strip() and str(title_raw).strip() != str(root_title_raw).strip():
                story.append(Paragraph(title, style))
            
            if 'questions' in node and node['questions']:
                for q_data in node['questions']:
                    if max_q is not None and q_counter >= max_q:
                        return True
                    q_counter += 1
                    question_raw = str(q_data.get("question") or "").strip()
                    diff_label, diff_bg, diff_fg = _difficulty_badge(str(q_data.get("difficulty") or ""))

                    options = q_data.get("options", []) or []
                    if not isinstance(options, list):
                        options = [str(options)]
                    options = [str(o).strip() for o in options if str(o).strip()]

                    badge = Table([[Paragraph(diff_label, ParagraphStyle("BadgeText", parent=meta_style, alignment=TA_CENTER, textColor=diff_fg))]])
                    badge.setStyle(
                        TableStyle(
                            [
                                ("BACKGROUND", (0, 0), (0, 0), diff_bg),
                                ("BOX", (0, 0), (0, 0), 0.5, colors.HexColor("#E5ECFF")),
                                ("LEFTPADDING", (0, 0), (0, 0), 6),
                                ("RIGHTPADDING", (0, 0), (0, 0), 6),
                                ("TOPPADDING", (0, 0), (0, 0), 3),
                                ("BOTTOMPADDING", (0, 0), (0, 0), 3),
                            ]
                        )
                    )

                    q_title = Paragraph(f"<b>Q{q_counter}.</b> {escape(question_raw) if question_raw else 'Question'}", question_style)
                    header_row = Table([[q_title, badge]], colWidths=[doc.width * 0.82, doc.width * 0.18])
                    header_row.setStyle(
                        TableStyle(
                            [
                                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                ("TOPPADDING", (0, 0), (-1, -1), 0),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                            ]
                        )
                    )

                    option_blocks = []
                    for j, option in enumerate(options[:8]):
                        letter = chr(65 + j)
                        option_blocks.append(
                            Paragraph(
                                f"<font color='#1D4ED8'><b>{letter}.</b></font> {escape(option)}",
                                option_style,
                            )
                        )

                    if not option_blocks:
                        option_blocks.append(Paragraph("<i>Write your answer below:</i>", meta_style))
                        option_blocks.append(Paragraph("______________________________________________", answer_line_style))
                        option_blocks.append(Paragraph("______________________________________________", answer_line_style))

                    card_content = [header_row, Spacer(1, 0.08 * inch)]
                    card_content.extend(option_blocks)
                    card_content.append(Paragraph("Answer: ____________________", answer_line_style))

                    card = Table([[card_content]], colWidths=[doc.width])
                    card.setStyle(
                        TableStyle(
                            [
                                ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#E5ECFF")),
                                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFF")),
                                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                                ("TOPPADDING", (0, 0), (-1, -1), 10),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                            ]
                        )
                    )

                    story.append(KeepTogether([card, Spacer(1, 0.16 * inch)]))

                    correct = str(q_data.get("correct_answer") or q_data.get("answer") or "").strip()
                    correct_letter = "—"
                    if correct and correct in options:
                        try:
                            correct_letter = chr(65 + options.index(correct))
                        except Exception:
                            correct_letter = "—"
                    answer_key.append(
                        {
                            "section": str(title_raw or "").strip() or "General",
                            "question_num": q_counter,
                            "answer_letter": correct_letter,
                            "answer_text": correct or "—",
                        }
                    )
                story.append(Spacer(1, 0.25 * inch))

            # Recursively process children
            for key, value in node.items():
                if key not in ['title', 'questions']:
                    if build_story(value, level + 1):
                        return True
            return False
                    
        elif isinstance(node, list):
            for item in node:
                if build_story(item, level):
                    return True
            return False

        return False

    # Build the main quiz part
    build_story(quiz_data)

    # Add the answer key
    story.append(PageBreak())
    story.append(Paragraph("Answer Key", title_style))
    story.append(Paragraph("For review and instructors. Do not share during assessments.", subtitle_style))

    sections = []
    seen = set()
    for a in answer_key:
        sec = str(a.get("section") or "General")
        if sec not in seen:
            seen.add(sec)
            sections.append(sec)

    for section in sections:
        story.append(Paragraph(escape(section), h2_style))
        rows = [["#", "Correct", "Answer"]]
        for a in [x for x in answer_key if str(x.get("section") or "General") == section][:40]:
            rows.append([str(a.get("question_num") or ""), str(a.get("answer_letter") or "—"), escape(str(a.get("answer_text") or "—"))])
        tbl = Table(rows, colWidths=[doc.width * 0.10, doc.width * 0.14, doc.width * 0.76])
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B5FFF")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5ECFF")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
                + [
                    ("BACKGROUND", (0, r), (-1, r), colors.HexColor("#F8FAFF") if r % 2 == 0 else colors.white)
                    for r in range(1, len(rows))
                ]
            )
        )
        story.append(tbl)
        story.append(Spacer(1, 0.2 * inch))

    try:
        doc.build(
            story,
            onFirstPage=lambda c, d: _draw_header(c, d, title=header_title[:90]),
            onLaterPages=lambda c, d: _draw_header(c, d, title=header_title[:90]),
        )
        print(f"Successfully generated PDF quiz: {pdf_path}")
    except Exception as e:
        print(f"Error building PDF: {e}")

def parse_args():
    parser = argparse.ArgumentParser(description="Convert a JSON quiz to a PDF file.")
    parser.add_argument("-i", "--input", default="hibernate_extracted_chunks_structure_quiz.json", help="Input JSON quiz file.")
    parser.add_argument("-o", "--output", help="Output PDF file path. Defaults to input name with .pdf extension.")
    parser.add_argument("--limit", type=int, default=None, help="Maximum number of questions to include in the PDF.")
    return parser.parse_args()

def main():
    args = parse_args()
    
    input_path = args.input
    output_path = args.output or (os.path.splitext(input_path)[0] + ".pdf")
    
    create_pdf_quiz(input_path, output_path, limit=args.limit)

if __name__ == "__main__":
    main()
