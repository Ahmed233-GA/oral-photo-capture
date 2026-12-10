import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.database import get_db
from app.models import OralPhoto, PhotoSession, User
from app.oauth2 import get_current_user
from app.poses import VALID_POSE_KEYS
from app.rate_limit import limiter
from app.schemas import OralPhotoRead
from app.storage import StorageBackend, ValidatedImage, get_storage, validate_uploaded_image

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


def _verify_session_writable(db: Session, session_id: uuid.UUID, user_id: int) -> None:
    """Check ownership and status in a brief read transaction, then release it before I/O."""
    try:
        session_obj = db.get(PhotoSession, session_id)
        if session_obj is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Photo session not found.",
            )
        if session_obj.user_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to upload to this session.",
            )
        if session_obj.status == "submitted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot modify photos after a session has been submitted.",
            )
    finally:
        db.rollback()


def _upsert_photo_record(
    db: Session,
    session_id: uuid.UUID,
    user_id: int,
    pose_key: str,
    new_storage_key: str,
    validated: ValidatedImage,
    storage: StorageBackend,
) -> tuple[OralPhoto, str | None]:
    """Atomically upsert photo metadata under a row lock on the parent session."""
    old_storage_key: str | None = None
    try:
        fresh_session = db.scalar(
            select(PhotoSession).where(PhotoSession.id == session_id).with_for_update()
        )
        if fresh_session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Photo session not found.",
            )
        if fresh_session.user_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to upload to this session.",
            )
        if fresh_session.status == "submitted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot modify photos after a session has been submitted.",
            )

        old_storage_key = db.scalar(
            select(OralPhoto.storage_key).where(
                OralPhoto.session_id == session_id,
                OralPhoto.pose_key == pose_key,
            )
        )

        now = datetime.now(UTC)
        upsert_stmt = (
            pg_insert(OralPhoto)
            .values(
                id=uuid.uuid4(),
                session_id=session_id,
                user_id=user_id,
                pose_key=pose_key,
                storage_key=new_storage_key,
                mime_type=validated.mime_type,
                size_bytes=validated.size_bytes,
                width_px=validated.width_px,
                height_px=validated.height_px,
                created_at=now,
                updated_at=now,
            )
            .on_conflict_do_update(
                constraint="uq_oral_photos_session_pose",
                set_={
                    "storage_key": new_storage_key,
                    "mime_type": validated.mime_type,
                    "size_bytes": validated.size_bytes,
                    "width_px": validated.width_px,
                    "height_px": validated.height_px,
                    "updated_at": now,
                },
            )
            .returning(OralPhoto.id)
        )
        photo_id = db.execute(upsert_stmt).scalar_one()
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        storage.delete(new_storage_key)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Concurrent photo upload conflict. Please retry.",
        ) from exc
    except Exception:
        db.rollback()
        storage.delete(new_storage_key)
        raise

    photo = db.get(OralPhoto, photo_id)
    if photo is None:
        raise RuntimeError("Persisted oral photo could not be reloaded.")
    return photo, old_storage_key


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

    # 1. Verify ownership/status in threadpool without holding an open DB transaction.
    await run_in_threadpool(_verify_session_writable, db, session_id, current_user.id)

    # 2. Stream untrusted upload asynchronously, then offload Pillow CPU work to threadpool.
    raw_bytes = await _read_upload_with_limit(file, settings.max_upload_bytes)
    await file.close()
    validated = await run_in_threadpool(
        validate_uploaded_image,
        raw_bytes,
        settings.max_upload_bytes,
    )

    # 3. Persist file with UUIDv4 storage_key outside open DB transaction.
    new_storage_key = await run_in_threadpool(
        storage.save,
        validated.raw_bytes,
        validated.extension,
    )

    # 4. Atomically upsert metadata in a short locked DB transaction (offloaded).
    photo, old_storage_key = await run_in_threadpool(
        _upsert_photo_record,
        db,
        session_id,
        current_user.id,
        normalized_pose,
        new_storage_key,
        validated,
        storage,
    )

    # 5. Clean up replaced file AFTER DB commit succeeds (zero orphan files).
    if old_storage_key and old_storage_key != new_storage_key:
        await run_in_threadpool(storage.delete, old_storage_key)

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
