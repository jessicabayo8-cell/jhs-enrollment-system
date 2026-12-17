"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useFeedback } from "./FeedbackProvider";

interface SmartDocumentCaptureProps {
  label: string;
  subtitle: string;
  mode: "id" | "psa";
  value: string;
  required?: boolean;
  onChange: (dataUrl: string) => void;
}

interface QualityResult {
  ok: boolean;
  hint: string;
  brightness: number;
  sharpness: number;
}

function analyzeImageData(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): QualityResult {
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const step = 2;
  let sumLum = 0;
  let count = 0;
  let edgeSum = 0;
  let edgeCount = 0;

  const lumAt = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    return (
      0.299 * imgData[idx] +
      0.587 * imgData[idx + 1] +
      0.114 * imgData[idx + 2]
    );
  };

  for (let y = 2; y < h - 2; y += step) {
    for (let x = 2; x < w - 2; x += step) {
      const c = lumAt(x, y);
      sumLum += c;
      count++;

      // Simple Laplacian edge magnitude
      const lap = Math.abs(
        4 * c -
          lumAt(x - 1, y) -
          lumAt(x + 1, y) -
          lumAt(x, y - 1) -
          lumAt(x, y + 1)
      );
      edgeSum += lap;
      edgeCount++;
    }
  }

  const brightness = count > 0 ? sumLum / count : 0;
  const sharpness = edgeCount > 0 ? edgeSum / edgeCount : 0;

  if (brightness < 50) {
    return {
      ok: false,
      hint: "Madilim ang kuha — buksan ang ilaw (lit light) o lumipat sa maliwanag.",
      brightness,
      sharpness,
    };
  }
  if (brightness > 240) {
    return {
      ok: false,
      hint: "Sobrang silaw/liwanag — iwasan ang glare ng ilaw.",
      brightness,
      sharpness,
    };
  }
  if (sharpness < 7.5) {
    return {
      ok: false,
      hint: "Malabo o malayo — ilapit ng konti ang camera sa box, clean surface, at i-steady.",
      brightness,
      sharpness,
    };
  }

  return {
    ok: true,
    hint: "Clear & Valid! Auto-capturing...",
    brightness,
    sharpness,
  };
}

