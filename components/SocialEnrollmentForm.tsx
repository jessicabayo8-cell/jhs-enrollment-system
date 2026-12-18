"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Mail,
  MapPin,
  School,
  Send,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import SmartDocumentCapture from "./SmartDocumentCapture";
import PromisedDatePicker from "./PromisedDatePicker";
import { useFeedback } from "./FeedbackProvider";
import { clearFormDraft, loadFormDraft, saveFormDraft } from "@/lib/formDraft";
import type {
  EnrollmentFormPayload,
  EnrollmentRecord,
  GradeLevel,
  OriginSchoolType,
  ParentIdType,
  PwdSnedType,
  SexOption,
  StudentType,
} from "@/lib/types";

interface SocialEnrollmentFormProps {
  onSubmitted: (
    record: EnrollmentRecord,
    emailInfo?: { sent: boolean; statusLabel: string; detail: string }
  ) => void;
}

const INITIAL_SOCIAL_FORM: EnrollmentFormPayload = {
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
  missing_psa: true,
  missing_sf9: false,
  missing_good_moral: false,
  promised_submission_date: "",
  id_photo: "",
  registration_source: "Official FB Post Link",
  parent_id_type: "",
  parent_id_front: "",
  parent_id_back: "",
  psa_page1: "",
  psa_page2: "",
  privacy_accepted: false,
};

const SOCIAL_DRAFT_KEY = "jhs_social_enrollment_draft_v1";

