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
import type { ParentIdType } from "@/lib/types";

interface SmartDocumentCaptureProps {
  label: string;
  subtitle: string;
  mode: "id" | "psa";
  side?: "front" | "back";
  expectedIdType?: ParentIdType | "";
  value: string;
  required?: boolean;
  onChange: (dataUrl: string) => void;
}

const REQUIRED_STEADY_FRAMES = 4;

// Shared singleton Tesseract worker for fast repeated OCR verification
let ocrWorkerPromise: Promise<import("tesseract.js").Worker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

function getOcrWorker(): Promise<import("tesseract.js").Worker> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      return await createWorker("eng");
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

function runFastOcr(imageSource: string | HTMLCanvasElement): Promise<string> {
  const task = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    const res = await worker.recognize(imageSource);
    return res?.data?.text || "";
  });
  ocrQueue = task.catch(() => {});
  return task;
}

const ID_TYPE_KEYWORDS: Record<ParentIdType, string[]> = {
  "PRC ID": [
    "PRC",
    "PROFESSIONAL REGULATION",
    "REGULATION COMMISSION",
    "PROFESSION",
  ],
  "National ID (PhilSys)": [
    "PHILSYS",
    "PAMBANSANG",
    "PAGKAKAKILANLAN",
    "PHILIPPINE IDENTIFICATION",
    "PCN",
    "PSA",
  ],
  "Driver's License (LTO)": [
    "DRIVER",
    "LTO",
    "LAND TRANSPORTATION",
    "LICENSE",
    "RESTRICTIONS",
    "DL CODE",
  ],
  Passport: [
    "PASSPORT",
    "PASAPORTE",
    "FOREIGN AFFAIRS",
    "DFA",
    "PHL",
  ],
  "Postal ID": ["POSTAL", "PHLPOST", "PHILIPPINE POSTAL"],
  "UMID / SSS ID": [
    "UMID",
    "SSS",
    "SOCIAL SECURITY",
    "UNIFIED MULTI",
    "CRN",
  ],
  "Voter's ID": [
    "COMELEC",
    "VOTER",
    "COMMISSION ON ELECTIONS",
    "PRECINCT",
  ],
  "Senior Citizen / PWD ID": [
    "SENIOR CITIZEN",
    "OSCA",
    "PWD",
    "DISABILITY",
    "NCDA",
  ],
};

const PSA_STRONG_PHRASES = [
  "CERTIFICATE OF LIVE BIRTH",
  "PHILIPPINE STATISTICS",
  "NATIONAL STATISTICS",
  "CIVIL REGISTRAR",
  "LIVE BIRTH",
];

const PSA_SUPPORTING_KEYWORDS = [
  "PSA",
  "REPUBLIC OF THE PHILIPPINES",
  "DATE OF BIRTH",
  "PLACE OF BIRTH",
  "BIRTH",
  "CHILD",
  "SEX",
  "FATHER",
  "MOTHER",
];

function verifyOcrText(
  rawText: string,
  mode: "id" | "psa",
  side: "front" | "back",
  expectedIdType?: ParentIdType | ""
): { valid: boolean; reason?: string } {
  const normalized = rawText.toUpperCase().replace(/[^A-Z0-9\s]/g, " ");
  const compact = normalized.replace(/\s+/g, "");

  if (compact.length < 10) {
    return {
      valid: false,
      reason:
        "Walang mabasa na malinaw na text sa document. Siguraduhing maliwanag, malinaw, at nakasentro ang buong ID/PSA.",
    };
  }

  if (mode === "id") {
    if (side === "front" && expectedIdType) {
      const keywords = ID_TYPE_KEYWORDS[expectedIdType] || [];
      const matched = keywords.some((kw) => normalized.includes(kw));
      if (!matched) {
        return {
          valid: false,
          reason: `ID Mismatch: Hindi tugma sa piniling "${expectedIdType}". Siguraduhing tamang ${expectedIdType} (Front) ang hawak at malinaw ang title ng ID.`,
        };
      }
    }
    return { valid: true };
  }

  // PSA mode
  const hasStrongPhrase = PSA_STRONG_PHRASES.some((phrase) =>
    normalized.includes(phrase)
  );
  const supportHits = PSA_SUPPORTING_KEYWORDS.filter((kw) =>
    normalized.includes(kw)
  ).length;

  if (!hasStrongPhrase && supportHits < 2) {
    return {
      valid: false,
      reason:
        "Invalid PSA Birth Certificate: Hindi ma-detect ang PSA / Certificate of Live Birth details. Ilagay sa maliwanag at patag na surface.",
    };
  }

  return { valid: true };
}

