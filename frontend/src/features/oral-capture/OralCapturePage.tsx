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

export interface OralCapturePageProps {
  /**
   * Optional merge hook for the team lead's main app:
   * pass an already-authenticated bearer token to bypass the standalone AuthGateCard.
   */
  externalToken?: string | null;
  /** Optional callback triggered once a patient submits their full capture session. */
  onSessionSubmitted?: (session: PhotoSessionRead) => void;
}

export function OralCapturePage({
  externalToken = null,
  onSessionSubmitted,
}: OralCapturePageProps) {
  const [storedToken, setStoredToken] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [user, setUser] = useState<UserRead | null>(null);
  const [session, setSession] = useState<PhotoSessionRead | null>(null);
  const [activePoseKey, setActivePoseKey] = useState<PoseKey>(MOUTH_POSES[0].poseKey);

  const [loadingSession, setLoadingSession] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!externalToken && typeof window !== "undefined") {
      const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (saved) setStoredToken(saved);
    }
    setHydrated(true);
  }, [externalToken]);

  const activeToken = externalToken ?? storedToken;

  const apiClient = useMemo(
    () => createOralCaptureApiClient(() => activeToken),
    [activeToken]
  );

  const handleLogout = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    setStoredToken(null);
    setUser(null);
    setSession(null);
    setErrorMessage(null);
    setStatusMessage(null);
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!activeToken) return;
    setLoadingSession(true);
    setErrorMessage(null);

    try {
      const [me, existingSessions] = await Promise.all([
        apiClient.getMe(),
        apiClient.listMySessions(),
      ]);
      setUser(me);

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

      // Focus the first missing pose automatically so patients flow smoothly step-by-step.
      const capturedKeys = new Set(chosenSession.photos.map((p) => p.pose_key));
      const nextMissing = MOUTH_POSES.find((p) => !capturedKeys.has(p.poseKey));
      if (nextMissing) {
        setActivePoseKey(nextMissing.poseKey);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleLogout();
      } else if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Could not connect to the Oral Photo Capture API.");
      }
    } finally {
      setLoadingSession(false);
    }
  }, [activeToken, apiClient, handleLogout]);

  useEffect(() => {
    if (hydrated && activeToken) {
      void loadWorkspace();
    }
  }, [hydrated, activeToken, loadWorkspace]);

  function handleAuthenticated(tokenResponse: TokenResponse) {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, tokenResponse.access_token);
    }
    setStoredToken(tokenResponse.access_token);
    setUser(tokenResponse.user);
    setStatusMessage(`Signed in as ${tokenResponse.user.full_name}.`);
  }

  async function handleUploadConfirmed(blob: Blob, filename: string) {
    if (!session) return;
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
      setStatusMessage(`${activeTitle} saved securely.`);

      // Auto-advance to the next uncaptured pose.
      const capturedKeys = new Set(updatedPhotos.map((p) => p.pose_key));
      const nextMissing = MOUTH_POSES.find((p) => !capturedKeys.has(p.poseKey));
      if (nextMissing) {
        setActivePoseKey(nextMissing.poseKey);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to upload photo. Please try again.");
      }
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
      setStatusMessage("Photo removed.");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to delete photo.");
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
      setStatusMessage("All oral photos have been submitted successfully.");
      onSessionSubmitted?.(submitted);
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to submit session.");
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
      setStatusMessage("Started a new capture session.");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to create new session.");
    }
  }

  const activePoseIndex = Math.max(
    0,
    MOUTH_POSES.findIndex((p) => p.poseKey === activePoseKey)
  );
  const activePose = MOUTH_POSES[activePoseIndex] ?? MOUTH_POSES[0];
  const capturedSet = new Set(session?.photos.map((p) => p.pose_key) ?? []);

  return (
    <div className="min-h-screen bg-[#F4F8F9]">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-clinical-700 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg">
                Guided Oral Photo Capture
              </h1>
              <p className="text-xs text-slate-500">
                Match each clinical reference angle using your camera or photo upload
              </p>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-slate-800" data-testid="user-full-name">
                  {user.full_name}
                </p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              {!externalToken && (
                <button
                  type="button"
                  data-testid="logout-btn"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {!hydrated ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading workspace...</div>
        ) : !activeToken ? (
          <div className="py-6">
            <AuthGateCard apiClient={apiClient} onAuthenticated={handleAuthenticated} />
          </div>
        ) : loadingSession || !session ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
            Loading your capture session...
          </div>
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
                <ShieldCheck className="h-4 w-4 text-clinical-700" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Step Progress Stepper */}
            <nav
              aria-label="Mouth angle progress"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Guided Angles ({capturedSet.size}/{REQUIRED_POSE_COUNT} complete)</span>
                <span>
                  Status:{" "}
                  <strong className="text-clinical-800">
                    {session.status === "submitted" ? "Submitted" : "In Progress"}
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
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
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
