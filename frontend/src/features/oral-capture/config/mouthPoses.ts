import type { MouthPoseConfig } from "../types";

/**
 * SINGLE CONFIG SOURCE FOR ALL REFERENCE MOUTH POSES.
 *
 * Handoff note for the team lead:
 * To replace the default clinical SVG placeholder illustrations with your final clinic
 * reference photos:
 * 1. Drop the real .jpg / .webp reference photos into `frontend/public/guides/`.
 * 2. Update `guideImageUrl` below (and set `isPlaceholderGuide: false`).
 * 3. If you add/rename poses, mirror the same `pose_key` list in `backend/app/poses.py`.
 */
export const MOUTH_POSES: MouthPoseConfig[] = [
  {
    poseKey: "front_bite",
    title: "Front Bite",
    shortLabel: "Front",
    patientInstruction:
      "Bite down gently on your back teeth, smile wide to pull your lips back, and face the camera straight on.",
    tips: [
      "Keep upper and lower teeth touching gently",
      "Center your front teeth inside the dashed frame",
      "Use bright front-facing lighting",
    ],
    guideImageUrl: "/guides/front-bite.svg",
    required: true,
    overlayShape: "oval",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "upper_arch",
    title: "Upper Arch",
    shortLabel: "Upper",
    patientInstruction:
      "Tilt your head back slightly, open wide, and aim the camera upward so the biting surface of your upper teeth is visible.",
    tips: [
      "Keep lips clear of the upper teeth",
      "Include back molars if possible",
      "Hold steady until the image is sharp",
    ],
    guideImageUrl: "/guides/upper-arch.svg",
    required: true,
    overlayShape: "upper-arch",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "lower_arch",
    title: "Lower Arch",
    shortLabel: "Lower",
    patientInstruction:
      "Tuck your chin slightly down, open wide, relax your tongue back, and aim the camera down at your lower teeth.",
    tips: [
      "Rest your tongue behind your lower teeth",
      "Keep the full lower arch inside the guide",
      "Avoid casting a shadow over the teeth",
    ],
    guideImageUrl: "/guides/lower-arch.svg",
    required: true,
    overlayShape: "lower-arch",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "left_buccal",
    title: "Left Side Bite",
    shortLabel: "Left",
    patientInstruction:
      "Keep your teeth biting together, turn slightly to the right, and gently pull your left cheek back to show your left side teeth.",
    tips: [
      "Keep back teeth biting together naturally",
      "Pull the left corner of your mouth back gently",
      "Aim straight at the left side teeth",
    ],
    guideImageUrl: "/guides/left-buccal.svg",
    required: true,
    overlayShape: "side-left",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "right_buccal",
    title: "Right Side Bite",
    shortLabel: "Right",
    patientInstruction:
      "Keep your teeth biting together, turn slightly to the left, and gently pull your right cheek back to show your right side teeth.",
    tips: [
      "Keep back teeth biting together naturally",
      "Pull the right corner of your mouth back gently",
      "Aim straight at the right side teeth",
    ],
    guideImageUrl: "/guides/right-buccal.svg",
    required: true,
    overlayShape: "side-right",
    isPlaceholderGuide: true,
  },
];

export const REQUIRED_POSE_COUNT = MOUTH_POSES.filter((p) => p.required).length;