interface QualityResult {
  ok: boolean;
  hint: string;
  brightness: number;
  sharpness: number;
  lumaBuffer: Uint8Array;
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
  const lumaBuffer = new Uint8Array(Math.ceil(w / 4) * Math.ceil(h / 4));
  let bufIdx = 0;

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
      if (y % 4 === 2 && x % 4 === 2 && bufIdx < lumaBuffer.length) {
        lumaBuffer[bufIdx++] = Math.round(c);
      }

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

  if (brightness < 40) {
    return {
      ok: false,
      hint: "Madilim ang kuha — buksan ang ilaw (lit light) o lumipat sa maliwanag.",
      brightness,
      sharpness,
      lumaBuffer,
    };
  }
  if (brightness > 245) {
    return {
      ok: false,
      hint: "Sobrang silaw/liwanag — iwasan ang glare ng ilaw.",
      brightness,
      sharpness,
      lumaBuffer,
    };
  }
  if (sharpness < 4.2) {
    return {
      ok: false,
      hint: "Malabo o hindi nakatapat — ilagay nang maayos sa loob ng box, clean surface, at i-steady.",
      brightness,
      sharpness,
      lumaBuffer,
    };
  }

  return {
    ok: true,
    hint: "Aligned & clear! Hold steady...",
    brightness,
    sharpness,
    lumaBuffer,
  };
}

