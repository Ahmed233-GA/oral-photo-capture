import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import OralPhoto, PhotoSession, User
from app.oauth2 import get_current_user
from app.poses import VALID_POSE_KEYS
from app.rate_limit import limiter
from app.schemas import OralPhotoRead
from app.storage import StorageBackend, get_storage, validate_uploaded_image

router = APIRouter(tags=["Oral Photos"])


async def _read_upload_with_limit(upload: UploadFile, max_bytes: int) -> bytes:
    """Read upload stream in chunks and abort early if payload exceeds max_bytes."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024

    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)

    return b"".join(chunks)


@router.post(
    "/sessions/{session_id}/photos",
    response_model=OralPhotoRead,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("60/minute")
async def upload_session_photo(
    request: Request,
    session_id: uuid.UUID,
    pose_key: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage),
) -> OralPhoto:
    normalized_pose = pose_key.strip()
    if normalized_pose not in VALID_POSE_KEYS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown pose_key '{normalized_pose}'.",
        )

    # 1. Verify ownership and status in a brief read transaction, then release transaction
    #    before performing disk I/O so Postgres rows are never locked during file writes.
    session_obj = db.get(PhotoSession, session_id)
    if session_obj is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Photo session not found.",
        )
    if session_obj.user_id != current_user.id:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to upload to this session.",
        )
    if session_obj.status == "submitted":
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify photos after a session has been submitted.",
        )
    db.rollback()

    # 2. Read and validate untrusted binary image outside any DB transaction.
    raw_bytes = await _read_upload_with_limit(file, settings.max_upload_bytes)
    await file.close()
    validated = validate_uploaded_image(raw_bytes, settings.max_upload_bytes)

    # 3. Persist file with UUIDv4 storage_key outside open DB transaction.
    new_storage_key = storage.save(validated.raw_bytes, validated.extension)
    old_storage_key: str | None = None

    # 4. Upsert photo metadata inside a short DB transaction.
    try:
        fresh_session = db.get(PhotoSession, session_id)
        if fresh_session is None or fresh_session.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Photo session not found.",
            )
        if fresh_session.status == "submitted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot modify photos after a session has been submitted.",
            )

        existing_photo = db.scalar(
            select(OralPhoto).where(
                OralPhoto.session_id == session_id,
                OralPhoto.pose_key == normalized_pose,
            )
        )

        now = datetime.now(UTC)
        if existing_photo is not None:
            old_storage_key = existing_photo.storage_key
            existing_photo.storage_key = new_storage_key
            existing_photo.mime_type = validated.mime_type
            existing_photo.size_bytes = validated.size_bytes
            existing_photo.width_px = validated.width_px
            existing_photo.height_px = validated.height_px
            existing_photo.updated_at = now
            photo = existing_photo
        else:
            photo = OralPhoto(
                session_id=session_id,
                user_id=current_user.id,
                pose_key=normalized_pose,
                storage_key=new_storage_key,
                mime_type=validated.mime_type,
                size_bytes=validated.size_bytes,
                width_px=validated.width_px,
                height_px=validated.height_px,
                created_at=now,
                updated_at=now,
            )
            db.add(photo)

        db.commit()
        db.refresh(photo)
    except Exception:
        db.rollback()
        storage.delete(new_storage_key)
        raise

    # 5. Clean up replaced file AFTER DB commit succeeds (zero orphan files).
    if old_storage_key and old_storage_key != new_storage_key:
        storage.delete(old_storage_key)

    return photo


@router.get("/photos/{photo_id}/file")
def download_photo_file(
    photo_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageBackend = Depends(get_storage),
) -> FileResponse:
    photo = db.get(OralPhoto, photo_id)
    if photo is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Photo not found.",
        )
    if photo.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this photo.",
        )

    file_path = storage.resolve_path(photo.storage_key)
    return FileResponse(
        path=file_path,
        media_type=photo.mime_type,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(
    photo_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageBackend = Depends(get_storage),
) -> None:
    photo = db.get(OralPhoto, photo_id)
    if photo is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Photo not found.",
        )
    if photo.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to delete this photo.",
        )

    session_obj = db.get(PhotoSession, photo.session_id)
    if session_obj is not None and session_obj.status == "submitted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete photos from a submitted session.",
        )

    storage_key = photo.storage_key
    db.delete(photo)
    db.commit()

    # Delete disk file after DB commit so disk I/O never holds a DB transaction open.
    storage.delete(storage_key)
