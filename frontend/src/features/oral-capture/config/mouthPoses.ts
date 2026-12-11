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
    title: "العضة الأمامية",
    shortLabel: "أمامي",
    patientInstruction:
      "عضّ براحة على أسنانك اللي ورا، وابتسم جامد عشان شفايفك ترجع لورا، وبصّ للكاميرا عدل.",
    tips: [
      "خلّي الأسنان اللي فوق واللي تحت لامسين بعض بالراحة",
      "خلّي أسنانك الأمامية في نص الإطار المتقطّع",
      "استخدم إضاءة كويسة قدام وشك",
    ],
    guideImageUrl: "/guides/front-bite.svg",
    required: true,
    overlayShape: "oval",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "upper_arch",
    title: "الفك العلوي",
    shortLabel: "علوي",
    patientInstruction:
      "ارفع راسك لورا شوية، وافتح بقّك على الآخر، ووجّه الكاميرا لفوق عشان صف أسنانك اللي فوق كله يبان.",
    tips: [
      "ابعد شفايفك عن الأسنان اللي فوق عشان تبان كلها",
      "حاول تجيب الضروس اللي ورا في الصورة على قد ما تقدر",
      "ثبّت إيدك ثانية عشان الصورة تطلع واضحة",
    ],
    guideImageUrl: "/guides/upper-arch.svg",
    required: true,
    overlayShape: "upper-arch",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "lower_arch",
    title: "الفك السفلي",
    shortLabel: "سفلي",
    patientInstruction:
      "نزّل دقنك لتحت شوية، وافتح بقّك على الآخر، وريّح لسانك لورا، ووجّه الكاميرا لتحت ناحية أسنانك اللي تحت.",
    tips: [
      "رجّع لسانك بالراحة ورا الأسنان اللي تحت",
      "خلّي قوس الفك السفلي كله جوّه الإطار",
      "ابعد الموبايل شوية عشان ميعملش ضل على الأسنان",
    ],
    guideImageUrl: "/guides/lower-arch.svg",
    required: true,
    overlayShape: "lower-arch",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "left_buccal",
    title: "الجنب الشمال",
    shortLabel: "شمال",
    patientInstruction:
      "خلّي أسنانك قافلة على بعض، ولفّ وشك يمين شوية، وشد خدّك الشمال بالراحة لورا عشان أسنان الجنب الشمال تبان.",
    tips: [
      "خلّي ضروسك قافلة على بعض بشكل طبيعي",
      "شد طرف شفايفك الشمال بالراحة لورا",
      "وجّه الكاميرا عدل على أسنان الجنب الشمال",
    ],
    guideImageUrl: "/guides/left-buccal.svg",
    required: true,
    overlayShape: "side-left",
    isPlaceholderGuide: true,
  },
  {
    poseKey: "right_buccal",
    title: "الجنب اليمين",
    shortLabel: "يمين",
    patientInstruction:
      "خلّي أسنانك قافلة على بعض، ولفّ وشك شمال شوية، وشد خدّك اليمين بالراحة لورا عشان أسنان الجنب اليمين تبان.",
    tips: [
      "خلّي ضروسك قافلة على بعض بشكل طبيعي",
      "شد طرف شفايفك اليمين بالراحة لورا",
      "وجّه الكاميرا عدل على أسنان الجنب اليمين",
    ],
    guideImageUrl: "/guides/right-buccal.svg",
    required: true,
    overlayShape: "side-right",
    isPlaceholderGuide: true,
  },
];

export const REQUIRED_POSE_COUNT = MOUTH_POSES.filter((p) => p.required).length;
