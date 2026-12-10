from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PoseConfig:
    pose_key: str
    title: str
    patient_instruction: str
    tips: tuple[str, ...]
    guide_image_url: str
    required: bool
    sort_order: int


# Single server-side pose registry.
# Keep pose_key values aligned with frontend/src/features/oral-capture/config/mouthPoses.ts.
# Replace guide_image_url values once the team lead supplies final clinic reference photos.
MOUTH_POSES: tuple[PoseConfig, ...] = (
    PoseConfig(
        pose_key="front_bite",
        title="Front Bite",
        patient_instruction=(
            "Bite down gently on your back teeth, smile wide to pull your lips back, "
            "and face the camera straight on."
        ),
        tips=(
            "Keep upper and lower teeth touching gently",
            "Center your midline inside the guide frame",
            "Use bright front-facing lighting",
        ),
        guide_image_url="/guides/front-bite.svg",
        required=True,
        sort_order=1,
    ),
    PoseConfig(
        pose_key="upper_arch",
        title="Upper Arch",
        patient_instruction=(
            "Tilt your head back slightly, open wide, and aim the camera upward "
            "so the biting surface of your upper teeth is visible."
        ),
        tips=(
            "Keep lips clear of the upper teeth",
            "Include back molars if possible",
            "Hold steady for a sharp focus",
        ),
        guide_image_url="/guides/upper-arch.svg",
        required=True,
        sort_order=2,
    ),
    PoseConfig(
        pose_key="lower_arch",
        title="Lower Arch",
        patient_instruction=(
            "Tuck your chin slightly down, open wide, keep your tongue relaxed back, "
            "and aim the camera down at your lower teeth."
        ),
        tips=(
            "Rest your tongue behind your lower teeth",
            "Keep the full lower curve inside the frame",
            "Avoid casting a shadow with your phone",
        ),
        guide_image_url="/guides/lower-arch.svg",
        required=True,
        sort_order=3,
    ),
    PoseConfig(
        pose_key="left_buccal",
        title="Left Side Bite",
        patient_instruction=(
            "Keep your teeth biting together, turn slightly to the right, and gently "
            "pull your left cheek back to show your left side teeth."
        ),
        tips=(
            "Keep back teeth biting together naturally",
            "Pull the left corner of your mouth back gently",
            "Aim straight at the left side teeth",
        ),
        guide_image_url="/guides/left-buccal.svg",
        required=True,
        sort_order=4,
    ),
    PoseConfig(
        pose_key="right_buccal",
        title="Right Side Bite",
        patient_instruction=(
            "Keep your teeth biting together, turn slightly to the left, and gently "
            "pull your right cheek back to show your right side teeth."
        ),
        tips=(
            "Keep back teeth biting together naturally",
            "Pull the right corner of your mouth back gently",
            "Aim straight at the right side teeth",
        ),
        guide_image_url="/guides/right-buccal.svg",
        required=True,
        sort_order=5,
    ),
)

POSE_BY_KEY: dict[str, PoseConfig] = {pose.pose_key: pose for pose in MOUTH_POSES}
VALID_POSE_KEYS: frozenset[str] = frozenset(POSE_BY_KEY.keys())
REQUIRED_POSE_KEYS: tuple[str, ...] = tuple(
    pose.pose_key for pose in MOUTH_POSES if pose.required
)
