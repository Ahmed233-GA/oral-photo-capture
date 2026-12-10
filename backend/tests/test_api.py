from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

import jwt
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import Engine, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings
from app.database import get_db
from app.main import create_app
from app.models import OralPhoto, PhotoSession, User
from app.poses import REQUIRED_POSE_KEYS
from app.rate_limit import limiter
from app.storage import LocalDiskStorage, get_storage


def make_image_bytes(
    fmt: str = "JPEG",
    size: tuple[int, int] = (320, 240),
    color: tuple[int, int, int] = (30, 120, 180),
) -> bytes:
    buf = BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


def register_and_login(
    client: TestClient,
    email: str,
    full_name: str,
    password: str = "StrongPass123!",
) -> tuple[dict, dict[str, str]]:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": password},
    )
    assert reg_res.status_code == 201, reg_res.text
    reg_data = reg_res.json()
    assert "password_hash" not in reg_data
    assert reg_data["email"] == email.lower()

    login_res = client.post(
        "/api/v1/auth/login",
        data={"username": email, "password": password},
    )
    assert login_res.status_code == 200, login_res.text
    token = login_res.json()["access_token"]
    return reg_data, {"Authorization": f"Bearer {token}"}


def test_health_and_readiness(client: TestClient) -> None:
    health = client.get("/healthz")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    ready = client.get("/readyz")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ready", "database": "ok"}


