from fastapi import APIRouter

from app.poses import MOUTH_POSES
from app.schemas import PoseDefinition

router = APIRouter(prefix="/poses", tags=["Poses"])


@router.get("", response_model=list[PoseDefinition])
def list_poses() -> list[PoseDefinition]:
    return [
        PoseDefinition(
            pose_key=pose.pose_key,
            title=pose.title,
            patient_instruction=pose.patient_instruction,
            tips=list(pose.tips),
            guide_image_url=pose.guide_image_url,
            required=pose.required,
            sort_order=pose.sort_order,
        )
        for pose in MOUTH_POSES
    ]
