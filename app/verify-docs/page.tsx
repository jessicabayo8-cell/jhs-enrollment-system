"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  ShieldCheck,
} from "lucide-react";

interface VerifyRecord {
  id: number;
  ticket_code: string;
  last_name: string;
  first_name: string;
  middle_name: string;
  extension: string;
  lrn: string;
  grade_level: string;
  student_type: string;
  guardian_name: string;
  missing_psa: boolean;
  missing_sf9: boolean;
  missing_good_moral: boolean;
  promised_submission_date: string;
  status: string;
}

function VerifyDocsInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const urlPin = searchParams.get("pin") ?? "";

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<"parent" | "registrar">("parent");
  const [record, setRecord] = useState<VerifyRecord | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const [submittedPsa, setSubmittedPsa] = useState(false);
  const [submittedSf9, setSubmittedSf9] = useState(false);
  const [submittedGoodMoral, setSubmittedGoodMoral] = useState(false);
  const [deskPin, setDeskPin] = useState(() => urlPin.replace(/\D/g, "").slice(0, 6));

  useEffect(() => {
    if (urlPin) {
      setDeskPin(urlPin.replace(/\D/g, "").slice(0, 6));
    }
  }, [urlPin]);

  useEffect(() => {
    if (!token) {
      setError("Missing verification token.");
      setLoading(false);
      return;
    }

    fetch(`/api/verify-docs?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Invalid or expired verification link.");
          return;
        }
        setRole(data.role);
        setRecord(data.enrollment);
      })
      .catch(() => setError("Network error while loading verification details."))
      .finally(() => setLoading(false));
  }, [token]);

  const handleConfirm = async (verifyAll: boolean) => {
    if (!record) return;
    setSubmitting(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/verify-docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          pin: deskPin.trim(),
          verify_all: verifyAll,
          submitted_psa: submittedPsa,
          submitted_sf9: submittedSf9,
          submitted_good_moral: submittedGoodMoral,
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed.");
        return;
      }
      setRecord(data.enrollment);
      setDoneMessage(
        data.promotedToEnrolled
          ? `All requirements confirmed! ${record.last_name}, ${record.first_name} is now officially ENROLLED.`
          : "Submitted requirement(s) recorded and synced."
      );
    } catch {
      setError("Network error while submitting verification.");
    } finally {
      clearTimeout(timeoutId);
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-65"
        style={{ backgroundImage: "url('/assets/school-bg.jpg')" }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 -z-10 bg-slate-50/55 backdrop-blur-[1.5px]"
        aria-hidden="true"
      />

      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-xl sm:p-8">
        <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/school-logo.png"
            alt="School Logo"
            className="h-12 w-12 rounded-full border border-slate-200 object-contain p-0.5"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Las Piñas CAA National High School
            </p>
            <h1 className="text-lg font-extrabold text-slate-900">
              {role === "registrar"
                ? "Registrar Requirement Verification"
                : "Parent Requirement Submission Confirmation"}
            </h1>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            Loading learner record...
          </div>
        ) : error ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        ) : record ? (
          <div className="space-y-5">
            {doneMessage && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <span>{doneMessage}</span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Learner
                  </p>
                  <p className="text-base font-extrabold text-slate-900">
                    {record.last_name}, {record.first_name} {record.middle_name}{" "}
                    {record.extension}
                  </p>
                  <p className="font-mono text-xs text-slate-600">
                    LRN: {record.lrn} • Ticket: {record.ticket_code}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    record.status === "Enrolled"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {record.status}
                </span>
              </div>
            </div>

            {record.status === "Enrolled" &&
            !record.missing_psa &&
            !record.missing_sf9 &&
            !record.missing_good_moral ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center text-sm text-emerald-900">
                <ShieldCheck className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
                <p className="font-bold">All Requirements Verified &amp; Enrolled</p>
                <p className="mt-1 text-xs text-emerald-800">
                  No pending documents remain for this learner.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-slate-700">
                  {role === "registrar"
                    ? "Confirm below once the learner's requirements (including school-to-school SF10 or parent documents) have been received and verified at the Registrar's Office:"
                    : "Check the requirement(s) you have already submitted to the Class Adviser or School Registrar, then click Confirm to update your status:"}
                </p>

                {role === "parent" && (
                  <div className="space-y-2.5">
                    {record.missing_psa && (
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={submittedPsa}
                          onChange={(e) => setSubmittedPsa(e.target.checked)}
                          className="h-4 w-4 rounded text-emerald-600"
                        />
                        <span>PSA Birth Certificate (Submitted)</span>
                      </label>
                    )}
                    {record.missing_sf9 && (
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={submittedSf9}
                          onChange={(e) => setSubmittedSf9(e.target.checked)}
                          className="h-4 w-4 rounded text-emerald-600"
                        />
                        <span>SF9 / Report Card (Submitted)</span>
                      </label>
                    )}
                    {record.missing_good_moral && (
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={submittedGoodMoral}
                          onChange={(e) =>
                            setSubmittedGoodMoral(e.target.checked)
                          }
                          className="h-4 w-4 rounded text-emerald-600"
                        />
                        <span>Certificate of Good Moral (Submitted)</span>
                      </label>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                  <label
                    htmlFor="desk_pin"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-blue-900"
                  >
                    6-Digit School Desk Verification PIN{" "}
                    <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="desk_pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={deskPin}
                    onChange={(e) =>
                      setDeskPin(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Enter 6-digit PIN from Adviser / Registrar"
                    className="w-full rounded-lg border border-blue-300 bg-white px-3.5 py-2.5 font-mono text-base font-bold tracking-widest text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-blue-800">
                    For security, only School Personnel at the Registrar/Adviser
                    desk can provide this 15-minute PIN after physical
                    submission.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={
                    submitting ||
                    deskPin.trim().length !== 6 ||
                    (role === "parent" &&
                      !submittedPsa &&
                      !submittedSf9 &&
                      !submittedGoodMoral)
                  }
                  onClick={() => handleConfirm(role === "registrar")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {role === "registrar"
                    ? "Verify All Documents & Mark ENROLLED"
                    : "Confirm Submission & Update Status"}
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function VerifyDocsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center text-sm text-slate-500">
          Loading verification portal...
        </div>
      }
    >
      <VerifyDocsInner />
    </Suspense>
  );
}
