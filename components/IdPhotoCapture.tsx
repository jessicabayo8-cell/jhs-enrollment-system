"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  RefreshCw,
  SwitchCamera,
  Trash2,
  Upload,
  ZoomIn,
  X,
} from "lucide-react";

interface IdPhotoCaptureProps {
  value: string;
  onChange: (dataUrl: string) => void;
}

export default function IdPhotoCapture({
  value,
  onChange,
}: IdPhotoCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Cropping state
  const [rawImage, setRawImage] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, startOffsetX: 0, startOffsetY: 0 });
  const imgDimsRef = useRef({ width: 0, height: 0 });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    setCameraError(null);
    stopCamera();

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Live camera is not supported in this browser or context. Please use the Upload / Device Camera button below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);

      // Attach stream after state renders video element
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Camera permission denied.";
      setCameraError(
        `Unable to access live camera (${msg}). Use the Upload / Device Camera button below as a reliable fallback.`
      );
      setCameraActive(false);
    }
  };

  const handleToggleCamera = () => {
    const next = facingMode === "user" ? "environment" : "user";
    setFacingMode(next);
    if (cameraActive) {
      startCamera(next);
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

    // Mirror horizontally if front-facing camera
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopCamera();
    openCropper(dataUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    stopCamera();

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        openCropper(reader.result);
      }
    };
    reader.readAsDataURL(file);
    // Reset input so same file can be re-selected
    e.target.value = "";
  };

  const openCropper = (dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      imgDimsRef.current = { width: img.width, height: img.height };
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setRawImage(dataUrl);
    };
    img.src = dataUrl;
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
      x: Math.max(-120, Math.min(120, dragStartRef.current.startOffsetX + dx)),
      y: Math.max(-120, Math.min(120, dragStartRef.current.startOffsetY + dy)),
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
      const outputSize = 400;
      const previewSize = 224; // matches w-56 h-56
      const canvas = document.createElement("canvas");
      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outputSize, outputSize);

      // Cover-fit calculation
      const baseScale = Math.max(
        previewSize / img.width,
        previewSize / img.height
      );
      const effectiveScale = baseScale * zoom * (outputSize / previewSize);
      const drawW = img.width * effectiveScale;
      const drawH = img.height * effectiveScale;

      const ratio = outputSize / previewSize;
      const drawX = (outputSize - drawW) / 2 + offset.x * ratio;
      const drawY = (outputSize - drawH) / 2 + offset.y * ratio;

      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      const croppedDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      onChange(croppedDataUrl);
      setRawImage(null);
    };
    img.src = rawImage;
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">
            Student ID Photo (1×1)
          </h3>
          <p className="text-xs text-slate-500">
            Use live camera or upload/take a photo from your device.
          </p>
        </div>
        {value && !rawImage && !cameraActive && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Saved
          </span>
        )}
      </div>

      {cameraError && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
          {cameraError}
        </div>
      )}

      {/* Mode 1: Cropping View */}
      {rawImage && (
        <div className="flex flex-col items-center gap-3">
          <p className="text-xs font-medium text-slate-600">
            Drag to position &amp; zoom to fit the ID frame
          </p>
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative h-56 w-56 cursor-grab touch-none overflow-hidden rounded-xl border-2 border-blue-600 bg-slate-900 shadow-inner active:cursor-grabbing"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={rawImage}
              alt="Crop preview"
              draggable={false}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                width:
                  imgDimsRef.current.width >= imgDimsRef.current.height
                    ? "auto"
                    : "100%",
                height:
                  imgDimsRef.current.width >= imgDimsRef.current.height
                    ? "100%"
                    : "auto",
                minWidth: "100%",
                minHeight: "100%",
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`,
                transformOrigin: "center center",
              }}
            />
            {/* Subtle ID guide overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-36 w-28 rounded-full border border-dashed border-white/60" />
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
            <span className="w-10 text-right text-xs text-slate-600">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={() => setRawImage(null)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCrop}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Check className="h-3.5 w-3.5" /> Save ID Photo
            </button>
          </div>
        </div>
      )}

      {/* Mode 2: Live Camera Preview */}
      {!rawImage && cameraActive && (
        <div className="flex flex-col items-center gap-3">
          <div className="relative h-56 w-56 overflow-hidden rounded-xl border-2 border-blue-500 bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${
                facingMode === "user" ? "-scale-x-100" : ""
              }`}
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-36 w-28 rounded-full border border-dashed border-white/60" />
            </div>
          </div>

          <div className="flex w-full flex-wrap gap-2">
            <button
              type="button"
              onClick={handleToggleCamera}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Switch Front / Rear Camera"
            >
              <SwitchCamera className="h-4 w-4" />
              {facingMode === "user" ? "Rear" : "Front"}
            </button>
            <button
              type="button"
              onClick={handleCaptureFromVideo}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Camera className="h-4 w-4" /> Capture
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

      {/* Mode 3: Saved Photo or Idle Placeholder */}
      {!rawImage && !cameraActive && (
        <div className="flex flex-col items-center gap-3">
          {value ? (
            <div className="relative h-44 w-44 overflow-hidden rounded-xl border-2 border-emerald-500 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={value}
                alt="Saved Student ID"
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex h-44 w-44 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center text-slate-400">
              <Camera className="mb-2 h-8 w-8 text-slate-300" />
              <span className="px-3 text-xs">No ID photo yet</span>
            </div>
          )}

          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              {value ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" /> Retake Camera
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" /> Open Camera
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-100"
            >
              <Upload className="h-3.5 w-3.5" /> Upload / Mobile Cam
            </button>
          </div>

          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove Photo
            </button>
          )}
        </div>
      )}

      {/* Reliable Fallback File Input (works on mobile & desktop even without getUserMedia) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
