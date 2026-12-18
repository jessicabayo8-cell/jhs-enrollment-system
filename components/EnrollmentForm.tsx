"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  FileWarning,
  Loader2,
  Lock,
  Mail,
  MapPin,
  QrCode,
  School,
  Send,
  User,
  Users,
} from "lucide-react";
import IdPhotoCapture from "./IdPhotoCapture";
import PromisedDatePicker from "./PromisedDatePicker";
import { useFeedback } from "./FeedbackProvider";
import { clearFormDraft, loadFormDraft, saveFormDraft } from "@/lib/formDraft";
import type {
  EnrollmentFormPayload,
  EnrollmentRecord,
  GradeLevel,
  OriginSchoolType,
  PwdSnedType,
  SexOption,
  StudentType,
} from "@/lib/types";

interface EnrollmentFormProps {
  onSubmitted: (
    record: EnrollmentRecord,
    emailInfo?: { sent: boolean; statusLabel: string; detail: string }
  ) => void;
}

const INITIAL_FORM: EnrollmentFormPayload = {
  last_name: "",
  first_name: "",
  middle_name: "",
  extension: "",
  sex: "Male",
  lrn: "",
  birthdate: "",
  house_number: "",
  street: "",
  barangay: "",
  city_address: "",
  guardian_name: "",
  guardian_contact: "",
  guardian_email: "",
  grade_level: "Grade 7",
  student_type: "Incoming Grade 7",
  origin_school_type: "",
  origin_school_name: "",
  pwd_sned: "None",
  general_average: "",
  missing_psa: false,
  missing_sf9: false,
  missing_good_moral: false,
  promised_submission_date: "",
  id_photo: "",
};

const DRAFT_KEY = "jhs_enrollment_draft_v1";

