"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, RotateCcw, Send, Trash2 } from "lucide-react";
import type { OralCaptureApiClient } from "../lib/apiClient";
import type { MouthPoseConfig, OralPhotoRead, PhotoSessionRead, PoseKey } from "../types";

interface SessionReviewGridProps {
  poses: MouthPoseConfig[];
  session: PhotoSessionRead;
  apiClient: OralCaptureApiClient;
  activePoseKey: PoseKey;
  submitting: boolean;
  onSelectPose: (poseKey: PoseKey) => void;
  onDeletePhoto: (photoId: string) => Promise<void>;
  onSubmitSession: () => Promise<void>;
  onStartNewSession: () => Promise<void>;
}

export function SessionReviewGrid({
  poses,
  session,
  apiClient,
  activePoseKey,
  submitting,
  onSelectPose,
  onDeletePhoto,
  onSubmitSession,
  onStartNewSession,
}: SessionReviewGridProps) {
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const urlsRef = useRef<Record<string, string>>({});

  // Signature tracks both photo ID and updated_at so retaken photos refresh immediately.
  const photoSignature = session.photos
    .map((p) => `${p.pose_key}:${p.id}:${p.updated_at}`)
    .sort()
    .join("|");

  useEffect(() => {
    let cancelled = false;

    async function loadProtectedImages() {
      const nextUrls: Record<string, string> = {};

      await Promise.all(
        session.photos.map(async (photo) => {
          try {
            const url = await apiClient.fetchProtectedPhotoBlobUrl(photo.id);
            if (cancelled) {
              URL.revokeObjectURL(url);
            } else {
              nextUrls[photo.pose_key] = url;
            }
          } catch {
            // Keep slot gracefully empty if an image fetch fails transiently.
          }
        })
      );

      if (cancelled) return;

      const previousUrls = urlsRef.current;
      urlsRef.current = nextUrls;
      setBlobUrls(nextUrls);

      Object.values(previousUrls).forEach((oldUrl) => URL.revokeObjectURL(oldUrl));
    }

    void loadProtectedImages();

    return () => {
      cancelled = true;
    };
  }, [apiClient, photoSignature, session.photos]);

  useEffect(() => {
    return () => {
      Object.values(urlsRef.current).forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = {};
    };
  }, []);

  const photoByPose = new Map<PoseKey, OralPhotoRead>(
    session.photos.map((photo) => [photo.pose_key, photo])
  );
  const requiredPoses = poses.filter((p) => p.required);
  const capturedRequiredCount = requiredPoses.filter((p) => photoByPose.has(p.poseKey)).length;
  const remainingCount = requiredPoses.length - capturedRequiredCount;
  const isComplete = capturedRequiredCount === requiredPoses.length;
  const isSubmitted = session.status === "submitted";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">مراجعة الصور اللي اتصورت</h2>
          <p className="text-sm text-slate-500">
            اتحفظ {capturedRequiredCount} من {requiredPoses.length} زوايا مطلوبة على حسابك.
          </p>
        </div>

        {isSubmitted ? (
          <div className="flex flex-wrap items-center gap-3">
            <span
              data-testid="session-submitted-badge"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5 text-sm font-semibold text-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              تم إرسال الصور بنجاح
            </span>
            <button
              type="button"
              onClick={() => void onStartNewSession()}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              ابدأ جلسة تصوير جديدة
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="submit-session-btn"
            disabled={!isComplete || submitting}
            onClick={() => void onSubmitSession()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-clinical-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? "بنبعت الصور..."
              : isComplete
                ? `ابعت كل الـ ${requiredPoses.length} صور`
                : `فاضل ${remainingCount} ${remainingCount === 1 ? "صورة" : "صور"} عشان تبعت`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {poses.map((pose) => {
          const photo = photoByPose.get(pose.poseKey);
          const previewUrl = blobUrls[pose.poseKey];
          const isActive = activePoseKey === pose.poseKey && !isSubmitted;

          return (
            <div
              key={pose.poseKey}
              data-testid={`review-card-${pose.poseKey}`}
              className={`flex flex-col overflow-hidden rounded-xl border transition ${
                isActive
                  ? "border-clinical-600 ring-2 ring-clinical-100"
                  : "border-slate-200 bg-slate-50/40"
              }`}
            >
              <div className="relative aspect-[4/3] w-full bg-slate-100">
                {photo && previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`صورة ${pose.title} المحفوظة`}
                    data-testid={`review-img-${pose.poseKey}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitted}
                    onClick={() => onSelectPose(pose.poseKey)}
                    className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-400 transition hover:bg-clinical-50/50 hover:text-clinical-700"
                  >
                    <Camera className="h-5 w-5" />
                    <span className="text-xs font-medium">لسه متصورتش</span>
                  </button>
                )}
              </div>

              <div className="flex flex-1 flex-col p-3">
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900">{pose.title}</span>
                  {photo ? (
                    <span className="h-2 w-2 rounded-full bg-emerald-500" title="اتحفظت" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-slate-300" title="لسه فاضلة" />
                  )}
                </div>

                {photo ? (
                  <p className="mb-2 text-[11px] text-slate-500">
                    <span dir="ltr">{photo.width_px}×{photo.height_px}</span> ·{" "}
                    {Math.max(1, Math.round(photo.size_bytes / 1024))} كيلوبايت
                  </p>
                ) : (
                  <p className="mb-2 text-[11px] text-slate-400">زاوية مطلوبة</p>
                )}

                {!isSubmitted && (
                  <div className="mt-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`retake-pose-${pose.poseKey}`}
                      onClick={() => onSelectPose(pose.poseKey)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {photo ? "صوّر تاني" : "صوّر"}
                    </button>
                    {photo && (
                      <button
                        type="button"
                        data-testid={`delete-pose-${pose.poseKey}`}
                        onClick={() => void onDeletePhoto(photo.id)}
                        className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                        title={`امسح صورة ${pose.title}`}
                        aria-label={`امسح صورة ${pose.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