export default function SocialEnrollmentForm({
  onSubmitted,
}: SocialEnrollmentFormProps) {
  const { toast } = useFeedback();
  const [form, setForm] = useState<EnrollmentFormPayload>(INITIAL_SOCIAL_FORM);
  const [hasPsaPage2, setHasPsaPage2] = useState(false);
  const draftReadyRef = useRef(false);
  const [specialProgramsUnlocked, setSpecialProgramsUnlocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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

    const saved = loadFormDraft<{
      form?: Partial<EnrollmentFormPayload>;
      hasPsaPage2?: boolean;
    }>(SOCIAL_DRAFT_KEY);
    if (saved?.form) {
      setForm((prev) => ({ ...prev, ...saved.form }));
    }
    if (typeof saved?.hasPsaPage2 === "boolean") {
      setHasPsaPage2(saved.hasPsaPage2);
    }
    draftReadyRef.current = true;
  }, []);

  useEffect(() => {
    if (!draftReadyRef.current) return;
    saveFormDraft(SOCIAL_DRAFT_KEY, { form, hasPsaPage2 });
  }, [form, hasPsaPage2]);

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

    if (!form.parent_id_type) {
      const msg =
        "Please select the Parent/Guardian's Valid Government ID Type first.";
      setError(msg);
      toast({ type: "warning", title: "Select ID Type", message: msg });
      return;
    }

    if (!form.parent_id_front) {
      const msg =
        "Please capture or upload the FRONT of the Parent/Guardian's Valid Government ID.";
      setError(msg);
      toast({ type: "warning", title: "Parent ID Front Required", message: msg });
      return;
    }

    if (!form.parent_id_back) {
      const msg =
        "Please capture or upload the BACK of the Parent/Guardian's Valid Government ID.";
      setError(msg);
      toast({ type: "warning", title: "Parent ID Back Required", message: msg });
      return;
    }

    if (form.missing_psa && !form.promised_submission_date) {
      const msg =
        "Please select the date when you can submit your child's PSA Birth Certificate.";
      setError(msg);
      toast({
        type: "warning",
        title: "PSA Submission Date Required",
        message: msg,
      });
      return;
    }

    if (!form.privacy_accepted) {
      const msg =
        "Please read and check the Data Privacy & Authenticity Disclaimer before submitting.";
      setError(msg);
      toast({ type: "warning", title: "Disclaimer Required", message: msg });
      return;
    }

    setSubmitting(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch("/api/social-enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, lrn: cleanLrn }),
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to submit registration.";
        setError(msg);
        toast({ type: "error", title: "Submission Failed", message: msg });
        return;
      }

      setForm(INITIAL_SOCIAL_FORM);
      setHasPsaPage2(false);
      clearFormDraft(SOCIAL_DRAFT_KEY);
      toast({
        type: "success",
        title: "Registered via Official FB Post Link!",
        message: `Ticket ${data.enrollment.ticket_code} sent to ${data.enrollment.guardian_email}.`,
      });
      onSubmitted(data.enrollment, data.emailResult);
    } catch {
      const msg = "Network error while submitting registration.";
      setError(msg);
      toast({ type: "error", title: "Network Error", message: msg });
    } finally {
      clearTimeout(timeoutId);
      setSubmitting(false);
    }
  };

  const inputClass =
    "min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 lg:py-3 text-sm lg:text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";
  const labelClass =
    "mb-1.5 block text-[11px] sm:text-xs lg:text-sm font-bold uppercase tracking-wide text-slate-700";

  return (
    <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 p-4 text-white shadow-lg sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs sm:h-11 sm:w-11">
            <ShieldCheck className="h-6 w-6 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
              Verified Mobile Pre-Registration
            </span>
            <h2 className="mt-1.5 text-base font-extrabold leading-snug text-white sm:text-lg">
              Official Social Media Online Pre-Registration (Grades 7–10)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-blue-100 sm:text-sm">
              To prevent fake registrations, please upload a{" "}
              <strong className="text-white">
                Parent/Guardian Valid Government ID (Front &amp; Back)
              </strong>
              . Your official Enrollment Ticket will be sent to your email for
              your scheduled verification at Las Piñas CAA National High School.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Learner Info */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <User className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Learner Personal Information
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass} htmlFor="s_last_name">
                  LAST NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  id="s_last_name"
                  type="text"
                  required
                  value={form.last_name}
                  onChange={(e) => updateField("last_name", e.target.value)}
                  placeholder="DELA CRUZ"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="s_first_name">
                  FIRST NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  id="s_first_name"
                  type="text"
                  required
                  value={form.first_name}
                  onChange={(e) => updateField("first_name", e.target.value)}
                  placeholder="JUAN"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="s_middle_name">
                  MIDDLE NAME
                </label>
                <input
                  id="s_middle_name"
                  type="text"
                  value={form.middle_name}
                  onChange={(e) => updateField("middle_name", e.target.value)}
                  placeholder="SANTOS"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="s_extension">
                  EXTENSION
                </label>
                <input
                  id="s_extension"
                  type="text"
                  value={form.extension}
                  onChange={(e) => updateField("extension", e.target.value)}
                  placeholder="JR., III"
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
                        name="s_sex"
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
                <label className={labelClass} htmlFor="s_lrn">
                  LRN (12-Digit) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="s_lrn"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  value={form.lrn}
                  onChange={(e) =>
                    updateField("lrn", e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="100000000000"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="s_birthdate">
                  BIRTHDATE <span className="text-rose-600">*</span>
                </label>
                <input
                  id="s_birthdate"
                  type="date"
                  required
                  value={form.birthdate}
                  onChange={(e) => updateField("birthdate", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </section>

          {/* Address & Guardian */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <MapPin className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Residential Address &amp; Guardian Contact
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass}>HOUSE NUMBER</label>
                <input
                  type="text"
                  value={form.house_number}
                  onChange={(e) => updateField("house_number", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>STREET</label>
                <input
                  type="text"
                  value={form.street}
                  onChange={(e) => updateField("street", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  BARANGAY <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.barangay}
                  onChange={(e) => updateField("barangay", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  CITY ADDRESS <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.city_address}
                  onChange={(e) => updateField("city_address", e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass}>
                  GUARDIAN&apos;S NAME <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.guardian_name}
                  onChange={(e) => updateField("guardian_name", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  GUARDIAN&apos;S CONTACT #{" "}
                  <span className="text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={form.guardian_contact}
                  onChange={(e) =>
                    updateField("guardian_contact", e.target.value)
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  GUARDIAN&apos;S EMAIL <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={form.guardian_email}
                    onChange={(e) =>
                      updateField("guardian_email", e.target.value)
                    }
                    placeholder="parent@email.com"
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Grade Level, Origin School, Average, PWD/SNED */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <School className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                Grade Level, Origin School &amp; Learner Details
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>
                  GRADE LEVEL <span className="text-rose-600">*</span>
                </label>
                <select
                  value={form.grade_level}
                  onChange={(e) => {
                    const nextGrade = e.target.value as GradeLevel;
                    setForm((prev) => ({
                      ...prev,
                      grade_level: nextGrade,
                      student_type:
                        prev.student_type === "Transferee"
                          ? "Transferee"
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
                <select
                  value={form.student_type}
                  onChange={(e) =>
                    updateField("student_type", e.target.value as StudentType)
                  }
                  className={inputClass}
                >
                  <option value="Incoming Grade 7">Incoming Grade 7</option>
                  <option value="Continuing / Regular (eCD)">
                    Continuing / Regular (Existing in School eCD)
                  </option>
                  <option value="Transferee">Transferee</option>
                  <option
                    value="Balik-Aral"
                    disabled={!specialProgramsUnlocked}
                  >
                    Balik-Aral{!specialProgramsUnlocked ? " (Locked — Admin Only)" : ""}
                  </option>
                  <option
                    value="Open High School Program (OHSP)"
                    disabled={!specialProgramsUnlocked}
                  >
                    Open High School Program (OHSP)
                    {!specialProgramsUnlocked ? " (Locked — Admin Only)" : ""}
                  </option>
                </select>
              </div>
            </div>
            {form.student_type === "Continuing / Regular (eCD)" && (
              <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                <strong>Existing School eCD Learner (Grades 8–10):</strong> Your
                record is already in the school&apos;s eCD masterlist. Submitting
                this form confirms your enrollment for SY 2027–2028.
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass}>ORIGIN SCHOOL TYPE</label>
                <select
                  value={form.origin_school_type}
                  onChange={(e) =>
                    updateField(
                      "origin_school_type",
                      e.target.value as OriginSchoolType | ""
                    )
                  }
                  className={inputClass}
                >
                  <option value="">Select Public / Private</option>
                  <option value="Public School">Public School</option>
                  <option value="Private School">Private School</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>PREVIOUS SCHOOL NAME</label>
                <input
                  type="text"
                  value={form.origin_school_name}
                  onChange={(e) =>
                    updateField("origin_school_name", e.target.value)
                  }
                  placeholder="CAA ELEMENTARY SCHOOL"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>GENERAL AVERAGE (SF9)</label>
                <input
                  type="number"
                  step="0.01"
                  min="60"
                  max="100"
                  value={form.general_average}
                  onChange={(e) =>
                    updateField("general_average", e.target.value)
                  }
                  placeholder="e.g. 89.5"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="mt-4">
              <label className={labelClass}>
                IS THE STUDENT PART OF PWD OR SNED?
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                {(
                  [
                    { value: "None", label: "No (Regular)" },
                    { value: "PWD", label: "Yes — PWD" },
                    { value: "SNED", label: "Yes — SNED" },
                  ] as Array<{ value: PwdSnedType; label: string }>
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition sm:px-3 sm:text-sm ${
                      form.pwd_sned === opt.value
                        ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="s_pwd_sned"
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
          </section>

          {/* Required Verification Documents: Parent Valid Gov ID (Front & Back) + PSA Birth Certificate (Page 1 & Page 2) */}
          <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileCheck2 className="h-5 w-5 text-blue-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900 lg:text-lg">
                  Required Verification Documents (Anti-Fake Info Check)
                </h2>
                <p className="text-xs text-slate-500">
                  Align your Valid Government ID inside the box and tap Capture
                  — the system will verify it matches your selected ID type.
                </p>
              </div>
            </div>

            <div className="mb-4">
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">
                Parent / Guardian Valid Government ID Type{" "}
                <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.parent_id_type ?? ""}
                onChange={(e) => {
                  const nextType = e.target.value as ParentIdType | "";
                  setForm((prev) => ({
                    ...prev,
                    parent_id_type: nextType,
                    parent_id_front: "",
                    parent_id_back: "",
                  }));
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 shadow-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">-- Select Valid Government ID Type --</option>
                <option value="National ID (PhilSys)">National ID (PhilSys)</option>
                <option value="Driver's License (LTO)">Driver&apos;s License (LTO)</option>
                <option value="Passport">Passport (DFA)</option>
                <option value="PRC ID">PRC ID</option>
                <option value="Postal ID">Postal ID</option>
                <option value="UMID (Unified Multi-Purpose ID)">UMID (Unified Multi-Purpose ID)</option>
                <option value="SSS ID">SSS ID</option>
                <option value="Pag-IBIG Loyalty Card">Pag-IBIG Loyalty Card</option>
                <option value="TIN ID (BIR)">TIN ID (BIR)</option>
                <option value="PhilHealth ID">PhilHealth ID</option>
                <option value="GSIS eCard">GSIS eCard</option>
                <option value="Voter's ID (COMELEC)">Voter&apos;s ID (COMELEC)</option>
                <option value="Senior Citizen ID (OSCA)">Senior Citizen ID (OSCA)</option>
                <option value="PWD ID">PWD ID</option>
                <option value="NBI Clearance">NBI Clearance</option>
                <option value="Police Clearance ID">Police Clearance ID</option>
                <option value="Barangay ID">Barangay ID</option>
                <option value="Solo Parent ID">Solo Parent ID</option>
                <option value="OWWA / OFW eCard">OWWA / OFW eCard</option>
                <option value="IBP ID">IBP ID</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                The system will verify via OCR that your uploaded ID matches the
                selected ID type (e.g., PRC ID must show PRC).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <SmartDocumentCapture
                label="Parent / Guardian Valid Gov ID (FRONT)"
                subtitle="Fit the front of the selected valid ID inside the box."
                mode="id"
                side="front"
                expectedIdType={form.parent_id_type ?? ""}
                required
                value={form.parent_id_front ?? ""}
                onChange={(v) => updateField("parent_id_front", v)}
              />

              <SmartDocumentCapture
                label="Parent / Guardian Valid Gov ID (BACK)"
                subtitle="Fit the back of the same valid ID inside the box."
                mode="id"
                side="back"
                expectedIdType={form.parent_id_type ?? ""}
                required
                value={form.parent_id_back ?? ""}
                onChange={(v) => updateField("parent_id_back", v)}
              />
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={!form.missing_psa}
                    onChange={(e) => {
                      const hasPsa = e.target.checked;
                      updateField("missing_psa", !hasPsa);
                      if (hasPsa) {
                        updateField("promised_submission_date", "");
                      } else {
                        updateField("psa_page1", "");
                        updateField("psa_page2", "");
                        setHasPsaPage2(false);
                      }
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded text-emerald-600"
                  />
                  <span>
                    <strong className="text-emerald-900">
                      My child has a PSA Birth Certificate
                    </strong>
                    <span className="mt-0.5 block text-xs font-normal text-slate-600">
                      Tick this box if your child already has a PSA Birth
                      Certificate (you will bring it on your scheduled school
                      visit). If not yet available, choose your promised
                      submission date below.
                    </span>
                  </span>
                </label>
              </div>

              {form.missing_psa && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4">
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-amber-950">
                    Promised Date to Submit PSA Birth Certificate{" "}
                    <span className="text-rose-600">*</span>
                  </label>
                  <PromisedDatePicker
                    required
                    value={form.promised_submission_date}
                    onChange={(next) =>
                      updateField("promised_submission_date", next)
                    }
                  />
                  <p className="mt-1.5 text-[11px] text-amber-900">
                    Select the date when you can bring your child&apos;s PSA
                    Birth Certificate to school.
                  </p>
                </div>
              )}

              {!form.missing_psa && (
                <>
                  <SmartDocumentCapture
                    label="Student's PSA Birth Certificate (Page 1 - Optional)"
                    subtitle="Optional: Capture or upload Page 1 if available."
                    mode="psa"
                    value={form.psa_page1 ?? ""}
                    onChange={(v) => updateField("psa_page1", v)}
                  />

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={hasPsaPage2}
                      onChange={(e) => {
                        setHasPsaPage2(e.target.checked);
                        if (!e.target.checked) updateField("psa_page2", "");
                      }}
                      className="h-4 w-4 rounded text-blue-600"
                    />
                    <span>
                      PSA Birth Certificate has a <strong>Page 2</strong>{" "}
                      (optional)
                    </span>
                  </label>

                  {hasPsaPage2 && (
                    <SmartDocumentCapture
                      label="Student's PSA Birth Certificate (Page 2 - Optional)"
                      subtitle="Optional: Capture or upload Page 2 if available."
                      mode="psa"
                      value={form.psa_page2 ?? ""}
                      onChange={(v) => updateField("psa_page2", v)}
                    />
                  )}
                </>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Disclaimer + Submit (Student ID Photo is taken by Admin/School) */}
        <div className="space-y-6 lg:col-span-4">
          <div className="sticky top-6 space-y-5 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-6">

            {/* Disclaimer & Privacy Checkbox */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  required
                  checked={Boolean(form.privacy_accepted)}
                  onChange={(e) =>
                    updateField("privacy_accepted", e.target.checked)
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 rounded text-blue-700"
                />
                <span className="leading-relaxed">
                  <strong>Privacy &amp; Authenticity Disclaimer:</strong>{" "}
                  Submitting this form means I understand and certify that all
                  information, Government ID, and PSA Birth Certificate uploaded
                  are true and authentic. I voluntarily consent to Las Piñas CAA
                  National High School processing this data under the Data
                  Privacy Act (RA 10173) for enrollment verification.
                </span>
              </label>
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-900">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
                Official FB Post Registration
              </div>
              <p className="leading-relaxed text-blue-800">
                Your transaction ticket will be emailed right away. Our
                enrollment team will schedule your physical check at school.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 px-5 py-3.5 text-sm font-extrabold tracking-wide text-white shadow-lg transition hover:from-blue-800 hover:to-indigo-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting &amp; Verifying...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit Pre-Registration
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
