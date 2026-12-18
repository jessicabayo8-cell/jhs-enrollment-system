"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Clock,
  Copy,
  Download,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  X,
} from "lucide-react";
import { useFeedback } from "./FeedbackProvider";

interface StudentQrModalProps {
  open: boolean;
  onClose: () => void;
}

export default function StudentQrModal({ open, onClose }: StudentQrModalProps) {
  const { toast } = useFeedback();
  const [lrn, setLrn] = useState("");
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("Grade 7");
  const [studentType, setStudentType] = useState("Incoming Grade 7");
  const [originSchool, setOriginSchool] = useState("");
  const [expiresInMinutes, setExpiresInMinutes] = useState<number>(20);

  const [scanUrl, setScanUrl] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const generateExpiringQr = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/qr/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lrn,
          last_name: lastName,
          first_name: firstName,
          grade_level: gradeLevel,
          student_type: studentType,
          origin_school_type: originSchool,
          expiresInMinutes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "QR Generation Failed",
          message: data.error || "Could not create expiring QR link.",
        });
        return;
      }

      const url = `${window.location.origin}/?qr_token=${encodeURIComponent(
        data.token
      )}`;
      setScanUrl(url);
      setExpiresAt(data.expiresAt);

      const pngUrl = await QRCode.toDataURL(url, {
        width: 440,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      setQrDataUrl(pngUrl);

      toast({
        type: "success",
        title: "Expiring QR / Barcode Ready",
        message: `Valid for ${data.expiresInMinutes} minute(s) until ${new Date(
          data.expiresAt
        ).toLocaleTimeString()}.`,
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to generate expiring QR code.",
      });
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (open && !scanUrl) {
      generateExpiringQr();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!scanUrl) return;
    await navigator.clipboard.writeText(scanUrl);
    setCopied(true);
    toast({
      type: "success",
      title: "Expiring QR Link Copied",
      message: `Link expires at ${new Date(expiresAt).toLocaleTimeString()}.`,
    });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    const tag = lrn.trim() || lastName.trim() || "General";
    a.download = `Enrollment_QR_${tag}_${expiresInMinutes}min.png`;
    a.click();
    toast({
      type: "success",
      title: "QR Code Downloaded",
      message: "Saved PNG ready for printing or sharing.",
    });
  };

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-blue-700" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Create Time-Limited Student QR / Barcode
              </h2>
              <p className="text-xs text-slate-500">
                Set an expiration time (e.g., 20 minutes). Once expired, the
                scanned link will no longer work.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            aria-label="Close QR modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
          {/* Left: Student Pre-fill + Expiration Minutes */}
          <div className="space-y-3.5 print:hidden">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                QR / Barcode Expiration (Minutes)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={expiresInMinutes}
                  onChange={(e) =>
                    setExpiresInMinutes(
                      Math.max(1, Math.min(1440, Number(e.target.value) || 20))
                    )
                  }
                  className="w-24 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-amber-600 focus:outline-none"
                />
                {[10, 20, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setExpiresInMinutes(m)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      expiresInMinutes === m
                        ? "bg-amber-600 text-white"
                        : "bg-white text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
                    }`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Optional Student Pre-Fill
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                LRN (12-Digit)
              </label>
              <input
                type="text"
                maxLength={12}
                value={lrn}
                onChange={(e) => setLrn(e.target.value.replace(/\D/g, ""))}
                placeholder="Leave blank for general QR"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  LAST NAME
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value.toUpperCase())}
                  placeholder="DELA CRUZ"
                  className={`${inputClass} uppercase`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  FIRST NAME
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value.toUpperCase())}
                  placeholder="JUAN"
                  className={`${inputClass} uppercase`}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  GRADE LEVEL
                </label>
                <select
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  className={inputClass}
                >
                  <option value="Grade 7">Grade 7</option>
                  <option value="Grade 8">Grade 8</option>
                  <option value="Grade 9">Grade 9</option>
                  <option value="Grade 10">Grade 10</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  STUDENT TYPE
                </label>
                <select
                  value={studentType}
                  onChange={(e) => setStudentType(e.target.value)}
                  className={inputClass}
                >
                  <option value="Incoming Grade 7">Incoming Grade 7</option>
                  <option value="Continuing / Regular (eCD)">
                    Continuing / Regular (eCD)
                  </option>
                  <option value="Transferee">Transferee</option>
                  <option value="Balik-Aral">Balik-Aral</option>
                  <option value="Open High School Program (OHSP)">
                    Open High School Program (OHSP)
                  </option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                ORIGIN SCHOOL (Optional)
              </label>
              <select
                value={originSchool}
                onChange={(e) => setOriginSchool(e.target.value)}
                className={inputClass}
              >
                <option value="">Not specified</option>
                <option value="Public School">Public School</option>
                <option value="Private School">Private School</option>
              </select>
            </div>

            <button
              type="button"
              onClick={generateExpiringQr}
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Generate Expiring QR / Barcode
            </button>
          </div>

          {/* Right: Live Printable QR Card */}
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="Student Enrollment QR Code"
                className="h-56 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
              />
            )}
            <p className="mt-3 text-base font-extrabold text-slate-900">
              {lastName || firstName
                ? `${lastName.toUpperCase()} ${firstName.toUpperCase()}`
                : "JHS Student Enrollment QR"}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {gradeLevel} • {studentType}
              {lrn ? ` • LRN: ${lrn}` : ""}
            </p>
            {expiresAt && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                Expires at {new Date(expiresAt).toLocaleTimeString()} (
                {expiresInMinutes}m)
              </span>
            )}

            <div className="mt-4 flex w-full flex-wrap justify-center gap-2 print:hidden">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied" : "Copy Link"}
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
