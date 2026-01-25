from __future__ import annotations

import argparse
import io
import os
import sys
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

import PyPDF2
from docx import Document
from pptx import Presentation

# Optional OCR dependencies - gracefully degrade if not available
try:
    import fitz  # PyMuPDF for PDF image extraction
    PYMUPDF_AVAILABLE = True
except ImportError:
    PYMUPDF_AVAILABLE = False

try:
    from PIL import Image
    import pytesseract
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False

SUPPORTED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".pptx",
    ".txt",
}

# Minimum image size (in pixels) to attempt OCR - skip tiny icons/decorations
MIN_IMAGE_SIZE = 50
# Minimum text length to consider OCR output valid
MIN_OCR_TEXT_LENGTH = 10


class ExtractionError(Exception):
    pass


def _ocr_image(image_bytes: bytes, image_format: Optional[str] = None) -> str:
    """
    Perform OCR on image bytes using Tesseract.
    
    Args:
        image_bytes: Raw image data
        image_format: Optional image format hint (e.g., 'png', 'jpeg')
    
    Returns:
        Extracted text from the image, or empty string if OCR fails/unavailable
    """
    if not OCR_AVAILABLE:
        return ""
    
    try:
        image = Image.open(io.BytesIO(image_bytes))
        
        # Skip very small images (likely icons or decorations)
        width, height = image.size
        if width < MIN_IMAGE_SIZE or height < MIN_IMAGE_SIZE:
            return ""
        
        # Convert to RGB if necessary (e.g., for RGBA or palette images)
        if image.mode not in ("L", "RGB"):
            image = image.convert("RGB")
        
        # Perform OCR
        text = pytesseract.image_to_string(image, lang="eng")
        text = text.strip()
        
        # Only return text if it's substantial enough
        if len(text) >= MIN_OCR_TEXT_LENGTH:
            return text
        return ""
    except Exception:
        # Silently fail - OCR is best-effort
        return ""


def _extract_images_from_pdf_page(pdf_path: Path, page_num: int) -> List[str]:
    """
    Extract text from images on a specific PDF page using PyMuPDF + OCR.
    
    Args:
        pdf_path: Path to the PDF file
        page_num: 0-indexed page number
    
    Returns:
        List of extracted text strings from images on the page
    """
    if not PYMUPDF_AVAILABLE or not OCR_AVAILABLE:
        return []
    
    image_texts: List[str] = []
    try:
        doc = fitz.open(pdf_path)
        page = doc[page_num]
        
        # Get list of images on the page
        image_list = page.get_images(full=True)
        
        for img_index, img_info in enumerate(image_list):
            try:
                xref = img_info[0]
                base_image = doc.extract_image(xref)
                image_bytes = base_image.get("image")
                image_ext = base_image.get("ext", "png")
                
                if image_bytes:
                    ocr_text = _ocr_image(image_bytes, image_ext)
                    if ocr_text:
                        image_texts.append(f"[Image {img_index + 1}]: {ocr_text}")
            except Exception:
                continue
        
        doc.close()
    except Exception:
        pass
    
    return image_texts


def extract_text_from_pdf(pdf_path: Path) -> str:
    content: List[str] = []
    try:
        with pdf_path.open("rb") as stream:
            reader = PyPDF2.PdfReader(stream)
            if not reader.pages:
                raise ExtractionError("PDF contains no pages.")
            for idx, page in enumerate(reader.pages, start=1):
                page_content: List[str] = []
                
                # Extract regular text
                text = (page.extract_text() or "").strip()
                if text:
                    page_content.append(text)
                
                # Extract text from images using OCR
                image_texts = _extract_images_from_pdf_page(pdf_path, idx - 1)
                if image_texts:
                    page_content.extend(image_texts)
                
                if page_content:
                    content.append(f"--- Page {idx} ---\n" + "\n\n".join(page_content))
    except Exception as exc:
        raise ExtractionError(f"Failed to extract PDF '{pdf_path.name}': {exc}") from exc
    return "\n\n".join(content)


def _extract_images_from_docx(docx_path: Path) -> List[str]:
    """
    Extract text from images embedded in a DOCX file using OCR.
    
    Args:
        docx_path: Path to the DOCX file
    
    Returns:
        List of extracted text strings from images
    """
    if not OCR_AVAILABLE:
        return []
    
    image_texts: List[str] = []
    try:
        doc = Document(docx_path)
        img_index = 0
        
        # Iterate through all relationships to find images
        for rel in doc.part.rels.values():
            if "image" in rel.reltype:
                try:
                    image_bytes = rel.target_part.blob
                    if image_bytes:
                        ocr_text = _ocr_image(image_bytes)
                        if ocr_text:
                            img_index += 1
                            image_texts.append(f"[Image {img_index}]: {ocr_text}")
                except Exception:
                    continue
    except Exception:
        pass
    
    return image_texts


