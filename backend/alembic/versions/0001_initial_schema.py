"""Create users, photo_sessions, and oral_photos tables.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-10 18:30:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("full_name", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "photo_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column(
            "status",
            sa.Text(),
            server_default=sa.text("'in_progress'"),
            nullable=False,
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('in_progress', 'submitted')",
            name="ck_photo_sessions_status",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_photo_sessions_user_id", "photo_sessions", ["user_id"], unique=False)

    op.create_table(
        "oral_photos",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("pose_key", sa.Text(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("mime_type", sa.Text(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("width_px", sa.Integer(), nullable=False),
        sa.Column("height_px", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("size_bytes > 0", name="ck_oral_photos_size_bytes_pos"),
        sa.CheckConstraint("width_px > 0", name="ck_oral_photos_width_px_pos"),
        sa.CheckConstraint("height_px > 0", name="ck_oral_photos_height_px_pos"),
        sa.ForeignKeyConstraint(["session_id"], ["photo_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id", "pose_key", name="uq_oral_photos_session_pose"),
        sa.UniqueConstraint("storage_key", name="uq_oral_photos_storage_key"),
    )
    op.create_index("ix_oral_photos_session_id", "oral_photos", ["session_id"], unique=False)
    op.create_index("ix_oral_photos_user_id", "oral_photos", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_oral_photos_user_id", table_name="oral_photos")
    op.drop_index("ix_oral_photos_session_id", table_name="oral_photos")
    op.drop_table("oral_photos")
    op.drop_index("ix_photo_sessions_user_id", table_name="photo_sessions")
    op.drop_table("photo_sessions")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
