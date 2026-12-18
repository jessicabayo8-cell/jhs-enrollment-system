"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  Maximize2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  SwitchCamera,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import QRCode from "qrcode";
import { useFeedback } from "./FeedbackProvider";

export interface StudentPhotoInfo {
  studentName?: string;
  lrn?: string;
  gradeLevel?: string;
  sex?: string;
}

interface IdPhotoCaptureProps {
  value: string;
  onChange: (dataUrl: string) => void;
  defaultFacingMode?: "user" | "environment";
  hideRemoteQr?: boolean;
  studentInfo?: StudentPhotoInfo;
}

// Standard School ID Portrait (4:5 ratio) exported at high resolution
const PREVIEW_W = 208; // w-52
const PREVIEW_H = 260; // 4:5 portrait
const EXPORT_W = 800;
const EXPORT_H = 1000;

interface FaceDetectorLike {
  detect(image: HTMLImageElement): Promise<
    Array<{
      boundingBox: { x: number; y: number; width: number; height: number };
    }>
  >;
}

export default function IdPhotoCapture({
  value,
  onChange,
  defaultFacingMode = "user",
  hideRemoteQr = false,
  studentInfo,
}: IdPhotoCaptureProps) {
  const { toast, confirm } = useFeedback();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedVersionRef = useRef<string>("");
  const lastSyncedSignatureRef = useRef<string>("");
  const pollingInFlightRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [requestingCam, setRequestingCam] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">(
    defaultFacingMode
  );
  const [remoteQrOpen, setRemoteQrOpen] = useState(false);
  const [remoteQrExpanded, setRemoteQrExpanded] = useState(false);
  const [creatingRemote, setCreatingRemote] = useState(false);
  const [remoteSession, setRemoteSession] = useState<{
    sessionId: string;
    url: string;
    qrDataUrl: string;
  } | null>(null);
  const [cameraStatus, setCameraStatus] = useState<{
    kind: "denied" | "insecure" | "error";
    message: string;
  } | null>(null);
  const [streamResolution, setStreamResolution] = useState<string | null>(null);

  // Cropping state (4:5 portrait)
  const [rawImage, setRawImage] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [autoCropNote, setAutoCropNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({
    x: 0,
    y: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  });
  const imgDimsRef = useRef({ width: 0, height: 0 });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setStreamResolution(null);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Ensure <video> always receives streamRef after React mounts the element (prevents black screen)
  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
    }
    video.play().catch(() => {});
  }, [cameraActive, facingMode]);

  // Keep polling active phone session so retakes on the SAME link/QR automatically replace the photo in the form
  useEffect(() => {
    if (!remoteSession?.sessionId) return;
    const activeSessionId = remoteSession.sessionId;
    let cancelled = false;

    const timer = setInterval(async () => {
      if (cancelled || pollingInFlightRef.current) {
        return;
      }
      pollingInFlightRef.current = true;
      try {
        const sinceParam = lastSyncedVersionRef.current
          ? `?since=${encodeURIComponent(lastSyncedVersionRef.current)}`
          : "";
        const res = await fetch(
          `/api/photo-session/${encodeURIComponent(activeSessionId)}${sinceParam}`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          unchanged?: boolean;
          hasPhoto?: boolean;
          id_photo?: string;
          photoVersion?: string;
        };
        if (data.unchanged || !data.hasPhoto || !data.id_photo) return;

        const sig = `${data.photoVersion || ""}|${data.id_photo.length}|${data.id_photo.slice(-40)}`;
        if (sig === lastSyncedSignatureRef.current) return;

        const isRetake = lastSyncedSignatureRef.current !== "";
        lastSyncedVersionRef.current = data.photoVersion || String(Date.now());
        lastSyncedSignatureRef.current = sig;

        onChange(data.id_photo);
        setRemoteQrOpen(false);
        setRemoteQrExpanded(false);
        toast({
          type: "success",
          title: isRetake ? "School ID Photo Updated!" : "School ID Photo Synced!",
          message: isRetake
            ? "Retake from phone replaced the previous photo. Uploads to Drive upon Submit."
            : "HD photo from phone attached to this form. Uploads to Drive upon Submit.",
        });
      } catch {
        // Ignore transient network errors while polling
      } finally {
        pollingInFlightRef.current = false;
      }
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [remoteSession, onChange, toast]);

  const handleOpenRemoteQr = async () => {
    setCreatingRemote(true);
    try {
      const res = await fetch("/api/photo-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: studentInfo?.studentName || "",
          lrn: studentInfo?.lrn || "",
          gradeLevel: studentInfo?.gradeLevel || "",
          sex: studentInfo?.sex || "",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        sessionId?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.sessionId || !data.token) {
        toast({
          type: "error",
          title: "QR Session Error",
          message: data.error || "Could not generate mobile photo link.",
        });
        return;
      }

      const url = `${window.location.origin}/photo-capture/${data.sessionId}?info=${encodeURIComponent(
        data.token
      )}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 440, margin: 2 });
      lastSyncedVersionRef.current = "";
      lastSyncedSignatureRef.current = "";
      setRemoteSession({ sessionId: data.sessionId, url, qrDataUrl });
      setRemoteQrOpen(true);
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to create mobile photo QR session.",
      });
    } finally {
      setCreatingRemote(false);
    }
  };

  const requestCameraWithFallback = async (
    mode: "user" | "environment"
  ): Promise<MediaStream> => {
    const attempts: MediaStreamConstraints[] = [
      {
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      },
      {
        video: { facingMode: mode },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];

    let lastErr: unknown = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastErr = err;
        const name = err instanceof DOMException ? err.name : "";
        // If user explicitly denied permission, don't retry further prompts
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          throw err;
        }
      }
    }
    throw lastErr;
  };

  const handleAllowCamera = async (
    mode: "user" | "environment" = facingMode
  ) => {
    setCameraStatus(null);
    stopCamera();

    const isLocalhost =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");

    if (
      typeof window !== "undefined" &&
      !window.isSecureContext &&
      !isLocalhost
    ) {
      setCameraStatus({
        kind: "insecure",
        message:
          "Live browser camera requires HTTPS on mobile/network devices. Please tap 'Upload / Native Camera' below to take a high-res photo directly with your phone's camera.",
      });
      toast({
        type: "info",
        title: "Use Native Camera on HTTP",
        message:
          "Tap 'Upload / Native Camera' to launch your phone camera directly.",
      });
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraStatus({
        kind: "error",
        message:
          "Live camera API is not supported in this browser. Use 'Upload / Native Camera' below.",
      });
      return;
    }

    // Stop any active camera stream before acquiring a new one (prevents black screen on mobile)
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setRequestingCam(true);
    try {
      const stream = await requestCameraWithFallback(mode);
      streamRef.current = stream;
      setCameraActive(true);

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.();
      if (settings?.width && settings?.height) {
        setStreamResolution(`${settings.width}×${settings.height}`);
      }

      toast({
        type: "success",
        title: "Camera Connected",
        message: "Align face inside the portrait guide and tap Capture.",
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      const msg =
        err instanceof Error ? err.message : "Camera permission denied.";
      const isDenied =
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        msg.toLowerCase().includes("denied");

      setCameraStatus({
        kind: isDenied ? "denied" : "error",
        message: isDenied
          ? "Camera permission was blocked or denied."
          : `Could not start camera (${msg}). Use 'Upload / Native Camera' below.`,
      });
      toast({
        type: "warning",
        title: isDenied ? "Camera Permission Needed" : "Camera Unavailable",
        message:
          "Follow the browser steps shown or use Upload / Native Camera.",
      });
      setCameraActive(false);
    } finally {
      setRequestingCam(false);
    }
  };

  const handleToggleCamera = () => {
    const next = facingMode === "user" ? "environment" : "user";
    setFacingMode(next);
    if (cameraActive) {
      handleAllowCamera(next);
    }
  };

  const handleCaptureFromVideo = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.96);
    stopCamera();
    openAutoCropper(dataUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraStatus(null);
    stopCamera();

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        openAutoCropper(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const computeAutoFraming = async (
    img: HTMLImageElement
  ): Promise<{ zoom: number; offset: { x: number; y: number }; note: string }> => {
    // Try browser FaceDetector API when supported (Chrome/Edge)
    const win = window as unknown as {
      FaceDetector?: new (opts?: {
        fastMode?: boolean;
        maxDetectedFaces?: number;
      }) => FaceDetectorLike;
    };

    if (win.FaceDetector) {
      try {
        const detector = new win.FaceDetector({
          fastMode: true,
          maxDetectedFaces: 1,
        });
        const faces = await detector.detect(img);
        if (faces.length > 0) {
          const box = faces[0].boundingBox;
          const baseScale = Math.max(
            PREVIEW_W / img.width,
            PREVIEW_H / img.height
          );
          // Target face height ~38% of ID portrait height
          const desiredFaceH = PREVIEW_H * 0.38;
          const currentFaceH = box.height * baseScale;
          const idealZoom = Math.max(
            1,
            Math.min(2.2, desiredFaceH / Math.max(currentFaceH, 1))
          );

          const scale = baseScale * idealZoom;
          const faceCenterX = (box.x + box.width / 2) * scale;
          const faceCenterY = (box.y + box.height / 2) * scale;
          const imgCenterX = (img.width * scale) / 2;
          const imgCenterY = (img.height * scale) / 2;

          // Position face slightly above vertical center (40% from top)
          const targetYOffset = -PREVIEW_H * 0.08;
          const offX = Math.max(
            -120,
            Math.min(120, imgCenterX - faceCenterX)
          );
          const offY = Math.max(
            -120,
            Math.min(120, imgCenterY - faceCenterY + targetYOffset)
          );

          return {
            zoom: Number(idealZoom.toFixed(2)),
            offset: { x: Math.round(offX), y: Math.round(offY) },
            note: "Auto-framed using face detection",
          };
        }
      } catch {
        // Fallback cleanly to portrait framing
      }
    }

    // Smart portrait center-upper-third framing fallback
    return {
      zoom: 1.05,
      offset: { x: 0, y: 10 },
      note: "Auto-cropped to 4:5 School ID portrait",
    };
  };

  const openAutoCropper = (dataUrl: string) => {
    const img = new Image();
    img.onload = async () => {
      imgDimsRef.current = { width: img.width, height: img.height };
      const framing = await computeAutoFraming(img);
      setZoom(framing.zoom);
      setOffset(framing.offset);
      setAutoCropNote(framing.note);
      setRawImage(dataUrl);
    };
    img.src = dataUrl;
  };

  const handleResetAutoCenter = () => {
    if (!rawImage) return;
    openAutoCropper(rawImage);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: Math.max(-140, Math.min(140, dragStartRef.current.startOffsetX + dx)),
      y: Math.max(-140, Math.min(140, dragStartRef.current.startOffsetY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSaveCrop = () => {
    if (!rawImage) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = EXPORT_W;
      canvas.height = EXPORT_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, EXPORT_W, EXPORT_H);

      const baseScale = Math.max(
        PREVIEW_W / img.width,
        PREVIEW_H / img.height
      );
      const ratioX = EXPORT_W / PREVIEW_W;
      const ratioY = EXPORT_H / PREVIEW_H;
      const effectiveScale = baseScale * zoom * ratioX;

      const drawW = img.width * effectiveScale;
      const drawH = img.height * effectiveScale;
      const drawX = (EXPORT_W - drawW) / 2 + offset.x * ratioX;
      const drawY = (EXPORT_H - drawH) / 2 + offset.y * ratioY;

      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      const croppedDataUrl = canvas.toDataURL("image/jpeg", 0.95);
      onChange(croppedDataUrl);
      setRawImage(null);
      setAutoCropNote(null);

      toast({
        type: "success",
        title: "ID Photo Saved",
        message: `High-resolution (${EXPORT_W}×${EXPORT_H}) School ID portrait attached.`,
      });
    };
    img.src = rawImage;
  };

  const handleRemovePhoto = async () => {
    const ok = await confirm({
      title: "Remove Student ID Photo?",
      message:
        "This will clear the attached School ID photo from the enrollment form.",
      confirmLabel: "Remove Photo",
      tone: "danger",
    });
    if (ok) {
      onChange("");
      toast({
        type: "info",
        title: "ID Photo Removed",
        message: "You can capture or upload a new photo anytime.",
      });
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            School ID Photo (4:5 Portrait)
          </h3>
          <p className="text-xs text-slate-500">
            High-res capture with automatic School ID framing.
          </p>
        </div>
        {value && !rawImage && !cameraActive && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Ready
          </span>
        )}
      </div>

      {/* Helpful Camera Permission / HTTPS Status Box */}
      {cameraStatus && (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1.5">
              <p className="font-bold">{cameraStatus.message}</p>
              {cameraStatus.kind === "denied" && (
                <ol className="list-inside list-decimal space-y-0.5 text-[11px] text-amber-800">
                  <li>
                    Tap the <strong>Lock / Tune icon</strong> next to the
                    browser address bar.
                  </li>
                  <li>
                    Set <strong>Camera</strong> permission to{" "}
                    <strong>Allow</strong>.
                  </li>
                  <li>
                    Tap <strong>Allow Camera</strong> below, or use{" "}
                    <strong>Upload / Native Camera</strong>.
                  </li>
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mode 1: Auto-Cropping & Fine-Tune View */}
      {rawImage && (
        <div className="flex flex-col items-center gap-3">
          {autoCropNote && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
              <Sparkles className="h-3 w-3" /> {autoCropNote}
            </span>
          )}

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ width: PREVIEW_W, height: PREVIEW_H }}
            className="relative cursor-grab touch-none overflow-hidden rounded-xl border-2 border-blue-600 bg-slate-900 shadow-inner active:cursor-grabbing"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={rawImage}
              alt="ID Crop Preview"
              draggable={false}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                width:
                  imgDimsRef.current.width / imgDimsRef.current.height >=
                  PREVIEW_W / PREVIEW_H
                    ? "auto"
                    : "100%",
                height:
                  imgDimsRef.current.width / imgDimsRef.current.height >=
                  PREVIEW_W / PREVIEW_H
                    ? "100%"
                    : "auto",
                minWidth: "100%",
                minHeight: "100%",
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`,
                transformOrigin: "center center",
              }}
            />
            {/* Head & Shoulders ID Portrait Guide */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="h-28 w-22 rounded-full border border-dashed border-white/70" />
              <div className="mt-1 h-14 w-36 rounded-t-full border-t border-dashed border-white/60" />
            </div>
          </div>

          <div className="flex w-full max-w-xs items-center gap-2">
            <ZoomIn className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zoom ID photo"
              className="w-full accent-blue-600"
            />
            <span className="w-10 text-right text-xs font-medium text-slate-600">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <div className="flex w-full flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRawImage(null)}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button
              type="button"
              onClick={handleResetAutoCenter}
              className="flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              title="Re-center portrait"
            >
              <Maximize2 className="h-3.5 w-3.5" /> Auto-Fit
            </button>
            <button
              type="button"
              onClick={handleSaveCrop}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              <Check className="h-3.5 w-3.5" /> Save ID
            </button>
          </div>
        </div>
      )}

      {/* Mode 2: Live High-Res Camera Preview */}
      {!rawImage && cameraActive && (
        <div className="flex flex-col items-center gap-3">
          <div
            style={{ width: PREVIEW_W, height: PREVIEW_H }}
            className="relative overflow-hidden rounded-xl border-2 border-blue-600 bg-black shadow-md"
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${
                facingMode === "user" ? "-scale-x-100" : ""
              }`}
            />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="h-28 w-22 rounded-full border border-dashed border-white/70" />
              <div className="mt-1 h-14 w-36 rounded-t-full border-t border-dashed border-white/60" />
            </div>
            {streamResolution && (
              <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white">
                {streamResolution}
              </span>
            )}
          </div>

          <div className="flex w-full flex-wrap gap-2">
            <button
              type="button"
              onClick={handleToggleCamera}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Switch Front / Rear Camera"
            >
              <SwitchCamera className="h-4 w-4" />
              {facingMode === "user" ? "Rear" : "Front"}
            </button>
            <button
              type="button"
              onClick={handleCaptureFromVideo}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              <Camera className="h-4 w-4" /> Capture High-Res
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-100"
              title="Close Camera"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mode 3: Saved Portrait or Allow Camera / Upload */}
      {!rawImage && !cameraActive && (
        <div className="flex flex-col items-center gap-3">
          {value ? (
            <div
              style={{ width: 168, height: 210 }}
              className="relative overflow-hidden rounded-xl border-2 border-emerald-500 bg-white shadow-sm"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={value}
                alt="Saved Student ID"
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div
              style={{ width: 168, height: 210 }}
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center text-slate-400"
            >
              <Camera className="mb-2 h-8 w-8 text-slate-300" />
              <span className="px-3 text-xs font-medium text-slate-500">
                4:5 School ID Portrait
              </span>
              <span className="mt-0.5 px-3 text-[11px] text-slate-400">
                800×1000 High-Res
              </span>
            </div>
          )}

          <div className="grid w-full grid-cols-1 gap-2">
            <button
              type="button"
              disabled={requestingCam}
              onClick={() => handleAllowCamera(facingMode)}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-60"
            >
              {requestingCam ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Requesting Camera Permission...
                </>
              ) : value ? (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Retake with Camera
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  Allow Camera
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-100"
            >
              <Upload className="h-4 w-4 text-blue-600" />
              Upload / Native Camera
            </button>

            {!hideRemoteQr && (
              <button
                type="button"
                disabled={creatingRemote}
                onClick={() => {
                  if (remoteSession && !remoteQrOpen) {
                    setRemoteQrOpen(true);
                  } else {
                    handleOpenRemoteQr();
                  }
                }}
                className="flex items-center justify-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2.5 text-xs font-bold text-indigo-800 shadow-xs transition hover:bg-indigo-100 disabled:opacity-60"
              >
                {creatingRemote ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <QrCode className="h-4 w-4 text-indigo-700" />
                )}
                {remoteSession
                  ? "Show Active Phone QR / Link"
                  : "Take Photo via Phone (QR / Link)"}
              </button>
            )}
          </div>

          {remoteSession && !remoteQrOpen && value && (
            <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
              <span>Phone link active — retakes auto-replace photo</span>
              <button
                type="button"
                onClick={() => setRemoteSession(null)}
                className="font-bold text-emerald-900 underline hover:text-emerald-700"
              >
                Disconnect
              </button>
            </div>
          )}

          {remoteQrOpen && remoteSession && (
            <div className="mt-2 w-full rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-center">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
                  <Smartphone className="h-4 w-4" /> Scan on Any Phone Camera
                </span>
                <button
                  type="button"
                  onClick={() => setRemoteQrOpen(false)}
                  className="rounded-md p-1 text-slate-500 hover:bg-white"
                  aria-label="Close QR panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {studentInfo?.studentName && (
                <p className="mb-2 truncate text-[11px] font-bold text-indigo-800">
                  For: {studentInfo.studentName}
                </p>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={remoteSession.qrDataUrl}
                alt="Mobile Photo Capture QR"
                onClick={() => setRemoteQrExpanded(true)}
                title="Click to enlarge QR"
                className="mx-auto h-64 w-64 cursor-pointer rounded-xl border-2 border-indigo-200 bg-white p-2.5 shadow-sm transition hover:scale-[1.02] sm:h-72 sm:w-72"
              />
              <div className="mt-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-indigo-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Waiting for photographer to sync photo...
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRemoteQrExpanded(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-800"
                >
                  <Maximize2 className="h-3.5 w-3.5" /> Enlarge QR
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(remoteSession.url);
                      toast({
                        type: "success",
                        title: "Link Copied!",
                        message: "Send this link to the photographer's cellphone.",
                      });
                    } catch {
                      toast({
                        type: "info",
                        title: "Copy Link",
                        message: remoteSession.url,
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Photo Link
                </button>
              </div>
            </div>
          )}

          {remoteQrExpanded && remoteSession && (
            <div
              role="dialog"
              aria-modal="true"
              onClick={() => setRemoteQrExpanded(false)}
              className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-3xl border border-indigo-200 bg-white p-6 text-center shadow-2xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-extrabold text-indigo-900">
                    <Smartphone className="h-5 w-5" /> Scan to Take ID Photo
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoteQrExpanded(false)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Close enlarged QR"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {studentInfo?.studentName && (
                  <p className="mb-3 text-sm font-extrabold text-slate-900">
                    {studentInfo.studentName}
                  </p>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={remoteSession.qrDataUrl}
                  alt="Enlarged Mobile Photo Capture QR"
                  className="mx-auto h-72 w-72 rounded-2xl border-2 border-indigo-200 bg-white p-3 shadow-sm sm:h-80 sm:w-80"
                />
                <div className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold text-indigo-700">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Waiting for photographer to sync photo...
                </div>
              </div>
            </div>
          )}

          {value && (
            <button
              type="button"
              onClick={handleRemovePhoto}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove Photo
            </button>
          )}
        </div>
      )}

      {/* Reliable Fallback File Input (opens native mobile camera or file picker) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture={defaultFacingMode}
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
