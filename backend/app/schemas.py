import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, computed_field


class ErrorResponse(BaseModel):
    detail: str


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class PoseDefinition(BaseModel):
    pose_key: str
    title: str
    patient_instruction: str
    tips: list[str]
    guide_image_url: str
    required: bool
    sort_order: int


class PhotoSessionCreate(BaseModel):
    notes: str | None = Field(default=None, max_length=500)
    force_new: bool = False


class OralPhotoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    user_id: int
    pose_key: str
    mime_type: str
    size_bytes: int
    width_px: int
    height_px: int
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def file_url(self) -> str:
        return f"/api/v1/photos/{self.id}/file"


class PhotoSessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: int
    status: str
    notes: str | None
    created_at: datetime
    submitted_at: datetime | None
    photos: list[OralPhotoRead] = Field(default_factory=list)
