"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  FlipHorizontal2,
  RefreshCw,
  SwitchCamera,
  Upload,
} from "lucide-react";
import {
  analyzeImageQuality,
  compressImageForUpload,
  type ImageQualityReport,
} from "../lib/imageQuality";
import type { MouthPoseConfig, OverlayShape } from "../types";

interface CameraCapturePanelProps {
  pose: MouthPoseConfig;
  disabled: boolean;
  uploading: boolean;
  /** Returns true when upload succeeded; false keeps the staged photo visible for retry. */
  onUploadConfirmed: (blob: Blob, filename: string) => Promise<boolean>;
}

function AlignmentOverlay({ shape }: { shape: OverlayShape }) {
  return (
    <svg
      viewBox="0 0 480 320"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      {shape === "oval" && (
        <ellipse
          cx="240"
          cy="160"
          rx="148"
          ry="82"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeDasharray="10 7"
        />
      )}
      {shape === "upper-arch" && (
        <path
          d="M118 228 C118 82, 362 82, 362 228"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeDasharray="10 7"
        />
      )}
      {shape === "lower-arch" && (
        <path
          d="M118 92 C118 238, 362 238, 362 92"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeDasharray="10 7"
        />
      )}
      {shape === "side-left" && (
        <path
          d="M106 160 C134 90, 344 86, 384 134 C396 150, 396 170, 384 186 C344 234, 134 230, 106 160 Z"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeDasharray="10 7"
        />
      )}
      {shape === "side-right" && (
        <path
          d="M374 160 C346 90, 136 86, 96 134 C84 150, 84 170, 96 186 C136 234, 346 230, 374 160 Z"
          fill="none"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeDasharray="10 7"
        />
      )}
    </svg>
  );
}

