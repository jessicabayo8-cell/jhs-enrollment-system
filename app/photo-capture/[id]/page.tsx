"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Send,
  UserCheck,
} from "lucide-react";
import { FeedbackProvider, useFeedback } from "@/components/FeedbackProvider";
import IdPhotoCapture from "@/components/IdPhotoCapture";

interface StudentInfo {
  studentName?: string;
  lrn?: string;
  gradeLevel?: string;
  sex?: string;
}

async function optimizeHdSchoolIdPhoto(dataUrl: string): Promise<string> {
  // Crisp 640x800 HD 4:5 School ID portrait (~60-80KB) so it fits in a single fast cache entry
  if (dataUrl.length <= 92_000) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const targetW = 640;
      const targetH = 800;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function PhotoCaptureContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { toast } = useFeedback();

  const sessionId = params?.id || "";
  const infoToken = searchParams.get("info") || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [studentInfo, setStudentInfo] = useState<StudentInfo | null>(null);
  const [photo, setPhoto] = useState<string>("");
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!sessionId || !infoToken) {
      setError(
        "Invalid or incomplete photo capture link. Please scan the QR code again from the enrollment form."
      );
      setLoading(false);
      return;
    }

    fetch(
      `/api/photo-session/${encodeURIComponent(sessionId)}?info=${encodeURIComponent(infoToken)}&fast=1`
    )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Invalid or expired photo capture link.");
          return;
        }
        setStudentInfo(data.studentInfo || null);
        if (data.hasPhoto && data.id_photo) {
          setPhoto(data.id_photo);
          setSynced(true);
        }
      })
      .catch(() => {
        setError("Network error while loading student info.");
      })
      .finally(() => setLoading(false));
  }, [sessionId, infoToken]);

  const handleSyncToForm = async () => {
    if (!photo) {
      toast({
        type: "warning",
        title: "No Photo Captured",
        message: "Please capture and crop the student's School ID photo first.",
      });
      return;
    }

    setSyncing(true);
    try {
      const optimizedPhoto = await optimizeHdSchoolIdPhoto(photo);
      const res = await fetch(
        `/api/photo-session/${encodeURIComponent(sessionId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: infoToken,
            id_photo: optimizedPhoto,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Sync Failed",
          message: data.error || "Could not sync photo to the form.",
        });
        return;
      }

      setSynced(true);
      toast({
        type: "success",
        title: "Synced to Form!",
        message: "The School ID photo is now attached to the student's form.",
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Could not reach the server. Please try again.",
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white shadow-xs">
        <div className="h-1 w-full bg-gradient-to-r from-blue-700 via-indigo-600 to-emerald-500" />
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/school-logo.png"
            alt="Las Piñas CAA National High School"
            className="h-10 w-10 rounded-full border border-slate-200 object-contain p-0.5"
          />
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
              Las Piñas CAA National High School
            </p>
            <h1 className="text-sm font-extrabold text-slate-900 sm:text-base">
              Mobile School ID Photo Station
            </h1>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-3.5 py-5">
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
            <p className="mt-3 text-sm font-semibold text-slate-600">
              Loading student details...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto h-10 w-10 text-rose-600" />
            <h2 className="mt-3 text-base font-extrabold text-slate-900">
              Link Unavailable
            </h2>
            <p className="mt-1.5 text-sm text-rose-700">{error}</p>
          </div>
        ) : (
          <>
            {/* Student Call-Out Card */}
            <div className="rounded-2xl bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 p-4 text-white shadow-lg">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-200">
                <UserCheck className="h-4 w-4 text-emerald-300" />
                Call Student for Photo Op
              </div>
              <h2 className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {studentInfo?.studentName || "NEW ENROLLEE"}
              </h2>
              <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold text-blue-100">
                {studentInfo?.gradeLevel && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5">
                    {studentInfo.gradeLevel}
                  </span>
                )}
                {studentInfo?.sex && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5">
                    {studentInfo.sex}
                  </span>
                )}
                {studentInfo?.lrn && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5">
                    LRN: {studentInfo.lrn}
                  </span>
                )}
              </div>
            </div>

            {synced && (
              <div className="flex items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900 shadow-xs">
                <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-sm font-extrabold">
                    Photo Synced to Enrollment Form!
                  </p>
                  <p className="text-xs text-emerald-800">
                    The laptop/desktop enrollment form now has this School ID
                    photo. You can close this page or retake &amp; re-sync if
                    needed.
                  </p>
                </div>
              </div>
            )}

            {/* Camera & Auto-Cropper */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <Camera className="h-4 w-4 text-blue-700" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Capture &amp; Auto-Crop School ID (4:5 Portrait)
                </span>
              </div>

              <IdPhotoCapture
                value={photo}
                defaultFacingMode="environment"
                hideRemoteQr
                onChange={(newPhoto) => {
                  setPhoto(newPhoto);
                  setSynced(false);
                }}
              />

              {photo && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncToForm}
                  className="mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3.5 text-sm font-extrabold tracking-wide text-white shadow-lg transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60"
                >
                  {syncing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Syncing to Enrollment Form...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      {synced
                        ? "Re-Sync Photo to Enrollment Form"
                        : "Save & Sync Photo to Enrollment Form"}
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default function PhotoCapturePage() {
  return (
    <FeedbackProvider>
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
            <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
          </div>
        }
      >
        <PhotoCaptureContent />
      </Suspense>
    </FeedbackProvider>
  );
}
