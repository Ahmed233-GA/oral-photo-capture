"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import { AuthGateCard } from "./components/AuthGateCard";
import { CameraCapturePanel } from "./components/CameraCapturePanel";
import { PoseReferenceCard } from "./components/PoseReferenceCard";
import { SessionReviewGrid } from "./components/SessionReviewGrid";
import { MOUTH_POSES, REQUIRED_POSE_COUNT } from "./config/mouthPoses";
import { ApiError, createOralCaptureApiClient } from "./lib/apiClient";
import type { PhotoSessionRead, PoseKey, TokenResponse, UserRead } from "./types";

const TOKEN_STORAGE_KEY = "oral_capture_jwt";
const CONSENT_STORAGE_KEY = "oral_capture_consent_v1";

export interface OralCapturePageProps {
  /**
   * Optional merge hook: pass an already-authenticated bearer token to bypass AuthGateCard
   * and skip hard dependency on standalone `/api/v1/auth/me`.
   */
  externalToken?: string | null;
  /**
   * Optional merge hook: set true when the host app authenticates via HttpOnly cookies
   * (`credentials: "include"`) instead of passing a JS bearer token.
   */
  useCookieAuth?: boolean;
  /**
   * Optional merge hook: override API base URL (`""` for same-origin relative proxying).
   */
  apiBaseUrl?: string;
  /** Optional display identity when host app manages auth outside standalone `/auth/me`. */
  externalUser?: { full_name: string; email?: string } | null;
  /**
   * Show pre-capture patient photo consent check before enabling camera/upload.
   * Defaults to true; set false if the host app already records consent upstream.
   */
  requireConsent?: boolean;
  /** Optional callback triggered once a patient submits their full capture session. */
  onSessionSubmitted?: (session: PhotoSessionRead) => void;
}