def test_auth_register_login_me_and_duplicate_conflict(
    client: TestClient,
    db_session: Session,
) -> None:
    user_data, headers = register_and_login(client, "PatientA@Example.com", "Patient Alpha")

    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["id"] == user_data["id"]
    assert "password_hash" not in me_res.json()

    dup_res = client.post(
        "/api/v1/auth/register",
        json={"email": "patienta@example.com", "full_name": "Dup", "password": "StrongPass123!"},
    )
    assert dup_res.status_code == 409

    bad_login = client.post(
        "/api/v1/auth/login",
        data={"username": "patienta@example.com", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    user_count = db_session.scalar(select(func.count(User.id)))
    assert user_count == 1


def test_list_poses_returns_five_defaults(client: TestClient) -> None:
    res = client.get("/api/v1/poses")
    assert res.status_code == 200
    poses = res.json()
    assert len(poses) == 5
    assert [p["pose_key"] for p in poses] == list(REQUIRED_POSE_KEYS)


def test_session_create_resume_upload_retake_delete_and_submit(
    client: TestClient,
    db_session: Session,
    upload_dir: Path,
) -> None:
    _, headers = register_and_login(client, "patient1@example.com", "Patient One")

    # Create session and confirm second POST resumes same in_progress session
    s1 = client.post("/api/v1/sessions", headers=headers)
    assert s1.status_code == 201
    session_id = s1.json()["id"]

    s2 = client.post("/api/v1/sessions", headers=headers)
    assert s2.status_code == 201
    assert s2.json()["id"] == session_id

    # Upload JPEG, PNG, WebP across poses
    jpeg_bytes = make_image_bytes("JPEG", (400, 300), (20, 90, 140))
    png_bytes = make_image_bytes("PNG", (350, 250), (40, 160, 120))
    webp_bytes = make_image_bytes("WEBP", (300, 200), (100, 80, 160))

    r_front = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("../../evil.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert r_front.status_code == 201, r_front.text
    front_photo = r_front.json()
    assert front_photo["mime_type"] == "image/jpeg"
    assert front_photo["width_px"] == 400
    assert front_photo["height_px"] == 300
    assert "storage_key" not in front_photo

    # Verify UUIDv4 filename on disk (client filename completely discarded)
    files_on_disk = list(upload_dir.iterdir())
    assert len(files_on_disk) == 1
    first_filename = files_on_disk[0].name
    assert "evil" not in first_filename
    assert first_filename.endswith(".jpg")

    # Retake same pose_key -> must replace row + delete old file (zero orphans)
    retake_bytes = make_image_bytes("PNG", (500, 400), (220, 100, 50))
    r_retake = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("retake.png", retake_bytes, "image/png")},
    )
    assert r_retake.status_code == 201, r_retake.text
    assert r_retake.json()["id"] == front_photo["id"]
    assert r_retake.json()["mime_type"] == "image/png"
    assert r_retake.json()["width_px"] == 500

    files_after_retake = list(upload_dir.iterdir())
    assert len(files_after_retake) == 1
    assert files_after_retake[0].name != first_filename
    assert files_after_retake[0].name.endswith(".png")

    # Download protected photo file and verify headers + valid decodable sanitized PNG
    dl = client.get(f"/api/v1/photos/{front_photo['id']}/file", headers=headers)
    assert dl.status_code == 200
    assert dl.headers["cache-control"] == "private, no-store"
    assert dl.headers["x-content-type-options"] == "nosniff"
    assert dl.headers["content-type"] == "image/png"
    with Image.open(BytesIO(dl.content)) as downloaded_img:
        assert downloaded_img.size == (500, 400)
        assert downloaded_img.format == "PNG"

    # Incomplete submit must fail with 400 listing missing poses
    incomplete_submit = client.post(f"/api/v1/sessions/{session_id}/submit", headers=headers)
    assert incomplete_submit.status_code == 400
    assert "upper_arch" in incomplete_submit.json()["detail"]

    # Upload remaining 4 poses (testing PNG + WebP + JPEG)
    remaining_payloads = [
        ("upper_arch", "upper.png", png_bytes, "image/png"),
        ("lower_arch", "lower.webp", webp_bytes, "image/webp"),
        ("left_buccal", "left.jpg", jpeg_bytes, "image/jpeg"),
        ("right_buccal", "right.jpg", jpeg_bytes, "image/jpeg"),
    ]
    uploaded_ids = {}
    for pose_key, fname, content, ctype in remaining_payloads:
        res = client.post(
            f"/api/v1/sessions/{session_id}/photos",
            headers=headers,
            data={"pose_key": pose_key},
            files={"file": (fname, content, ctype)},
        )
        assert res.status_code == 201, res.text
        uploaded_ids[pose_key] = res.json()["id"]

    # Test delete + re-upload cleanly deletes disk file and DB row
    del_res = client.delete(f"/api/v1/photos/{uploaded_ids['right_buccal']}", headers=headers)
    assert del_res.status_code == 204
    assert len(list(upload_dir.iterdir())) == 4

    reupload = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "right_buccal"},
        files={"file": ("right2.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert reupload.status_code == 201
    assert len(list(upload_dir.iterdir())) == 5

    # Submit complete session -> 200 & persisted in PostgreSQL
    submit_res = client.post(f"/api/v1/sessions/{session_id}/submit", headers=headers)
    assert submit_res.status_code == 200, submit_res.text
    submitted = submit_res.json()
    assert submitted["status"] == "submitted"
    assert submitted["submitted_at"] is not None
    assert len(submitted["photos"]) == 5

    # Modifying a submitted session is blocked (409)
    post_submit_upload = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("late.jpg", jpeg_bytes, "image/jpeg")},
    )
    assert post_submit_upload.status_code == 409

    # Verify PostgreSQL row counts directly
    assert db_session.scalar(select(func.count(PhotoSession.id))) == 1
    assert db_session.scalar(select(func.count(OralPhoto.id))) == 5


def test_upload_rejects_spoofed_file_oversized_file_and_unknown_pose(
    client: TestClient,
    upload_dir: Path,
) -> None:
    _, headers = register_and_login(client, "validator@example.com", "Validator User")
    session_id = client.post("/api/v1/sessions", headers=headers).json()["id"]

    # Spoofed .jpg containing plain text
    spoof_res = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("spoofed.jpg", b"this is not really a jpeg image", "image/jpeg")},
    )
    assert spoof_res.status_code == 400
    assert len(list(upload_dir.iterdir())) == 0

    # Oversized payload (> 1 MB test limit)
    huge_payload = b"\xff\xd8\xff" + (b"0" * (1024 * 1024 + 128))
    oversize_res = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("huge.jpg", huge_payload, "image/jpeg")},
    )
    assert oversize_res.status_code == 413
    assert len(list(upload_dir.iterdir())) == 0

    # Unknown pose_key
    valid_jpeg = make_image_bytes("JPEG")
    bad_pose_res = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "invalid_pose"},
        files={"file": ("ok.jpg", valid_jpeg, "image/jpeg")},
    )
    assert bad_pose_res.status_code == 400
    assert len(list(upload_dir.iterdir())) == 0


