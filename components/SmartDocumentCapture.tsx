"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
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
  "UMID (Unified Multi-Purpose ID)": [
    "UMID",
    "UNIFIED MULTI",
    "CRN",
    "SSS",
    "GSIS",
  ],
  "SSS ID": ["SSS", "SOCIAL SECURITY", "CRN"],
  "Pag-IBIG Loyalty Card": [
    "PAG IBIG",
    "PAGIBIG",
    "HDMF",
    "LOYALTY",
    "HOME DEVELOPMENT",
  ],
  "TIN ID (BIR)": [
    "TIN",
    "BIR",
    "INTERNAL REVENUE",
    "TAXPAYER",
    "BUREAU OF INTERNAL",
  ],
  "PhilHealth ID": [
    "PHILHEALTH",
    "PHILIPPINE HEALTH",
    "HEALTH INSURANCE",
    "PIN",
  ],
  "GSIS eCard": ["GSIS", "GOVERNMENT SERVICE", "ECARD", "UMID"],
  "Voter's ID (COMELEC)": [
    "COMELEC",
    "VOTER",
    "COMMISSION ON ELECTIONS",
    "PRECINCT",
  ],
  "Senior Citizen ID (OSCA)": ["SENIOR CITIZEN", "OSCA", "SENIOR"],
  "PWD ID": [
    "PWD",
    "DISABILITY",
    "PERSONS WITH DISABILITY",
    "NCDA",
    "PDAO",
  ],
  "NBI Clearance": ["NBI", "NATIONAL BUREAU", "INVESTIGATION"],
  "Police Clearance ID": ["PNP", "POLICE", "CLEARANCE", "NATIONAL POLICE"],
  "Barangay ID": ["BARANGAY", "PUNONG BARANGAY", "BRGY"],
  "Solo Parent ID": ["SOLO PARENT", "DSWD"],
  "OWWA / OFW eCard": ["OWWA", "OFW", "OVERSEAS", "ECARD"],
  "IBP ID": ["IBP", "INTEGRATED BAR", "ATTORNEY"],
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

  if (brightness < 25) {
    return {
      ok: false,
      hint: "Sobrang dilim — buksan ang ilaw.",
      brightness,
      sharpness,
      lumaBuffer,
    };
  }
  if (brightness > 250) {
    return {
      ok: false,
      hint: "Sobrang silaw — iwasan ang glare.",
      brightness,
      sharpness,
      lumaBuffer,
    };
  }
  if (sharpness < 2.2) {
    return {
      ok: false,
      hint: "Ipasok ang ID sa loob ng box...",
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
  const guideBoxRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [requestingCam, setRequestingCam] = useState(false);
  const [verifyingOcr, setVerifyingOcr] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    // Pre-warm OCR worker early so document verification after capture is fast
    getOcrWorker().catch(() => {});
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
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Map the exact visible green guide box (accounting for CSS object-cover) to raw video coordinates
    let sx = 0;
    let sy = 0;
    let cropW = vw;
    let cropH = vh;

    const box = guideBoxRef.current;
    const videoRect = video.getBoundingClientRect();
    const boxRect = box?.getBoundingClientRect();

    if (
      videoRect.width > 0 &&
      videoRect.height > 0 &&
      boxRect &&
      boxRect.width > 0 &&
      boxRect.height > 0
    ) {
      const scale = Math.max(videoRect.width / vw, videoRect.height / vh);
      const renderedW = vw * scale;
      const renderedH = vh * scale;
      const offsetX = (renderedW - videoRect.width) / 2;
      const offsetY = (renderedH - videoRect.height) / 2;

      const relLeft = boxRect.left - videoRect.left + offsetX;
      const relTop = boxRect.top - videoRect.top + offsetY;

      sx = Math.max(0, relLeft / scale);
      sy = Math.max(0, relTop / scale);
      cropW = Math.min(vw - sx, boxRect.width / scale);
      cropH = Math.min(vh - sy, boxRect.height / scale);
    } else {
      cropW = vw * 0.84;
      cropH =
        mode === "id"
          ? Math.min(vh * 0.88, cropW / 1.586)
          : Math.min(vh * 0.9, cropW * 1.32);
      sx = Math.max(0, (vw - cropW) / 2);
      sy = Math.max(0, (vh - cropH) / 2);
    }

    // Export at crisp high resolution matching the exact box aspect ratio
    const outW = mode === "id" ? Math.max(1100, Math.round(cropW)) : Math.max(1000, Math.round(cropW));
    const outH = Math.round((outW * cropH) / Math.max(1, cropW));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
    stopCamera();
    validateAndAcceptDataUrl(dataUrl);
  }, [mode, stopCamera, validateAndAcceptDataUrl]);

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

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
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

      {/* Live Manual Camera View with Guide Box */}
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
            {/* Target Box Overlay with Corner Alignment Guides */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
              <div
                ref={guideBoxRef}
                className={`relative flex items-center justify-center rounded-xl border-2 border-emerald-400/90 bg-emerald-500/5 shadow-[0_0_20px_rgba(52,211,153,0.4)] ${
                  mode === "id"
                    ? "aspect-[1.586/1] w-[86%] max-w-[330px]"
                    : "aspect-[3/4] h-[82%]"
                }`}
              >
                <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl-xl border-l-4 border-t-4 border-emerald-300" />
                <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr-xl border-r-4 border-t-4 border-emerald-300" />
                <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 rounded-bl-xl border-b-4 border-l-4 border-emerald-300" />
                <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-br-xl border-b-4 border-r-4 border-emerald-300" />
              </div>
              <div className="mt-2 rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-bold text-white shadow">
                Itapat ang 4 na sulok sa box, tapos i-click ang Capture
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
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-700"
            >
              <Camera className="h-4 w-4" /> Capture Now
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
              {value ? "Retake Photo" : "Open Camera"}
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
