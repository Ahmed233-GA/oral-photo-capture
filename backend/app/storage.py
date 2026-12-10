import os
import re
import uuid
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from typing import Protocol

from fastapi import Depends, HTTPException, status
from PIL import Image, UnidentifiedImageError

from app.config import Settings, get_settings

# Guard against decompression bomb attacks (e.g. 50M+ pixel malicious PNG).
Image.MAX_IMAGE_PIXELS = 40_000_000

ALLOWED_FORMATS: dict[str, tuple[str, str]] = {
    "JPEG": ("image/jpeg", ".jpg"),
    "PNG": ("image/png", ".png"),
    "WEBP": ("image/webp", ".webp"),
}

_SAFE_STORAGE_KEY_RE = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp)$")


@dataclass(frozen=True, slots=True)
class ValidatedImage:
    raw_bytes: bytes
    mime_type: str
    extension: str
    width_px: int
    height_px: int
    size_bytes: int


def _has_allowed_magic_bytes(data: bytes) -> bool:
    if data.startswith(b"\xff\xd8\xff"):
        return True
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return True
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True
    return False


def validate_uploaded_image(raw_bytes: bytes, max_bytes: int) -> ValidatedImage:
    size_bytes = len(raw_bytes)
    if size_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if size_bytes > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
        )
    if not _has_allowed_magic_bytes(raw_bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or invalid image file. Allowed formats: JPEG, PNG, WebP.",
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            detected_format = (img.format or "").upper()
            if detected_format not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Unsupported image format. Allowed formats: JPEG, PNG, WebP.",
                )
            img.verify()

        with Image.open(BytesIO(raw_bytes)) as img:
            img.load()
            width_px, height_px = img.size
            if width_px <= 0 or height_px <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Image has invalid dimensions.",
                )
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File is not a valid readable JPEG, PNG, or WebP image.",
        ) from exc

    mime_type, extension = ALLOWED_FORMATS[detected_format]
    return ValidatedImage(
        raw_bytes=raw_bytes,
        mime_type=mime_type,
        extension=extension,
        width_px=width_px,
        height_px=height_px,
        size_bytes=size_bytes,
    )


class StorageBackend(Protocol):
    """Swappable storage adapter protocol.

    Default implementation stores UUIDv4 files on local disk / Docker volume.
    Swap with an S3/GCS implementation in get_storage() without editing routers.
    """

    def save(self, data: bytes, extension: str) -> str: ...

    def resolve_path(self, storage_key: str) -> Path: ...

    def delete(self, storage_key: str) -> None: ...


class LocalDiskStorage:
    def __init__(self, base_dir: Path) -> None:
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, storage_key: str) -> Path:
        if not _SAFE_STORAGE_KEY_RE.match(storage_key):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid storage key.",
            )
        candidate = (self.base_dir / storage_key).resolve()
        if not candidate.is_relative_to(self.base_dir):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid storage path.",
            )
        return candidate

    def save(self, data: bytes, extension: str) -> str:
        storage_key = f"{uuid.uuid4().hex}{extension}"
        target = self._safe_path(storage_key)
        temp_target = self.base_dir / f".tmp-{uuid.uuid4().hex}"
        try:
            with open(temp_target, "wb") as handle:
                handle.write(data)
            os.replace(temp_target, target)
        except Exception:
            temp_target.unlink(missing_ok=True)
            raise
        return storage_key

    def resolve_path(self, storage_key: str) -> Path:
        path = self._safe_path(storage_key)
        if not path.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Stored image file was not found.",
            )
        return path

    def delete(self, storage_key: str) -> None:
        try:
            path = self._safe_path(storage_key)
        except HTTPException:
            return
        path.unlink(missing_ok=True)


def get_storage(settings: Settings = Depends(get_settings)) -> StorageBackend:
    return LocalDiskStorage(settings.upload_dir)