export function CameraCapturePanel({
  pose,
  disabled,
  uploading,
  onUploadConfirmed,
}: CameraCapturePanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [mirrored, setMirrored] = useState(true);
  const [cameraState, setCameraState] = useState<"starting" | "ready" | "error">("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [stagedBlob, setStagedBlob] = useState<Blob | null>(null);
  const [stagedFilename, setStagedFilename] = useState<string>(`${pose.poseKey}.jpg`);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [qualityReport, setQualityReport] = useState<ImageQualityReport | null>(null);

  const clearStaged = useCallback(() => {
    setStagedBlob(null);
    setQualityReport(null);
    setStagedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  // Reset staged preview whenever user switches poses.
  useEffect(() => {
    clearStaged();
  }, [pose.poseKey, clearStaged]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setCameraState("starting");
    setCameraError(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setCameraError(
        "الكاميرا المباشرة مش متاحة في المتصفح ده دلوقتي. تقدر ترفع صورة جاهزة من الزرار اللي تحت."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraState("ready");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "إذن الكاميرا مرفوض. اسمح بالكاميرا من شريط المتصفح فوق ودوس «جرّب الكاميرا تاني»، أو ارفع صورة من جهازك تحت."
        );
      } else if (name === "NotFoundError") {
        setCameraError(
          "ملقيناش كاميرا متوصلة على الجهاز ده. تقدر ترفع صورة واضحة لأسنانك من الزرار اللي تحت."
        );
      } else {
        setCameraError(
          "معرفناش نفتح الكاميرا دلوقتي. دوس «جرّب الكاميرا تاني» أو ارفع صورة من جهازك تحت."
        );
      }
      setCameraState("error");
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    if (!disabled) {
      void startCamera();
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [disabled, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
    };
  }, [stagedPreviewUrl]);

  async function handleCaptureFrame() {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Save natural clinical orientation (un-mirrored) so left/right dental arches stay accurate.
    ctx.drawImage(video, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92)
    );
    if (!blob) return;

    clearStaged();
    const previewUrl = URL.createObjectURL(blob);
    setStagedBlob(blob);
    setStagedFilename(`${pose.poseKey}-camera.jpg`);
    setStagedPreviewUrl(previewUrl);
    void analyzeImageQuality(blob).then((report) => setQualityReport(report));
  }

  function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    clearStaged();
    const previewUrl = URL.createObjectURL(file);
    setStagedBlob(file);
    setStagedFilename(file.name || `${pose.poseKey}.jpg`);
    setStagedPreviewUrl(previewUrl);
    void analyzeImageQuality(file).then((report) => setQualityReport(report));
  }

  async function handleConfirmUpload() {
    if (!stagedBlob) return;
    const prepared = await compressImageForUpload(stagedBlob, stagedFilename);
    const succeeded = await onUploadConfirmed(prepared.blob, prepared.filename);
    if (succeeded) {
      clearStaged();
    }
  }

  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            تصوير: {pose.title}
          </h3>
          <p className="text-xs text-slate-500">
            ظبّط بقّك جوّه الإطار المتقطّع، أو ارفع صورة جاهزة من جهازك.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || uploading || Boolean(stagedPreviewUrl)}
            onClick={() => setMirrored((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              mirrored
                ? "border-clinical-200 bg-clinical-50 text-clinical-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            } disabled:opacity-50`}
            title="عكس معاينة الكاميرا زي المراية"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            مراية
          </button>

          <button
            type="button"
            disabled={disabled || uploading || Boolean(stagedPreviewUrl)}
            onClick={() =>
              setFacingMode((prev) => (prev === "user" ? "environment" : "user"))
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            title="تبديل بين الكاميرا الأمامية والخلفية"
          >
            <SwitchCamera className="h-3.5 w-3.5" />
            {facingMode === "user" ? "أمامية" : "خلفية"}
          </button>
        </div>
      </div>

      {/* Viewport: keep <video> mounted continuously so MediaStream stays active across poses/retakes */}
      <div className="relative mb-4 aspect-[3/2] w-full overflow-hidden rounded-xl bg-slate-950">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          data-testid="camera-video"
          className={`h-full w-full object-cover ${
            mirrored ? "-scale-x-100" : ""
          } ${cameraState === "ready" && !stagedPreviewUrl ? "opacity-100" : "opacity-0"}`}
        />

        {stagedPreviewUrl ? (
          <img
            src={stagedPreviewUrl}
            alt={`معاينة الصورة الملتقطة لزاوية ${pose.title}`}
            data-testid="staged-preview-img"
            className="absolute inset-0 z-10 h-full w-full bg-slate-950 object-contain"
          />
        ) : (
          <>
            {cameraState === "ready" && <AlignmentOverlay shape={pose.overlayShape} />}
            {cameraState === "starting" && !disabled && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                <Camera className="h-8 w-8 animate-pulse text-clinical-200" />
                <span className="text-sm">بنفتح الكاميرا...</span>
              </div>
            )}
            {cameraState === "error" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="h-8 w-8 text-amber-400" />
                <p
                  data-testid="camera-error-msg"
                  className="max-w-sm text-sm leading-relaxed text-slate-200"
                >
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  جرّب الكاميرا تاني
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Action Controls */}
      <div className="mt-auto space-y-3">
        {stagedPreviewUrl && qualityReport && (
          <div
            data-testid="quality-check-banner"
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              qualityReport.status === "good"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {qualityReport.status === "good" ? (
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>الإضاءة والوضوح زي الفل.</span>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>ملاحظة سريعة على الجودة (تقدر تعيدها أو تكمل عادي)</span>
                </div>
                <ul className="list-disc pr-5 text-amber-800">
                  {qualityReport.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {stagedPreviewUrl ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              data-testid="retake-staged-btn"
              disabled={uploading}
              onClick={clearStaged}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" />
              صوّر تاني
            </button>
            <button
              type="button"
              data-testid="confirm-upload-btn"
              disabled={uploading}
              onClick={() => void handleConfirmUpload()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-clinical-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-800 disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {uploading ? "بنرفع الصورة..." : "اعتمد الصورة دي"}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              data-testid="capture-shutter-btn"
              disabled={disabled || uploading || cameraState !== "ready"}
              onClick={() => void handleCaptureFrame()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-clinical-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              التقط الصورة
            </button>

            <input
              ref={fileInputRef}
              type="file"
              data-testid="file-upload-input"
              accept="image/jpeg,image/png,image/webp"
              disabled={disabled || uploading}
              onChange={handleFileSelected}
              className="sr-only"
            />
            <button
              type="button"
              data-testid="upload-fallback-btn"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-4 w-4 text-clinical-700" />
              ارفع صورة بدل الكاميرا
            </button>
          </div>
        )}
        <p className="text-center text-xs text-slate-400">
          الصيغ المسموحة: JPEG أو PNG أو WebP بحد أقصى 10 ميجا.
        </p>
      </div>
    </section>
  );
}