export default function SmartDocumentCapture({
  label,
  subtitle,
  mode,
  value,
  required = false,
  onChange,
}: SmartDocumentCaptureProps) {
  const { toast } = useFeedback();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzerTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const goodFramesRef = useRef(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [requestingCam, setRequestingCam] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [liveHint, setLiveHint] = useState<string>(
    "Point camera inside the box"
  );
  const [isFrameValid, setIsFrameValid] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (analyzerTimerRef.current) {
      clearInterval(analyzerTimerRef.current);
      analyzerTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    goodFramesRef.current = 0;
    setCameraActive(false);
    setIsFrameValid(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const validateAndAcceptDataUrl = useCallback(
    async (dataUrl: string) => {
      const img = new Image();
      img.onload = async () => {
        if (img.width < 320 || img.height < 220) {
          const msg =
            "Masyadong maliit or malabo ang image. Ilapit ng konte at siguraduhing malinaw.";
          setValidationError(msg);
          toast({ type: "warning", title: "Invalid Document Image", message: msg });
          return;
        }

        // Analyze downscaled canvas for brightness + sharpness
        const sampleW = 240;
        const sampleH = Math.max(
          120,
          Math.round((img.height / img.width) * sampleW)
        );
        const canvas = document.createElement("canvas");
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, sampleW, sampleH);
        const quality = analyzeImageData(ctx, sampleW, sampleH);

        if (!quality.ok) {
          setValidationError(quality.hint);
          toast({
            type: "warning",
            title: "Document Not Clear / Invalid",
            message: quality.hint,
          });
          return;
        }

        // Export crisp high-res JPEG (max 1400px)
        const maxDim = 1400;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const outCanvas = document.createElement("canvas");
        outCanvas.width = Math.round(img.width * scale);
        outCanvas.height = Math.round(img.height * scale);
        const outCtx = outCanvas.getContext("2d");
        if (!outCtx) return;
        outCtx.drawImage(img, 0, 0, outCanvas.width, outCanvas.height);

        const finalUrl = outCanvas.toDataURL("image/jpeg", 0.9);
        setValidationError(null);
        onChange(finalUrl);
        toast({
          type: "success",
          title: `${label} Verified & Captured!`,
          message: "Document passed clarity and validity checks.",
        });
      };
      img.src = dataUrl;
    },
    [label, onChange, toast]
  );

  const captureFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopCamera();
    validateAndAcceptDataUrl(dataUrl);
  }, [stopCamera, validateAndAcceptDataUrl]);

  const startAutoAnalyzer = useCallback(() => {
    if (analyzerTimerRef.current) clearInterval(analyzerTimerRef.current);
    goodFramesRef.current = 0;

    analyzerTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0) return;

      const sampleW = 180;
      const sampleH = mode === "id" ? 114 : 230;
      const canvas = document.createElement("canvas");
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Sample center region of video
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const cropW = vw * 0.78;
      const cropH =
        mode === "id" ? cropW / 1.58 : Math.min(vh * 0.85, cropW * 1.3);
      const sx = Math.max(0, (vw - cropW) / 2);
      const sy = Math.max(0, (vh - cropH) / 2);

      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, sampleW, sampleH);
      const q = analyzeImageData(ctx, sampleW, sampleH);
      setLiveHint(q.hint);
      setIsFrameValid(q.ok);

      if (q.ok) {
        goodFramesRef.current += 1;
        // Auto-capture after 2 consecutive valid frames (~700ms steady hold)
        if (goodFramesRef.current >= 2) {
          captureFromVideo();
        }
      } else {
        goodFramesRef.current = 0;
      }
    }, 350);
  }, [captureFromVideo, mode]);

  const handleAllowCamera = async (
    targetMode: "environment" | "user" = facingMode
  ) => {
    setValidationError(null);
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
      const msg =
        "Live camera requires HTTPS. Please use 'Upload / Native Camera' below.";
      setValidationError(msg);
      return;
    }

    if (!navigator?.mediaDevices?.getUserMedia) {
      setValidationError(
        "Camera API not supported in this browser. Please use 'Upload / Native Camera'."
      );
      return;
    }

    setRequestingCam(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setCameraActive(true);
      setLiveHint("Itapat sa box — mag-a-auto capture kapag malinaw...");

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          startAutoAnalyzer();
        }
      });
    } catch {
      const msg =
        "Camera permission denied. Allow camera in browser settings or use 'Upload / Native Camera'.";
      setValidationError(msg);
      toast({ type: "warning", title: "Camera Blocked", message: msg });
    } finally {
      setRequestingCam(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        validateAndAcceptDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            {label} {required && <span className="text-rose-600">*</span>}
          </h4>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {value && !cameraActive && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Valid &amp; Ready
          </span>
        )}
      </div>

      {validationError && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">{validationError}</p>
            <p className="mt-0.5 text-[11px] text-amber-800">
              Tip: Lit light, clean flat surface, ilapit o ilayo ng konte ang
              camera sa box.
            </p>
          </div>
        </div>
      )}

      {/* Live Auto-Capture Camera View */}
      {cameraActive && (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-64 w-full object-cover sm:h-72"
            />
            {/* Target Box Overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
              <div
                className={`flex items-center justify-center rounded-xl border-4 transition-colors duration-200 ${
                  isFrameValid
                    ? "border-emerald-400 bg-emerald-500/15 shadow-[0_0_25px_rgba(52,211,153,0.6)]"
                    : "border-dashed border-white/80 bg-black/10"
                } ${
                  mode === "id"
                    ? "aspect-[1.58/1] w-[84%] max-w-[320px]"
                    : "aspect-[3/4] h-[82%]"
                }`}
              >
                {isFrameValid && (
                  <div className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow">
                    <CheckCircle2 className="h-4 w-4" /> Auto-Capturing!
                  </div>
                )}
              </div>
              <div
                className={`mt-2 rounded-full px-3 py-1 text-[11px] font-bold shadow ${
                  isFrameValid
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-900/80 text-white"
                }`}
              >
                {liveHint}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const next =
                  facingMode === "environment" ? "user" : "environment";
                setFacingMode(next);
                handleAllowCamera(next);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <SwitchCamera className="h-4 w-4" />
              Switch Cam
            </button>
            <button
              type="button"
              onClick={captureFromVideo}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              <Camera className="h-4 w-4" /> Manual Capture
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Preview or Capture Controls */}
      {!cameraActive && (
        <div className="space-y-3">
          {value && (
            <div className="relative overflow-hidden rounded-xl border-2 border-emerald-500 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={value}
                alt={label}
                className="max-h-56 w-full object-contain bg-slate-100"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={requestingCam}
              onClick={() => handleAllowCamera(facingMode)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {requestingCam ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {value ? "Retake (Auto-Capture)" : "Allow Camera (Auto-Capture)"}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Upload className="h-4 w-4 text-blue-600" />
              Upload / Native Camera
            </button>
          </div>

          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove Document
            </button>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
