"use client";

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Printer, QrCode, X } from "lucide-react";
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
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const scanUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams();
    params.set("qr", "1");
    if (lrn.trim()) params.set("lrn", lrn.replace(/\D/g, ""));
    if (lastName.trim()) params.set("last_name", lastName.trim().toUpperCase());
    if (firstName.trim()) {
      params.set("first_name", firstName.trim().toUpperCase());
    }
    if (gradeLevel) params.set("grade_level", gradeLevel);
    if (studentType) params.set("student_type", studentType);
    if (originSchool) params.set("origin_school_type", originSchool);
    return `${window.location.origin}/?${params.toString()}`;
  }, [lrn, lastName, firstName, gradeLevel, studentType, originSchool]);

  useEffect(() => {
    if (!open || !scanUrl) return;
    QRCode.toDataURL(scanUrl, {
      width: 420,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [open, scanUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(scanUrl);
    setCopied(true);
    toast({
      type: "success",
      title: "QR Link Copied",
      message: "Students can open or scan this link to pre-fill their form.",
    });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    const tag = lrn.trim() || lastName.trim() || "General";
    a.download = `Enrollment_QR_${tag}.png`;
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
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-blue-700" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Create Student Enrollment QR Code
              </h2>
              <p className="text-xs text-slate-500">
                Student scans this QR on their phone, completes their details
                &amp; ID photo, and submits straight into the system.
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
          {/* Left: Student Pre-fill Options */}
          <div className="space-y-3.5 print:hidden">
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
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="DELA CRUZ"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  FIRST NAME
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="JUAN"
                  className={inputClass}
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
                  <option value="Transferee">Transferee</option>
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
            <p className="mt-3 text-sm font-extrabold text-slate-900">
              {lastName || firstName
                ? `${lastName.toUpperCase()} ${firstName.toUpperCase()}`
                : "JHS Student Enrollment QR"}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {gradeLevel} • {studentType}
              {lrn ? ` • LRN: ${lrn}` : ""}
            </p>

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