export function OralCapturePage({
  externalToken = null,
  useCookieAuth = false,
  apiBaseUrl,
  externalUser = null,
  requireConsent = true,
  onSessionSubmitted,
}: OralCapturePageProps) {
  const [storedToken, setStoredToken] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(!requireConsent);
  const [consentChecked, setConsentChecked] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [user, setUser] = useState<UserRead | null>(null);
  const [session, setSession] = useState<PhotoSessionRead | null>(null);
  const [activePoseKey, setActivePoseKey] = useState<PoseKey>(MOUTH_POSES[0].poseKey);

  const [loadingSession, setLoadingSession] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isHostManagedAuth = Boolean(externalToken) || useCookieAuth;

  useEffect(() => {
    if (typeof window !== "undefined") {
      if (!isHostManagedAuth) {
        const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
        if (saved) setStoredToken(saved);
      }
      if (requireConsent && window.sessionStorage.getItem(CONSENT_STORAGE_KEY) === "accepted") {
        setConsentAccepted(true);
      }
    }
    setHydrated(true);
  }, [isHostManagedAuth, requireConsent]);

  const activeToken = externalToken ?? storedToken;
  const isAuthenticated = useCookieAuth || Boolean(activeToken);

  const apiClient = useMemo(
    () =>
      createOralCaptureApiClient(() => activeToken, {
        apiBaseUrl,
        useCookieAuth,
      }),
    [activeToken, apiBaseUrl, useCookieAuth]
  );

  const handleLogout = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(CONSENT_STORAGE_KEY);
    }
    setStoredToken(null);
    setUser(null);
    setSession(null);
    setErrorMessage(null);
    setStatusMessage(null);
    if (requireConsent) {
      setConsentAccepted(false);
      setConsentChecked(false);
    }
  }, [requireConsent]);

  const loadWorkspace = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingSession(true);
    setErrorMessage(null);

    try {
      const sessionsPromise = apiClient.listMySessions();

      // In host-managed auth mode (externalToken / cookie auth), the host app may omit
      // standalone `/api/v1/auth/me`, so treat profile fetch as optional rather than fatal.
      if (isHostManagedAuth) {
        const [existingSessions, maybeMe] = await Promise.all([
          sessionsPromise,
          apiClient.getMe().catch(() => null),
        ]);
        if (maybeMe) {
          setUser(maybeMe);
        }
        await hydrateSession(existingSessions);
      } else {
        const [me, existingSessions] = await Promise.all([apiClient.getMe(), sessionsPromise]);
        setUser(me);
        await hydrateSession(existingSessions);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && !isHostManagedAuth) {
        handleLogout();
      } else if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("مش قادرين نتواصل مع سيرفر التصوير دلوقتي.");
      }
    } finally {
      setLoadingSession(false);
    }

    async function hydrateSession(existingSessions: PhotoSessionRead[]) {
      const inProgress = existingSessions.find((s) => s.status === "in_progress");
      let chosenSession: PhotoSessionRead;

      if (inProgress) {
        chosenSession = inProgress;
      } else if (existingSessions.length > 0) {
        chosenSession = existingSessions[0];
      } else {
        chosenSession = await apiClient.createOrResumeSession();
      }

      setSession(chosenSession);

      const capturedKeys = new Set(chosenSession.photos.map((p) => p.pose_key));
      const nextMissing = MOUTH_POSES.find((p) => !capturedKeys.has(p.poseKey));
      if (nextMissing) {
        setActivePoseKey(nextMissing.poseKey);
      }
    }
  }, [apiClient, handleLogout, isAuthenticated, isHostManagedAuth]);

  useEffect(() => {
    if (hydrated && isAuthenticated) {
      void loadWorkspace();
    }
  }, [hydrated, isAuthenticated, loadWorkspace]);

  function handleAuthenticated(tokenResponse: TokenResponse) {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, tokenResponse.access_token);
    }
    setStoredToken(tokenResponse.access_token);
    setUser(tokenResponse.user);
    setStatusMessage(`أهلاً بيك يا ${tokenResponse.user.full_name}، سجّلت دخولك بنجاح.`);
  }

  function handleAcceptConsent() {
    if (!consentChecked) return;
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(CONSENT_STORAGE_KEY, "accepted");
    }
    setConsentAccepted(true);
  }

  async function handleUploadConfirmed(blob: Blob, filename: string): Promise<boolean> {
    if (!session) return false;
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const savedPhoto = await apiClient.uploadPhoto(session.id, activePoseKey, blob, filename);
      const updatedPhotos = [
        ...session.photos.filter((p) => p.pose_key !== savedPhoto.pose_key),
        savedPhoto,
      ];
      const nextSession: PhotoSessionRead = {
        ...session,
        photos: updatedPhotos,
      };
      setSession(nextSession);

      const activeTitle =
        MOUTH_POSES.find((p) => p.poseKey === activePoseKey)?.title ?? activePoseKey;
      setStatusMessage(`تم حفظ صورة «${activeTitle}» بأمان.`);

      // Auto-advance to the next uncaptured pose.
      const capturedKeys = new Set(updatedPhotos.map((p) => p.pose_key));
      const nextMissing = MOUTH_POSES.find((p) => !capturedKeys.has(p.poseKey));
      if (nextMissing) {
        setActivePoseKey(nextMissing.poseKey);
      }
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("حصلت مشكلة أثناء رفع الصورة. سبنا الصورة قدّامك عشان تقدر تجرّب تاني.");
      }
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function handleDeletePhoto(photoId: string) {
    if (!session) return;
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      await apiClient.deletePhoto(photoId);
      setSession({
        ...session,
        photos: session.photos.filter((p) => p.id !== photoId),
      });
      setStatusMessage("اتمسحت الصورة بنجاح.");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "معرفناش نمسح الصورة دلوقتي.");
    }
  }

  async function handleSubmitSession() {
    if (!session) return;
    setSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const submitted = await apiClient.submitSession(session.id);
      setSession(submitted);
      setStatusMessage("تسلم إيدك! كل صور أسنانك اتبعتت بنجاح.");
      onSessionSubmitted?.(submitted);
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "معرفناش نبعت الصور دلوقتي.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartNewSession() {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const created = await apiClient.createOrResumeSession({ force_new: true });
      setSession(created);
      setActivePoseKey(MOUTH_POSES[0].poseKey);
      setStatusMessage("بدأنا جلسة تصوير جديدة.");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "معرفناش نبدأ جلسة جديدة دلوقتي.");
    }
  }

  const displayName = user?.full_name ?? externalUser?.full_name ?? null;
  const displayEmail = user?.email ?? externalUser?.email ?? null;

  const activePoseIndex = Math.max(
    0,
    MOUTH_POSES.findIndex((p) => p.poseKey === activePoseKey)
  );
  const activePose = MOUTH_POSES[activePoseIndex] ?? MOUTH_POSES[0];
  const capturedSet = new Set(session?.photos.map((p) => p.pose_key) ?? []);

  return (
    <div dir="rtl" className="min-h-screen bg-[#F4F8F9]">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-clinical-700 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg">
                تصوير الأسنان خطوة بخطوة
              </h1>
              <p className="text-xs text-slate-500">
                صوّر أسنانك زي الصور الاسترشادية بالكاميرا أو برفع صورة من جهازك
              </p>
            </div>
          </div>

          {isAuthenticated && (
            <div className="flex items-center gap-3">
              {displayName && (
                <div className="hidden text-left sm:block">
                  <p className="text-sm font-medium text-slate-800" data-testid="user-full-name">
                    {displayName}
                  </p>
                  {displayEmail && (
                    <p dir="ltr" className="text-xs text-slate-500">
                      {displayEmail}
                    </p>
                  )}
                </div>
              )}
              {!isHostManagedAuth && (
                <button
                  type="button"
                  data-testid="logout-btn"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  تسجيل الخروج
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {!hydrated ? (
          <div className="py-16 text-center text-sm text-slate-500">بنحمّل الصفحة...</div>
        ) : !isAuthenticated ? (
          <div className="py-6">
            <AuthGateCard apiClient={apiClient} onAuthenticated={handleAuthenticated} />
          </div>
        ) : loadingSession || !session ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
            بنجهّز جلسة التصوير بتاعتك...
          </div>
        ) : requireConsent && !consentAccepted && session.status !== "submitted" ? (
          <section
            data-testid="consent-gate-card"
            className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-clinical-50 text-clinical-700">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  خصوصية الصور والموافقة قبل التصوير
                </h2>
                <p className="text-sm text-slate-500">
                  أكّد موافقتك الأول قبل ما نفتح الكاميرا أو نرفع صور أسنانك.
                </p>
              </div>
            </div>

            <ul className="mb-5 space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              <li>• صور أسنانك بتتحفظ بشكل خاص على حسابك بس ومحدش غيرك يقدر يفتحها.</li>
              <li>• بنمسح بيانات الموقع ونوع الموبايل تلقائيًا من الصورة أول ما تترفع.</li>
              <li>• تقدر تعيد أي صورة أو تمسحها براحتك قبل ما تدوس «ابعت الصور».</li>
            </ul>

            <label className="mb-5 flex cursor-pointer items-start gap-3 text-sm text-slate-800">
              <input
                type="checkbox"
                data-testid="consent-checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-clinical-700 focus:ring-clinical-600"
              />
              <span>
                موافق إني أصوّر وأرفع صور أسناني عشان التقييم الطبي.
              </span>
            </label>

            <button
              type="button"
              data-testid="consent-continue-btn"
              disabled={!consentChecked}
              onClick={handleAcceptConsent}
              className="w-full rounded-xl bg-clinical-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              كمّل وابدأ التصوير
            </button>
          </section>
        ) : (
          <>
            {/* Status & Error Banners */}
            {errorMessage && (
              <div
                role="alert"
                data-testid="workspace-error"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
              >
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div
                role="status"
                data-testid="workspace-status"
                className="flex items-center gap-2 rounded-xl border border-clinical-200 bg-clinical-50 px-4 py-3 text-sm font-medium text-clinical-900"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-clinical-700" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Step Progress Stepper */}
            <nav
              aria-label="خطوات تصوير الأسنان"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 flex items-center justify-between text-xs font-medium text-slate-500">
                <span>
                  الزوايا المطلوبة ({capturedSet.size} من {REQUIRED_POSE_COUNT} خلصوا)
                </span>
                <span>
                  الحالة:{" "}
                  <strong className="text-clinical-800">
                    {session.status === "submitted" ? "تم الإرسال" : "لسه شغّال عليها"}
                  </strong>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {MOUTH_POSES.map((pose, idx) => {
                  const done = capturedSet.has(pose.poseKey);
                  const isCurrent = pose.poseKey === activePoseKey;
                  return (
                    <button
                      key={pose.poseKey}
                      type="button"
                      data-testid={`step-btn-${pose.poseKey}`}
                      onClick={() => setActivePoseKey(pose.poseKey)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-right text-xs font-semibold transition ${
                        isCurrent
                          ? "border-clinical-600 bg-clinical-50 text-clinical-900 shadow-sm"
                          : done
                            ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-50"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                          done
                            ? "bg-emerald-600 text-white"
                            : isCurrent
                              ? "bg-clinical-700 text-white"
                              : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {done ? <Check className="h-3 w-3" /> : idx + 1}
                      </span>
                      <span className="truncate">{pose.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Side-by-Side Reference Guide + Camera Capture Workspace */}
            {session.status !== "submitted" && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PoseReferenceCard
                  pose={activePose}
                  stepNumber={activePoseIndex + 1}
                  totalSteps={MOUTH_POSES.length}
                  isCaptured={capturedSet.has(activePose.poseKey)}
                />
                <CameraCapturePanel
                  pose={activePose}
                  disabled={session.status !== "in_progress"}
                  uploading={uploading}
                  onUploadConfirmed={handleUploadConfirmed}
                />
              </div>
            )}

            {/* Review & Submit Grid */}
            <SessionReviewGrid
              poses={MOUTH_POSES}
              session={session}
              apiClient={apiClient}
              activePoseKey={activePoseKey}
              submitting={submitting}
              onSelectPose={setActivePoseKey}
              onDeletePhoto={handleDeletePhoto}
              onSubmitSession={handleSubmitSession}
              onStartNewSession={handleStartNewSession}
            />
          </>
        )}
      </main>
    </div>
  );
}