def extract_text_from_docx(docx_path: Path) -> str:
    try:
        doc = Document(docx_path)
        content = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        
        # Extract text from images using OCR
        image_texts = _extract_images_from_docx(docx_path)
        if image_texts:
            content.extend(image_texts)
        
        return "\n\n".join(content)
    except Exception as exc:
        raise ExtractionError(f"Failed to extract DOCX '{docx_path.name}': {exc}") from exc


def _extract_images_from_pptx_slide(slide, slide_idx: int) -> List[str]:
    """
    Extract text from images on a PowerPoint slide using OCR.
    
    Args:
        slide: pptx slide object
        slide_idx: 1-indexed slide number (for labeling)
    
    Returns:
        List of extracted text strings from images on the slide
    """
    if not OCR_AVAILABLE:
        return []
    
    image_texts: List[str] = []
    img_index = 0
    
    try:
        for shape in slide.shapes:
            # Check if the shape is a picture
            if shape.shape_type == 13:  # MSO_SHAPE_TYPE.PICTURE
                try:
                    image = shape.image
                    image_bytes = image.blob
                    if image_bytes:
                        ocr_text = _ocr_image(image_bytes, image.ext)
                        if ocr_text:
                            img_index += 1
                            image_texts.append(f"[Image {img_index}]: {ocr_text}")
                except Exception:
                    continue
    except Exception:
        pass
    
    return image_texts


def extract_text_from_pptx(pptx_path: Path) -> str:
    try:
        presentation = Presentation(pptx_path)
        slides: List[str] = []
        for idx, slide in enumerate(presentation.slides, start=1):
            parts: List[str] = []
            for shape in slide.shapes:
                if hasattr(shape, "text") and shape.text:
                    text = shape.text.strip()
                    if text:
                        parts.append(text.replace("\n", " "))
                elif hasattr(shape, "table") and shape.table:
                    table_text: List[str] = []
                    for row in shape.table.rows:
                        cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                        if cells:
                            table_text.append(" | ".join(cells))
                    if table_text:
                        parts.append("; ".join(table_text))
            
            # Extract text from images using OCR
            image_texts = _extract_images_from_pptx_slide(slide, idx)
            if image_texts:
                parts.extend(image_texts)
            
            if parts:
                slides.append(f"--- Slide {idx} ---\n" + "\n".join(parts))
        return "\n\n".join(slides)
    except Exception as exc:
        raise ExtractionError(f"Failed to extract PPTX '{pptx_path.name}': {exc}") from exc


def extract_text_from_txt(txt_path: Path) -> str:
    try:
        return txt_path.read_text(encoding="utf-8", errors="ignore")
    except Exception as exc:
        raise ExtractionError(f"Failed to extract TXT '{txt_path.name}': {exc}") from exc


def extract_text_for_file(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".pdf":
        return extract_text_from_pdf(path)
    if ext == ".docx":
        return extract_text_from_docx(path)
    if ext == ".pptx":
        return extract_text_from_pptx(path)
    if ext == ".txt":
        return extract_text_from_txt(path)
    raise ExtractionError(f"Unsupported file type: {ext}")


def list_source_files(directory: Path, selected: Iterable[Path] | None = None) -> List[Path]:
    if selected:
        resolved = [path for path in selected if path.exists() and path.is_file()]
        if resolved:
            return resolved
    files = [path for path in sorted(directory.iterdir()) if path.suffix.lower() in SUPPORTED_EXTENSIONS]
    return files


def merge_texts(frags: List[Tuple[str, str]]) -> str:
    merged: List[str] = []
    for filename, text in frags:
        merged.append(f"===== {filename} =====")
        merged.append(text.strip())
    return "\n\n".join(part for part in merged if part.strip())


def write_text(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Extract and merge text from uploaded materials.")
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("merged_raw.txt"))
    parser.add_argument(
        "--files",
        nargs="*",
        type=Path,
        help="Optional explicit list of files (paths) to extract. Defaults to all supported files in the source dir.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    source_dir = args.source_dir
    if not source_dir.exists():
        print(f"Source directory not found: {source_dir}")
        sys.exit(1)

    candidates = list_source_files(source_dir, args.files)
    if not candidates:
        print("No supported files found for text extraction.")
        sys.exit(1)

    fragments: List[Tuple[str, str]] = []
    for path in candidates:
        try:
            print(f"Extracting {path.name}...")
            extracted = extract_text_for_file(path)
            if not extracted.strip():
                print(f"Warning: {path.name} produced no text.")
                continue
            fragments.append((path.name, extracted))
        except ExtractionError as exc:
            print(exc)

    if not fragments:
        print("No extractable text from any file.")
        sys.exit(1)

    merged = merge_texts(fragments)
    write_text(args.output, merged)
    for filename, _ in fragments:
        print(f"  included: {filename}")
    print(f"Merged text written to: {args.output}")


if __name__ == "__main__":
    main()