def test_idor_protection_blocks_cross_user_access(client: TestClient) -> None:
    _, headers_a = register_and_login(client, "alice@example.com", "Alice Patient")
    _, headers_b = register_and_login(client, "bob@example.com", "Bob Intruder")

    session_a = client.post("/api/v1/sessions", headers=headers_a).json()["id"]
    photo_a = client.post(
        f"/api/v1/sessions/{session_a}/photos",
        headers=headers_a,
        data={"pose_key": "front_bite"},
        files={"file": ("alice.jpg", make_image_bytes("JPEG"), "image/jpeg")},
    ).json()["id"]

    # Unauthenticated access -> 401
    assert client.get(f"/api/v1/photos/{photo_a}/file").status_code == 401

    # User B cannot read, upload to, download, delete, or submit User A's resources -> 403
    assert client.get(f"/api/v1/sessions/{session_a}", headers=headers_b).status_code == 403
    assert client.get(f"/api/v1/photos/{photo_a}/file", headers=headers_b).status_code == 403
    assert client.delete(f"/api/v1/photos/{photo_a}", headers=headers_b).status_code == 403
    assert client.post(f"/api/v1/sessions/{session_a}/submit", headers=headers_b).status_code == 403
    assert (
        client.post(
            f"/api/v1/sessions/{session_a}/photos",
            headers=headers_b,
            data={"pose_key": "upper_arch"},
            files={"file": ("intruder.jpg", make_image_bytes("JPEG"), "image/jpeg")},
        ).status_code
        == 403
    )

    # User B's own /sessions/me list must not include User A's session
    b_sessions = client.get("/api/v1/sessions/me", headers=headers_b)
    assert b_sessions.status_code == 200
    assert b_sessions.json() == []


def test_exif_auto_orientation_and_metadata_stripping(client: TestClient) -> None:
    _, headers = register_and_login(client, "exifpatient@example.com", "Exif Patient")
    session_id = client.post("/api/v1/sessions", headers=headers).json()["id"]

    # Create a 400x200 JPEG tagged with EXIF Orientation=6 (90 deg CW -> 200x400 upright)
    # plus sensitive camera model tags that must be completely stripped.
    img = Image.new("RGB", (400, 200), color=(45, 130, 175))
    exif = img.getexif()
    exif[274] = 6  # Orientation: Rotate 90 CW
    exif[271] = "PrivatePhoneMaker"
    exif[272] = "PrivatePhoneModel"
    buf = BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    raw_with_exif = buf.getvalue()
    assert b"PrivatePhoneMaker" in raw_with_exif

    upload_res = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("rotated_phone.jpg", raw_with_exif, "image/jpeg")},
    )
    assert upload_res.status_code == 201, upload_res.text
    photo = upload_res.json()
    # Transposed upright dimensions: 200x400
    assert photo["width_px"] == 200
    assert photo["height_px"] == 400

    dl = client.get(f"/api/v1/photos/{photo['id']}/file", headers=headers)
    assert dl.status_code == 200
    assert b"PrivatePhoneMaker" not in dl.content
    assert b"PrivatePhoneModel" not in dl.content
    with Image.open(BytesIO(dl.content)) as saved_img:
        assert saved_img.size == (200, 400)
        assert len(saved_img.getexif()) == 0


def test_jwt_rejects_expired_and_wrong_audience_and_truncated_png(
    client: TestClient,
    test_settings: Settings,
) -> None:
    user, headers = register_and_login(client, "jwtcheck@example.com", "JWT Checker")

    now = datetime.now(UTC)
    expired_token = jwt.encode(
        {
            "sub": str(user["id"]),
            "iss": test_settings.jwt_issuer,
            "aud": test_settings.jwt_audience,
            "type": "access",
            "iat": int((now - timedelta(hours=2)).timestamp()),
            "exp": int((now - timedelta(hours=1)).timestamp()),
        },
        test_settings.jwt_secret_key,
        algorithm=test_settings.jwt_algorithm,
    )
    expired_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired_res.status_code == 401

    wrong_aud_token = jwt.encode(
        {
            "sub": str(user["id"]),
            "iss": test_settings.jwt_issuer,
            "aud": "other-service-api",
            "type": "access",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(hours=1)).timestamp()),
        },
        test_settings.jwt_secret_key,
        algorithm=test_settings.jwt_algorithm,
    )
    assert (
        client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {wrong_aud_token}"},
        ).status_code
        == 401
    )

    # Truncated PNG (valid PNG magic header, corrupted body) -> 400
    session_id = client.post("/api/v1/sessions", headers=headers).json()["id"]
    truncated_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRcorrupt"
    bad_png = client.post(
        f"/api/v1/sessions/{session_id}/photos",
        headers=headers,
        data={"pose_key": "front_bite"},
        files={"file": ("broken.png", truncated_png, "image/png")},
    )
    assert bad_png.status_code == 400


