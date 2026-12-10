import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import PhotoSession, User
from app.oauth2 import get_current_user
from app.poses import REQUIRED_POSE_KEYS
from app.schemas import PhotoSessionCreate, PhotoSessionRead

router = APIRouter(prefix="/sessions", tags=["Photo Sessions"])


def _get_owned_session(
    db: Session,
    session_id: uuid.UUID,
    current_user: User,
) -> PhotoSession:
    stmt = (
        select(PhotoSession)
        .options(selectinload(PhotoSession.photos))
        .where(PhotoSession.id == session_id)
    )
    session_obj = db.scalar(stmt)
    if session_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Photo session not found.",
        )
    if session_obj.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this photo session.",
        )
    return session_obj


@router.post(
    "",
    response_model=PhotoSessionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_or_resume_session(
    payload: PhotoSessionCreate | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PhotoSession:
    data = payload or PhotoSessionCreate()

    if not data.force_new:
        existing_stmt = (
            select(PhotoSession)
            .options(selectinload(PhotoSession.photos))
            .where(
                PhotoSession.user_id == current_user.id,
                PhotoSession.status == "in_progress",
            )
            .order_by(PhotoSession.created_at.desc())
            .limit(1)
        )
        existing = db.scalar(existing_stmt)
        if existing is not None:
            return existing

    new_session = PhotoSession(
        user_id=current_user.id,
        status="in_progress",
        notes=data.notes.strip() if data.notes else None,
    )
    db.add(new_session)
    db.commit()

    return _get_owned_session(db, new_session.id, current_user)


@router.get("/me", response_model=list[PhotoSessionRead])
def list_my_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[PhotoSession]:
    stmt = (
        select(PhotoSession)
        .options(selectinload(PhotoSession.photos))
        .where(PhotoSession.user_id == current_user.id)
        .order_by(PhotoSession.created_at.desc())
    )
    return list(db.scalars(stmt).all())


@router.get("/{session_id}", response_model=PhotoSessionRead)
def get_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PhotoSession:
    return _get_owned_session(db, session_id, current_user)


@router.post("/{session_id}/submit", response_model=PhotoSessionRead)
def submit_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PhotoSession:
    session_obj = _get_owned_session(db, session_id, current_user)
    if session_obj.status == "submitted":
        return session_obj

    captured_keys = {photo.pose_key for photo in session_obj.photos}
    missing_keys = [key for key in REQUIRED_POSE_KEYS if key not in captured_keys]
    if missing_keys:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot submit session. Missing required poses: {', '.join(missing_keys)}",
        )

    session_obj.status = "submitted"
    session_obj.submitted_at = datetime.now(UTC)
    db.commit()
    return _get_owned_session(db, session_obj.id, current_user)