export default function EnrollmentForm({ onSubmitted }: EnrollmentFormProps) {
  const { toast } = useFeedback();
  const [form, setForm] = useState<EnrollmentFormPayload>(INITIAL_FORM);
  const draftReadyRef = useRef(false);
  const [qrPrefilled, setQrPrefilled] = useState(false);
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<string | null>(null);
  const [qrBlockedMessage, setQrBlockedMessage] = useState<string | null>(null);
  const [verifyingQr, setVerifyingQr] = useState(false);
  const [specialProgramsUnlocked, setSpecialProgramsUnlocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!draftReadyRef.current) return;
    saveFormDraft(DRAFT_KEY, form);
  }, [form]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    fetch("/api/settings/special-programs")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.unlocked === "boolean") {
          setSpecialProgramsUnlocked(d.unlocked);
          if (!d.unlocked) {
            setForm((prev) =>
              prev.student_type === "Balik-Aral" ||
              prev.student_type === "Open High School Program (OHSP)"
                ? {
                    ...prev,
                    student_type:
                      prev.grade_level === "Grade 7"
                        ? "Incoming Grade 7"
                        : "Continuing / Regular (eCD)",
                  }
                : prev
            );
          }
        }
      })
      .catch(() => {});

    const saved = loadFormDraft<EnrollmentFormPayload>(DRAFT_KEY);
    if (saved) {
      setForm((prev) => ({ ...prev, ...saved }));
    }
    draftReadyRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const token = params.get("qr_token");

    if (token) {
      setVerifyingQr(true);
      setQrToken(token);
      fetch(`/api/qr/verify?token=${encodeURIComponent(token)}`)
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok || !data.valid) {
            const msg =
              data.message ||
              "This QR / Barcode link has expired or is invalid.";
            setQrBlockedMessage(msg);
            toast({
              type: "error",
              title: "QR / Barcode Expired",
              message: msg,
            });
            return;
          }
          const d = data.data || {};
          const updates: Partial<EnrollmentFormPayload> = {};
          if (d.lrn) updates.lrn = String(d.lrn).replace(/\D/g, "");
          if (d.last_name) updates.last_name = String(d.last_name).toUpperCase();
          if (d.first_name) {
            updates.first_name = String(d.first_name).toUpperCase();
          }
          if (
            d.grade_level &&
            ["Grade 7", "Grade 8", "Grade 9", "Grade 10"].includes(d.grade_level)
          ) {
            updates.grade_level = d.grade_level as GradeLevel;
          }
          if (
            d.student_type &&
            [
              "Incoming Grade 7",
              "Continuing / Regular (eCD)",
              "Transferee",
              "Balik-Aral",
              "Open High School Program (OHSP)",
            ].includes(d.student_type)
          ) {
            updates.student_type = d.student_type as StudentType;
          }
          if (
            d.origin_school_type &&
            ["Public School", "Private School"].includes(d.origin_school_type)
          ) {
            updates.origin_school_type = d.origin_school_type as OriginSchoolType;
          }
          setForm((prev) => ({ ...prev, ...updates }));
          setQrPrefilled(true);
          setQrExpiresAt(data.expiresAt ?? null);
          toast({
            type: "info",
            title: "QR / Barcode Verified",
            message: "Pre-filled details loaded. Please complete the form.",
          });
        })
        .catch(() => {
          setQrBlockedMessage("Could not verify QR / Barcode link.");
        })
        .finally(() => setVerifyingQr(false));
      return;
    }

    if (params.get("qr") !== "1") return;

    const updates: Partial<EnrollmentFormPayload> = {};
    const lrn = params.get("lrn")?.replace(/\D/g, "");
    if (lrn) updates.lrn = lrn;
    const last = params.get("last_name");
    if (last) updates.last_name = last;
    const first = params.get("first_name");
    if (first) updates.first_name = first;
    const grade = params.get("grade_level") as GradeLevel | null;
    if (
      grade &&
      ["Grade 7", "Grade 8", "Grade 9", "Grade 10"].includes(grade)
    ) {
      updates.grade_level = grade;
    }
    const type = params.get("student_type") as StudentType | null;
    if (
      type &&
      [
        "Incoming Grade 7",
        "Continuing / Regular (eCD)",
        "Transferee",
        "Balik-Aral",
        "Open High School Program (OHSP)",
      ].includes(type)
    ) {
      updates.student_type = type;
    }
    const origin = params.get("origin_school_type") as OriginSchoolType | null;
    if (origin && ["Public School", "Private School"].includes(origin)) {
      updates.origin_school_type = origin;
    }

    if (Object.keys(updates).length > 0) {
      setForm((prev) => ({ ...prev, ...updates }));
      setQrPrefilled(true);
      toast({
        type: "info",
        title: "QR Details Loaded",
        message:
          "Please complete the remaining fields and attach your ID photo.",
      });
    }
  }, [toast]);

  const UPPERCASE_FIELDS = new Set<keyof EnrollmentFormPayload>([
    "last_name",
    "first_name",
    "middle_name",
    "extension",
    "guardian_name",
    "origin_school_name",
  ]);

  const updateField = <K extends keyof EnrollmentFormPayload>(
    key: K,
    value: EnrollmentFormPayload[K]
  ) => {
    const nextVal =
      UPPERCASE_FIELDS.has(key) && typeof value === "string"
        ? (value.toUpperCase() as EnrollmentFormPayload[K])
        : value;
    setForm((prev) => ({ ...prev, [key]: nextVal }));
  };

  const handleStudentTypeChange = (type: StudentType) => {
    setForm((prev) => ({
      ...prev,
      student_type: type,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanLrn = form.lrn.replace(/\D/g, "");
    if (cleanLrn.length !== 12) {
      const msg = "LRN must be exactly 12 digits.";
      setError(msg);
      toast({ type: "warning", title: "Check LRN", message: msg });
      return;
    }

    if (form.student_type === "Transferee" && !form.origin_school_type) {
      const msg =
        "Please select Public School or Private School of origin for transferees.";
      setError(msg);
      toast({ type: "warning", title: "Origin School Required", message: msg });
      return;
    }

    if (
      (form.missing_psa || form.missing_sf9 || form.missing_good_moral) &&
      !form.promised_submission_date
    ) {
      const msg =
        "Please select a Promised Submission Date for the missing document(s).";
      setError(msg);
      toast({
        type: "warning",
        title: "Promised Date Required",
        message: msg,
      });
      return;
    }

    setSubmitting(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch("/api/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          lrn: cleanLrn,
          qr_token: qrToken ?? undefined,
        }),
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to submit enrollment.";
        setError(msg);
        toast({ type: "error", title: "Submission Failed", message: msg });
        return;
      }

      setForm(INITIAL_FORM);
      clearFormDraft(DRAFT_KEY);
      const hasMissing = Boolean(
        data.enrollment?.missing_psa ||
          data.enrollment?.missing_sf9 ||
          data.enrollment?.missing_good_moral
      );
      toast({
        type: "success",
        title: "Saved Successfully!",
        message: hasMissing
          ? `Ticket ${data.enrollment.ticket_code} created with Kasunduan (.docx) ready.`
          : `Enrollment Ticket ${data.enrollment.ticket_code} created.`,
      });
      onSubmitted(data.enrollment, data.emailResult);
    } catch {
      const msg =
        "Network error while submitting enrollment. Please try again.";
      setError(msg);
      toast({ type: "error", title: "Network Error", message: msg });
    } finally {
      clearTimeout(timeoutId);
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 lg:py-3 text-sm lg:text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";
  const labelClass =
    "mb-1.5 block text-xs lg:text-sm font-bold uppercase tracking-wide text-slate-700";

  if (verifyingQr) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white/95 p-8 text-center shadow-lg">
        <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-blue-600" />
        <p className="text-base font-bold text-slate-900">
          Verifying Enrollment QR / Barcode...
        </p>
      </div>
    );
  }

  if (qrBlockedMessage) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white/95 p-8 text-center shadow-xl">
        <AlertCircle className="mx-auto mb-3 h-12 w-12 text-rose-600" />
        <h2 className="text-xl font-extrabold text-slate-900">
          QR / Barcode Link Expired
        </h2>
        <p className="mt-2 text-sm lg:text-base text-slate-600">
          {qrBlockedMessage}
        </p>
        <p className="mt-4 text-xs text-slate-500">
          Please ask the School Registrar or Enrollment Officer to generate a
          new time-limited QR / Barcode link.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {qrPrefilled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/95 p-4 text-sm lg:text-base text-blue-900 shadow-xs">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 shrink-0 text-blue-700" />
            <span>
              <strong>Enrollment QR Scanned:</strong> Pre-filled details have
              been loaded. Please complete the remaining fields and capture your
              School ID photo.
            </span>
          </div>
          {qrExpiresAt && (
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-800">
              Expires at {new Date(qrExpiresAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Form Columns (Left 8 cols on desktop) */}
        <div className="space-y-6 lg:col-span-8">
          {/* Section 1: Learner Information */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <User className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Learner Personal Information
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass} htmlFor="last_name">
                  LAST NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  id="last_name"
                  type="text"
                  required
                  value={form.last_name}
                  onChange={(e) => updateField("last_name", e.target.value)}
                  placeholder="DELA CRUZ"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="first_name">
                  FIRST NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  id="first_name"
                  type="text"
                  required
                  value={form.first_name}
                  onChange={(e) => updateField("first_name", e.target.value)}
                  placeholder="JUAN"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="middle_name">
                  MIDDLE NAME
                </label>
                <input
                  id="middle_name"
                  type="text"
                  value={form.middle_name}
                  onChange={(e) => updateField("middle_name", e.target.value)}
                  placeholder="SANTOS"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="extension">
                  EXTENSION
                </label>
                <input
                  id="extension"
                  type="text"
                  value={form.extension}
                  onChange={(e) => updateField("extension", e.target.value)}
                  placeholder="Jr., III (optional)"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass}>
                  SEX <span className="text-rose-600">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["Male", "Female"] as SexOption[]).map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        form.sex === option
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="sex"
                        value={option}
                        checked={form.sex === option}
                        onChange={() => updateField("sex", option)}
                        className="sr-only"
                      />
                      {option}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="lrn">
                  LRN (12-Digit) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="lrn"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    required
                    value={form.lrn}
                    onChange={(e) =>
                      updateField("lrn", e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="100000000000"
                    className={`${inputClass} pr-14 font-mono`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    {form.lrn.length}/12
                  </span>
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="birthdate">
                  BIRTHDATE <span className="text-rose-600">*</span>
                </label>
                <input
                  id="birthdate"
                  type="date"
                  required
                  value={form.birthdate}
                  onChange={(e) => updateField("birthdate", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* Section 2: Address */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <MapPin className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Residential Address
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass} htmlFor="house_number">
                  HOUSE NUMBER
                </label>
                <input
                  id="house_number"
                  type="text"
                  value={form.house_number}
                  onChange={(e) => updateField("house_number", e.target.value)}
                  placeholder="Blk 4 Lot 12"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="street">
                  STREET
                </label>
                <input
                  id="street"
                  type="text"
                  value={form.street}
                  onChange={(e) => updateField("street", e.target.value)}
                  placeholder="Rizal Street"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="barangay">
                  BARANGAY <span className="text-rose-600">*</span>
                </label>
                <input
                  id="barangay"
                  type="text"
                  required
                  value={form.barangay}
                  onChange={(e) => updateField("barangay", e.target.value)}
                  placeholder="Brgy. San Jose"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="city_address">
                  CITY ADDRESS <span className="text-rose-600">*</span>
                </label>
                <input
                  id="city_address"
                  type="text"
                  required
                  value={form.city_address}
                  onChange={(e) => updateField("city_address", e.target.value)}
                  placeholder="Quezon City"
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* Section 3: Guardian Information */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Users className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Parent / Guardian Contact &amp; Ticket Delivery
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="guardian_name">
                  GUARDIAN&apos;S NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  id="guardian_name"
                  type="text"
                  required
                  value={form.guardian_name}
                  onChange={(e) => updateField("guardian_name", e.target.value)}
                  placeholder="Maria Santos Dela Cruz"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="guardian_contact">
                  GUARDIAN&apos;S CONTACT #{" "}
                  <span className="text-rose-600">*</span>
                </label>
                <input
                  id="guardian_contact"
                  type="tel"
                  required
                  value={form.guardian_contact}
                  onChange={(e) =>
                    updateField("guardian_contact", e.target.value)
                  }
                  placeholder="0917 123 4567"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="guardian_email">
                  GUARDIAN&apos;S EMAIL <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="guardian_email"
                    type="email"
                    required
                    value={form.guardian_email}
                    onChange={(e) =>
                      updateField("guardian_email", e.target.value)
                    }
                    placeholder="guardian@email.com"
                    className={`${inputClass} pl-9`}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Enrollment ticket will be sent to this email.
                </p>
              </div>
            </div>
          </section>

          {/* Section 4: Grade Level, Student Type, Origin School & Missing Docs */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <School className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Enrollment Classification &amp; Requirements
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="grade_level">
                  GRADE LEVEL <span className="text-rose-600">*</span>
                </label>
                <select
                  id="grade_level"
                  value={form.grade_level}
                  onChange={(e) => {
                    const nextGrade = e.target.value as GradeLevel;
                    setForm((prev) => ({
                      ...prev,
                      grade_level: nextGrade,
                      student_type:
                        prev.student_type === "Transferee" ||
                        prev.student_type === "Balik-Aral" ||
                        prev.student_type ===
                          "Open High School Program (OHSP)"
                          ? prev.student_type
                          : nextGrade === "Grade 7"
                          ? "Incoming Grade 7"
                          : "Continuing / Regular (eCD)",
                    }));
                  }}
                  className={inputClass}
                >
                  <option value="Grade 7">Grade 7</option>
                  <option value="Grade 8">Grade 8</option>
                  <option value="Grade 9">Grade 9</option>
                  <option value="Grade 10">Grade 10</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>
                  STUDENT TYPE <span className="text-rose-600">*</span>
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      "Incoming Grade 7",
                      "Continuing / Regular (eCD)",
                      "Transferee",
                      "Balik-Aral",
                      "Open High School Program (OHSP)",
                    ] as StudentType[]
                  ).map((type) => {
                    const isSpecial =
                      type === "Balik-Aral" ||
                      type === "Open High School Program (OHSP)";
                    const isLocked = isSpecial && !specialProgramsUnlocked;
                    return (
                      <label
                        key={type}
                        onClick={(e) => {
                          if (isLocked) {
                            e.preventDefault();
                            toast({
                              type: "warning",
                              title: "Locked by Administrator",
                              message:
                                "Balik-Aral and Open High School (OHSP) are locked until unlocked by an Admin.",
                            });
                          }
                        }}
                        className={`flex items-center justify-center gap-1 rounded-lg border px-2.5 py-2.5 text-center text-xs font-semibold transition ${
                          isLocked
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-75"
                            : form.student_type === type
                            ? "cursor-pointer border-blue-600 bg-blue-50 text-blue-700"
                            : "cursor-pointer border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="student_type"
                          value={type}
                          disabled={isLocked}
                          checked={form.student_type === type}
                          onChange={() => {
                            if (!isLocked) handleStudentTypeChange(type);
                          }}
                          className="sr-only"
                        />
                        {isLocked && <Lock className="h-3 w-3 shrink-0" />}
                        <span>
                          {type === "Continuing / Regular (eCD)"
                            ? "Regular / Existing (eCD)"
                            : type === "Open High School Program (OHSP)"
                            ? "Open High School (OHSP)"
                            : type}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {form.student_type === "Continuing / Regular (eCD)" && (
                  <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    <strong>Existing School eCD Learner:</strong> Your name is
                    already in the school&apos;s eCD masterlist (Grades 8–10
                    Regular). Submitting this form confirms &amp; updates your
                    enrollment for SY 2027–2028.
                  </p>
                )}
                {form.student_type === "Balik-Aral" && (
                  <p className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900">
                    <strong>Balik-Aral Learner:</strong> Balik-Aral applicants
                    must enroll at school using this form and present available
                    credentials to the Enrollment Officer / Registrar.
                  </p>
                )}
                {form.student_type === "Open High School Program (OHSP)" && (
                  <p className="mt-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-medium text-purple-900">
                    <strong>Open High School Program (OHSP) — For Interview:</strong>{" "}
                    Applicants under OHSP will be marked as{" "}
                    <strong>Pending</strong> until the Guidance Office / OHSP
                    Coordinator completes your interview and confirms
                    eligibility.
                  </p>
                )}
              </div>
            </div>

            {/* School of Origin & Previous School Name */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-4">
              <div>
                <label className={labelClass}>
                  SCHOOL OF ORIGIN{" "}
                  {form.student_type === "Transferee" ? (
                    <span className="text-rose-600">*</span>
                  ) : (
                    <span className="font-normal text-slate-500">
                      (Public / Private)
                    </span>
                  )}
                </label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    ["Public School", "Private School"] as OriginSchoolType[]
                  ).map((origin) => {
                    const checked = form.origin_school_type === origin;
                    return (
                      <label
                        key={origin}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition ${
                          checked
                            ? "border-blue-600 bg-blue-50 text-blue-800"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            updateField(
                              "origin_school_type",
                              checked ? "" : origin
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <span>{origin}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="origin_school_name">
                    PREVIOUS / ORIGIN SCHOOL NAME
                  </label>
                  <input
                    id="origin_school_name"
                    type="text"
                    value={form.origin_school_name}
                    onChange={(e) =>
                      updateField("origin_school_name", e.target.value)
                    }
                    placeholder="e.g., CAA ELEMENTARY SCHOOL"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass} htmlFor="general_average">
                    GENERAL AVERAGE (SF9)
                  </label>
                  <input
                    id="general_average"
                    type="number"
                    step="0.01"
                    min="60"
                    max="100"
                    value={form.general_average}
                    onChange={(e) =>
                      updateField("general_average", e.target.value)
                    }
                    placeholder="e.g., 89.5"
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Used to scatter 88+ learners evenly across sections.
                  </p>
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  IS THE STUDENT PART OF PWD OR SNED?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: "None", label: "No (Regular)" },
                      { value: "PWD", label: "Yes — PWD" },
                      { value: "SNED", label: "Yes — SNED" },
                    ] as Array<{ value: PwdSnedType; label: string }>
                  ).map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2.5 text-center text-xs font-semibold transition sm:text-sm ${
                        form.pwd_sned === opt.value
                          ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="pwd_sned"
                        value={opt.value}
                        checked={form.pwd_sned === opt.value}
                        onChange={() => updateField("pwd_sned", opt.value)}
                        className="sr-only"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Missing Documents Section (Parent-Submitted Requirements) */}
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 p-4">
              <div className="mb-2 flex items-center gap-2">
                <FileWarning className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-bold text-amber-900">
                  Missing Parent-Submitted Requirements (Grade 7 &amp;
                  Transferees)
                </h3>
              </div>
              <p className="mb-3 text-xs text-amber-800">
                Check any requirement not yet available today and select your
                promised submission date. A Kasunduan (.docx) will be generated
                automatically. <em>(Note: SF10 is requested directly school-to-school.)</em>
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.missing_psa}
                    onChange={(e) =>
                      updateField("missing_psa", e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Missing PSA Birth Certificate</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.missing_sf9}
                    onChange={(e) =>
                      updateField("missing_sf9", e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Missing SF9 (Report Card)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.missing_good_moral}
                    onChange={(e) =>
                      updateField("missing_good_moral", e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Missing Good Moral Cert.</span>
                </label>
              </div>

              {(form.missing_psa ||
                form.missing_sf9 ||
                form.missing_good_moral) && (
                <div className="mt-3">
                  <label
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900"
                    htmlFor="promised_submission_date"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Promised Submission Date{" "}
                    <span className="text-rose-600">*</span>
                  </label>
                  <PromisedDatePicker
                    id="promised_submission_date"
                    required
                    value={form.promised_submission_date}
                    onChange={(next) =>
                      updateField("promised_submission_date", next)
                    }
                    className="sm:max-w-xs"
                  />
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Sidebar (4 cols on desktop): ID Photo Capture + Submit */}
        <div className="space-y-6 lg:col-span-4">
          <div className="sticky top-6 space-y-5 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <IdPhotoCapture
              value={form.id_photo}
              onChange={(photo) => updateField("id_photo", photo)}
              studentInfo={{
                studentName: [
                  form.last_name ? `${form.last_name},` : "",
                  form.first_name,
                  form.middle_name,
                  form.extension,
                ]
                  .filter(Boolean)
                  .join(" "),
                lrn: form.lrn,
                gradeLevel: form.grade_level,
                sex: form.sex,
              }}
            />

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-900">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
                Ready to Enroll?
              </div>
              <p className="leading-relaxed text-blue-800">
                Upon submission, a unique Enrollment Ticket will be generated
                for verification and sent to the guardian&apos;s email.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting Enrollment...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit Enrollment
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
