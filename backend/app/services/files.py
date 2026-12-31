"""Upload validation: size, magic bytes, image re-encoding (strips EXIF/GPS), PDF active-content checks,
optional ClamAV scan, and OCR text extraction."""
import hashlib
import io
import re
import socket
import struct

from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from ..config import get_settings

Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard

ALLOWED = {"image/jpeg", "image/png", "image/webp", "application/pdf"}
PDF_DANGEROUS = (b"/JavaScript", b"/JS", b"/Launch", b"/EmbeddedFile", b"/OpenAction", b"/RichMedia", b"/XFA")


class UploadRejected(ValueError):
    pass


def sniff_mime(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    return None


def safe_filename(name: str | None) -> str:
    base = re.sub(r"[^A-Za-z0-9._ -]", "_", (name or "document").split("/")[-1].split("\\")[-1])
    return base[:120] or "document"


def clamav_scan(data: bytes) -> None:
    """Scans with clamd over TCP when CLAMAV_HOST is set (e.g. a ClamAV sidecar). No-op otherwise."""
    import os

    host = os.getenv("CLAMAV_HOST")
    if not host:
        return
    port = int(os.getenv("CLAMAV_PORT", "3310"))
    with socket.create_connection((host, port), timeout=20) as s:
        s.sendall(b"zINSTREAM\0")
        for i in range(0, len(data), 8192):
            chunk = data[i : i + 8192]
            s.sendall(struct.pack("!L", len(chunk)) + chunk)
        s.sendall(struct.pack("!L", 0))
        reply = s.recv(1024)
    if b"FOUND" in reply:
        raise UploadRejected("The file failed the malware scan.")


def validate_upload(data: bytes, declared_name: str | None) -> tuple[bytes, str, str]:
    """Returns (clean_bytes, mime_type, sha256 of the original). Raises UploadRejected."""
    settings = get_settings()
    if not data:
        raise UploadRejected("The file is empty.")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise UploadRejected(f"The file is larger than {settings.max_upload_mb} MB.")
    mime = sniff_mime(data)
    if mime not in ALLOWED:
        raise UploadRejected("Only JPEG, PNG, WebP images and PDF files are accepted.")
    digest = hashlib.sha256(data).hexdigest()
    clamav_scan(data)

    if mime == "application/pdf":
        if any(marker in data for marker in PDF_DANGEROUS):
            raise UploadRejected("This PDF contains scripts or embedded files and was blocked for safety.")
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise UploadRejected("Password-protected PDFs are not supported.")
            if len(reader.pages) > 20:
                raise UploadRejected("PDFs longer than 20 pages are not supported.")
        except PdfReadError as exc:
            raise UploadRejected("The PDF could not be read.") from exc
        return data, mime, digest

    try:
        img = Image.open(io.BytesIO(data))
        img.verify()
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)  # keep the orientation, drop the metadata
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise UploadRejected("The image could not be read.") from exc
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    longest = max(img.size)
    if longest > 2400:
        img.thumbnail((2400, 2400))
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=88)  # re-encoding removes EXIF (incl. GPS) and any trailing payload
    return out.getvalue(), "image/jpeg", digest


def ocr_text(data: bytes, mime: str) -> str:
    """Best-effort OCR/text extraction. Returns '' when unavailable; the vision model still reads the image."""
    if not get_settings().ocr_enabled:
        return ""
    try:
        if mime == "application/pdf":
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join((p.extract_text() or "") for p in reader.pages[:10])
            return text[:20000]
        import pytesseract

        img = Image.open(io.BytesIO(data)).convert("L")
        return pytesseract.image_to_string(img, lang="eng", timeout=30)[:20000]
    except Exception:  # OCR is a hint only; never fail the upload because of it
        return ""
