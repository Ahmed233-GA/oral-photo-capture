export type PoseKey =
  | "front_bite"
  | "upper_arch"
  | "lower_arch"
  | "left_buccal"
  | "right_buccal";

export type OverlayShape = "oval" | "upper-arch" | "lower-arch" | "side-left" | "side-right";

export interface MouthPoseConfig {
  poseKey: PoseKey;
  title: string;
  shortLabel: string;
  patientInstruction: string;
  tips: string[];
  guideImageUrl: string;
  required: boolean;
  overlayShape: OverlayShape;
  /** True while SVG placeholder guides are active; set false when real clinic photos replace them. */
  isPlaceholderGuide: boolean;
}

export interface UserRead {
  id: number;
  email: string;
  full_name: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserRead;
}

export interface OralPhotoRead {
  id: string;
  session_id: string;
  user_id: number;
  pose_key: PoseKey;
  mime_type: string;
  size_bytes: number;
  width_px: number;
  height_px: number;
  created_at: string;
  updated_at: string;
  file_url: string;
}

export interface PhotoSessionRead {
  id: string;
  user_id: number;
  status: "in_progress" | "submitted";
  notes: string | null;
  created_at: string;
  submitted_at: string | null;
  photos: OralPhotoRead[];
}
