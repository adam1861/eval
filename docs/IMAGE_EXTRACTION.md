# Image Extraction and OCR Feature

## Overview

This document describes the image extraction and OCR (Optical Character Recognition) feature added to EFAIX's text extraction pipeline. This feature enables the system to extract text content from images embedded in uploaded course materials (PDF, DOCX, and PPTX files).

## Problem Statement

When users upload course materials containing images (such as screenshots of code, diagrams with text labels, or scanned documents), the original text extraction process would only extract regular text content. Any text embedded within images was lost, resulting in incomplete quiz generation.

## Solution

We implemented OCR-based text extraction using Tesseract OCR to extract text from images embedded in uploaded documents. The solution:

1. **Extracts images** from PDF, DOCX, and PPTX files
2. **Performs OCR** on each extracted image using Tesseract
3. **Appends image text** to the regular document text, labeled with `[Image N]:` markers
4. **Gracefully degrades** if OCR dependencies are not installed

## Technical Implementation

### New Dependencies

The following dependencies were added to `backend/requirements.txt`:

```
Pillow>=11.0.0      # Image processing library
pytesseract>=0.3.13  # Python wrapper for Tesseract OCR
PyMuPDF>=1.25.0      # PDF image extraction (more reliable than PyPDF2 for images)
```

**System Requirement**: Tesseract OCR must be installed on the system. See installation instructions below.

### Modified Files

#### `backend/questions generator/files_to_text.py`

The main extraction module was enhanced with the following functions:

| Function | Description |
|----------|-------------|
| `_ocr_image()` | Core OCR function that processes image bytes and returns extracted text |
| `_extract_images_from_pdf_page()` | Extracts images from PDF pages using PyMuPDF |
| `_extract_images_from_docx()` | Extracts images from DOCX files via document relationships |
| `_extract_images_from_pptx_slide()` | Extracts images from PowerPoint slides |

### How It Works

#### PDF Files
1. Uses PyMuPDF (fitz) to iterate through each page
2. Extracts all images from each page using `page.get_images()`
3. Runs OCR on each image and appends results to page content

#### DOCX Files
1. Opens the document and iterates through part relationships
2. Identifies image relationships and extracts image blobs
3. Runs OCR on each image and appends to document content

#### PPTX Files
1. Iterates through slides and shapes
2. Identifies picture shapes (shape_type == 13)
3. Extracts image blobs and runs OCR
4. Appends OCR text to slide content

### Image Filtering

To avoid processing irrelevant images (icons, decorations), the system:

- **Skips small images**: Images smaller than 50x50 pixels are ignored
- **Requires minimum text**: OCR output must be at least 10 characters to be included

### Graceful Degradation

The feature is designed to work optionally:

```python
try:
    from PIL import Image
    import pytesseract
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False
```

If OCR dependencies are not installed, the system continues to work with standard text extraction only.

## Installation

### 1. Install Python Dependencies

```bash
pip install Pillow pytesseract PyMuPDF
```

### 2. Install Tesseract OCR

#### Ubuntu/Debian
```bash
sudo apt-get update
sudo apt-get install tesseract-ocr
```

#### macOS
```bash
brew install tesseract
```

#### Windows
Download and install from: https://github.com/UB-Mannheim/tesseract/wiki

#### Render.com Deployment
Add to your `render.yaml` or build command:
```yaml
buildCommand: apt-get update && apt-get install -y tesseract-ocr && pip install -r requirements.txt
```

## Output Format

Extracted image text is labeled and appended to regular content:

```
--- Page 1 ---
Regular text content from the page...

[Image 1]: Text extracted from the first image on this page

[Image 2]: Text extracted from the second image

--- Page 2 ---
More regular text...
```

## Configuration

The following constants can be adjusted in `files_to_text.py`:

| Constant | Default | Description |
|----------|---------|-------------|
| `MIN_IMAGE_SIZE` | 50 | Minimum image dimension (width or height) in pixels |
| `MIN_OCR_TEXT_LENGTH` | 10 | Minimum characters for OCR text to be included |

## Limitations

1. **OCR Accuracy**: Depends on image quality and Tesseract capabilities
2. **Performance**: OCR adds processing time, especially for image-heavy documents
3. **Language Support**: Currently configured for English (`lang="eng"`)
4. **Handwriting**: May not work well with handwritten content

## Future Improvements

- Add support for multiple languages via configuration
- Implement image preprocessing for better OCR accuracy
- Add support for AI-based image analysis (describe images contextually)
- Cache OCR results to improve performance on repeated processing

## Testing

To verify the feature works:

1. Create a PDF/DOCX/PPTX with embedded screenshots containing text
2. Upload the file to EFAIX
3. Verify the generated quiz includes questions from image content

## Troubleshooting

### "OCR_AVAILABLE is False"
- Ensure Pillow and pytesseract are installed: `pip install Pillow pytesseract`
- Verify Tesseract is installed and in PATH: `tesseract --version`

### No text extracted from images
- Check image size meets minimum threshold (50x50 pixels)
- Verify image quality is sufficient for OCR
- Test with a simple screenshot of clear text

### "PYMUPDF_AVAILABLE is False" (PDF images not extracted)
- Install PyMuPDF: `pip install PyMuPDF`