def test_login_rate_limiting_enforced_when_enabled(client: TestClient) -> None:
    register_and_login(client, "ratelimit@example.com", "Rate Limited")
    limiter.reset()
    limiter.enabled = True
    try:
        statuses = []
        for _ in range(16):
            res = client.post(
                "/api/v1/auth/login",
                data={"username": "ratelimit@example.com", "password": "WrongPassword!"},
            )
            statuses.append(res.status_code)
        assert 429 in statuses, f"Expected 429 Too Many Requests, got {statuses}"
    finally:
        limiter.enabled = False
        limiter.reset()


def test_concurrent_same_pose_upload_leaves_single_row_and_zero_orphans(
    migrated_engine: Engine,
    test_settings: Settings,
    upload_dir: Path,
) -> None:
    with migrated_engine.begin() as conn:
        conn.execute(
            text("TRUNCATE TABLE oral_photos, photo_sessions, users RESTART IDENTITY CASCADE")
        )

    session_factory = sessionmaker(
        bind=migrated_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    app = create_app(settings=test_settings)
    storage = LocalDiskStorage(upload_dir)

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_storage] = lambda: storage

    with TestClient(app) as base_client:
        _, headers = register_and_login(base_client, "concurrent@example.com", "Concurrent User")
        session_id = base_client.post("/api/v1/sessions", headers=headers).json()["id"]

    img_a = make_image_bytes("JPEG", (320, 240), (10, 90, 200))
    img_b = make_image_bytes("PNG", (360, 260), (200, 90, 10))
    start_barrier = Barrier(2)

    def send_upload(payload: tuple[str, bytes, str]) -> int:
        fname, data, ctype = payload
        with TestClient(app) as worker_client:
            start_barrier.wait(timeout=5)
            res = worker_client.post(
                f"/api/v1/sessions/{session_id}/photos",
                headers=headers,
                data={"pose_key": "front_bite"},
                files={"file": (fname, data, ctype)},
            )
            return res.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(send_upload, ("a.jpg", img_a, "image/jpeg")),
            pool.submit(send_upload, ("b.png", img_b, "image/png")),
        ]
        codes = [f.result() for f in futures]

    assert all(code == 201 for code in codes), (
        f"Expected both concurrent uploads to succeed: {codes}"
    )

    with session_factory() as verify_db:
        rows = verify_db.scalars(
            select(OralPhoto).where(OralPhoto.pose_key == "front_bite")
        ).all()
        assert len(rows) == 1
        disk_files = [p.name for p in upload_dir.iterdir() if p.is_file()]
        assert disk_files == [rows[0].storage_key]


def test_upload_integrity_error_returns_409_and_cleans_up_file(
    client: TestClient,
    db_session: Session,
    upload_dir: Path,
) -> None:
    _, headers = register_and_login(client, "conflict@example.com", "Conflict User")
    session_id = client.post("/api/v1/sessions", headers=headers).json()["id"]

    with patch.object(
        db_session,
        "commit",
        side_effect=IntegrityError("INSERT", {}, Exception("uq_oral_photos_session_pose")),
    ):
        res = client.post(
            f"/api/v1/sessions/{session_id}/photos",
            headers=headers,
            data={"pose_key": "front_bite"},
            files={"file": ("race.jpg", make_image_bytes("JPEG"), "image/jpeg")},
        )

    assert res.status_code == 409
    assert [p for p in upload_dir.iterdir() if p.is_file()] == []