export default function SmartDocumentCapture({
  label,
  subtitle,
  mode,
  side = "front",
  expectedIdType = "",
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
  const prevLumaRef = useRef<Uint8Array | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [requestingCam, setRequestingCam] = useState(false);
  const [verifyingOcr, setVerifyingOcr] = useState(false);
  const [steadyCount, setSteadyCount] = useState(0);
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
    prevLumaRef.current = null;
    setSteadyCount(0);
    setCameraActive(false);
    setIsFrameValid(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const validateAndAcceptDataUrl = useCallback(
    async (dataUrl: string) => {
      if (mode === "id" && !expectedIdType) {
        const msg =
          "Please select the Parent/Guardian's Valid Government ID Type first before capturing or uploading.";
        setValidationError(msg);
        toast({ type: "warning", title: "Select ID Type First", message: msg });
        return;
      }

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

        // Strict OCR Document & ID Type Authenticity Check (fast 760px grayscale canvas + cached worker)
        setVerifyingOcr(true);
        setValidationError(null);
        try {
          const ocrMax = 760;
          const ocrScale = Math.min(1, ocrMax / Math.max(img.width, img.height));
          const ocrCanvas = document.createElement("canvas");
          ocrCanvas.width = Math.max(320, Math.round(img.width * ocrScale));
          ocrCanvas.height = Math.max(200, Math.round(img.height * ocrScale));
          const ocrCtx = ocrCanvas.getContext("2d");
          if (ocrCtx) {
            ocrCtx.filter = "grayscale(100%) contrast(125%)";
            ocrCtx.drawImage(img, 0, 0, ocrCanvas.width, ocrCanvas.height);
          }
          const ocrText = await runFastOcr(ocrCtx ? ocrCanvas : finalUrl);
          const check = verifyOcrText(ocrText, mode, side, expectedIdType);
          if (!check.valid) {
            setValidationError(check.reason || "Document verification failed.");
            toast({
              type: "error",
              title: "Document Verification Failed",
              message: check.reason || "Could not verify document.",
            });
            return;
          }
        } catch {
          const msg =
            "Could not verify document text. Please retake in better lighting and ensure all text is readable.";
          setValidationError(msg);
          toast({ type: "warning", title: "OCR Check Failed", message: msg });
          return;
        } finally {
          setVerifyingOcr(false);
        }

        setValidationError(null);
        onChange(finalUrl);
        toast({
          type: "success",
          title: `${label} Verified & Captured!`,
          message:
            mode === "id" && expectedIdType
              ? `Verified as ${expectedIdType} (${side.toUpperCase()}).`
              : "Document passed clarity and OCR authenticity checks.",
        });
      };
      img.src = dataUrl;
    },
    [expectedIdType, label, mode, onChange, side, toast]
  );

  const captureFromVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    // Crop cleanly around the guide box region with slight padding
    const cropW = vw * 0.84;
    const cropH =
      mode === "id"
        ? Math.min(vh * 0.88, cropW / 1.52)
        : Math.min(vh * 0.9, cropW * 1.32);
    const sx = Math.max(0, (vw - cropW) / 2);
    const sy = Math.max(0, (vh - cropH) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cropW);
    canvas.height = Math.round(cropH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopCamera();
    validateAndAcceptDataUrl(dataUrl);
  }, [mode, stopCamera, validateAndAcceptDataUrl]);

  const startAutoAnalyzer = useCallback(() => {
    if (analyzerTimerRef.current) clearInterval(analyzerTimerRef.current);
    goodFramesRef.current = 0;
    prevLumaRef.current = null;
    setSteadyCount(0);

    analyzerTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

      const sampleW = 200;
      const sampleH = mode === "id" ? 126 : 250;
      const canvas = document.createElement("canvas");
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Sample center region of video safely for both portrait and landscape streams
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      let cropW = vw * 0.78;
      let cropH = mode === "id" ? cropW / 1.58 : cropW * 1.3;
      if (cropH > vh * 0.85) {
        cropH = vh * 0.85;
        cropW = mode === "id" ? Math.min(vw * 0.9, cropH * 1.58) : cropH / 1.3;
      }
      const sx = Math.max(0, (vw - cropW) / 2);
      const sy = Math.max(0, (vh - cropH) / 2);

      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, sampleW, sampleH);
      const q = analyzeImageData(ctx, sampleW, sampleH);

      // Check frame-to-frame steadiness with mobile micro-shake tolerance
      let isSteady = true;
      if (prevLumaRef.current && prevLumaRef.current.length === q.lumaBuffer.length) {
        let diffSum = 0;
        for (let i = 0; i < q.lumaBuffer.length; i++) {
          diffSum += Math.abs(q.lumaBuffer[i] - prevLumaRef.current[i]);
        }
        const avgDiff = diffSum / q.lumaBuffer.length;
        if (avgDiff > 14) {
          isSteady = false;
        }
      }
      prevLumaRef.current = q.lumaBuffer;

      if (!q.ok) {
        goodFramesRef.current = Math.max(0, goodFramesRef.current - 1);
        setSteadyCount(goodFramesRef.current);
        setIsFrameValid(false);
        setLiveHint(q.hint);
        return;
      }

      if (!isSteady) {
        goodFramesRef.current = Math.max(0, goodFramesRef.current - 1);
        setSteadyCount(goodFramesRef.current);
        setIsFrameValid(false);
        setLiveHint("Gumagalaw ang camera — hawakan nang steady sa loob ng box.");
        return;
      }

      goodFramesRef.current += 1;
      setSteadyCount(goodFramesRef.current);
      setIsFrameValid(true);
      setLiveHint(
        `Maayos! Hold steady (${goodFramesRef.current}/${REQUIRED_STEADY_FRAMES})...`
      );

      if (goodFramesRef.current >= REQUIRED_STEADY_FRAMES) {
        captureFromVideo();
      }
    }, 350);
  }, [captureFromVideo, mode]);

  const handleAllowCamera = async (
    targetMode: "environment" | "user" = facingMode
  ) => {
    if (mode === "id" && !expectedIdType) {
      const msg =
        "Please select the Parent/Guardian's Valid Government ID Type first.";
      setValidationError(msg);
      toast({ type: "warning", title: "Select ID Type First", message: msg });
      return;
    }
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
    // Pre-warm OCR worker in background so verification right after capture is fast
    getOcrWorker().catch(() => {});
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
                  <div className="flex flex-col items-center gap-1.5 rounded-xl bg-emerald-600/95 px-3 py-1.5 text-xs font-bold text-white shadow">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Hold Steady ({steadyCount}/
                      {REQUIRED_STEADY_FRAMES})
                    </div>
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-emerald-900/50">
                      <div
                        className="h-full bg-white transition-all duration-200"
                        style={{
                          width: `${Math.min(
                            100,
                            (steadyCount / REQUIRED_STEADY_FRAMES) * 100
                          )}%`,
                        }}
                      />
                    </div>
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

      {/* OCR Verifying Indicator */}
      {verifyingOcr && (
        <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-800">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
          <span>
            Verifying document authenticity &amp;{" "}
            {mode === "id" && expectedIdType ? `${expectedIdType}` : "PSA"} text...
          </span>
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
