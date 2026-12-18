"use client";

import React, { useState } from "react";
import { Loader2, Save, X } from "lucide-react";
import { useFeedback } from "./FeedbackProvider";
import IdPhotoCapture from "./IdPhotoCapture";
import PromisedDatePicker from "./PromisedDatePicker";
import type {
  EnrollmentRecord,
  EnrollmentStatus,
  GradeLevel,
  OriginSchoolType,
  PwdSnedType,
  SexOption,
  StudentType,
} from "@/lib/types";

interface AdminEditModalProps {
  record: EnrollmentRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function AdminEditModal({
  record,
  onClose,
  onSaved,
}: AdminEditModalProps) {
  const { toast } = useFeedback();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState(() => ({
    last_name: record?.last_name ?? "",
    first_name: record?.first_name ?? "",
    middle_name: record?.middle_name ?? "",
    extension: record?.extension ?? "",
    sex: (record?.sex ?? "Male") as SexOption,
    lrn: record?.lrn ?? "",
    birthdate: record?.birthdate ?? "",
    house_number: record?.house_number ?? "",
    street: record?.street ?? "",
    barangay: record?.barangay ?? "",
    city_address: record?.city_address ?? "",
    guardian_name: record?.guardian_name ?? "",
    guardian_contact: record?.guardian_contact ?? "",
    guardian_email: record?.guardian_email ?? "",
    grade_level: (record?.grade_level ?? "Grade 7") as GradeLevel,
    student_type: (record?.student_type ?? "Incoming Grade 7") as StudentType,
    origin_school_type: (record?.origin_school_type ?? "") as
      | OriginSchoolType
      | "",
    origin_school_name: record?.origin_school_name ?? "",
    pwd_sned: (record?.pwd_sned ?? "None") as PwdSnedType,
    general_average: record?.general_average ?? "",
    missing_psa: record?.missing_psa ?? false,
    missing_sf9: record?.missing_sf9 ?? false,
    missing_good_moral: record?.missing_good_moral ?? false,
    promised_submission_date: record?.promised_submission_date ?? "",
    id_photo: record?.id_photo ?? "",
    section: record?.section ?? "To Be Assigned",
    room_number: record?.room_number ?? "To Be Assigned",
    status: (record?.status ?? "Pending") as EnrollmentStatus,
  }));

  if (!record) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLrn = form.lrn.replace(/\D/g, "");
    if (cleanLrn.length !== 12) {
      toast({
        type: "warning",
        title: "Invalid LRN",
        message: "LRN must be exactly 12 digits.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/enrollments/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, lrn: cleanLrn }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Override Failed",
          message: data.error || "Could not save changes.",
        });
        return;
      }
      toast({
        type: "success",
        title: "Changes Saved & Synced!",
        message: `${form.last_name.toUpperCase()}, ${form.first_name.toUpperCase()} updated and synced across tabs & Drive.`,
      });
      onSaved();
      onClose();
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to save admin changes.",
      });
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm lg:text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";
  const labelClass =
    "mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Admin Override &amp; Edit Student Record
            </h2>
            <p className="text-xs text-slate-500">
              Ticket {record.ticket_code} • All changes automatically re-sort
              tabs and sync to Drive &amp; Sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            aria-label="Close edit modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={labelClass}>LAST NAME</label>
              <input
                type="text"
                required
                value={form.last_name}
                onChange={(e) =>
                  setForm({ ...form, last_name: e.target.value.toUpperCase() })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>FIRST NAME</label>
              <input
                type="text"
                required
                value={form.first_name}
                onChange={(e) =>
                  setForm({ ...form, first_name: e.target.value.toUpperCase() })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>MIDDLE NAME</label>
              <input
                type="text"
                value={form.middle_name}
                onChange={(e) =>
                  setForm({ ...form, middle_name: e.target.value.toUpperCase() })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>EXTENSION</label>
              <input
                type="text"
                value={form.extension}
                onChange={(e) =>
                  setForm({ ...form, extension: e.target.value.toUpperCase() })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>SEX</label>
              <select
                value={form.sex}
                onChange={(e) =>
                  setForm({ ...form, sex: e.target.value as SexOption })
                }
                className={inputClass}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>LRN (12-Digit)</label>
              <input
                type="text"
                maxLength={12}
                required
                value={form.lrn}
                onChange={(e) =>
                  setForm({ ...form, lrn: e.target.value.replace(/\D/g, "") })
                }
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>BIRTHDATE</label>
              <input
                type="date"
                required
                value={form.birthdate}
                onChange={(e) =>
                  setForm({ ...form, birthdate: e.target.value })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={labelClass}>HOUSE NUMBER</label>
              <input
                type="text"
                value={form.house_number}
                onChange={(e) =>
                  setForm({ ...form, house_number: e.target.value })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>STREET</label>
              <input
                type="text"
                value={form.street}
                onChange={(e) => setForm({ ...form, street: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>BARANGAY</label>
              <input
                type="text"
                required
                value={form.barangay}
                onChange={(e) => setForm({ ...form, barangay: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>CITY ADDRESS</label>
              <input
                type="text"
                required
                value={form.city_address}
                onChange={(e) =>
                  setForm({ ...form, city_address: e.target.value })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>GUARDIAN&apos;S NAME</label>
              <input
                type="text"
                required
                value={form.guardian_name}
                onChange={(e) =>
                  setForm({
                    ...form,
                    guardian_name: e.target.value.toUpperCase(),
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>GUARDIAN&apos;S CONTACT #</label>
              <input
                type="text"
                required
                value={form.guardian_contact}
                onChange={(e) =>
                  setForm({ ...form, guardian_contact: e.target.value })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>GUARDIAN&apos;S EMAIL</label>
              <input
                type="email"
                required
                value={form.guardian_email}
                onChange={(e) =>
                  setForm({ ...form, guardian_email: e.target.value })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className={labelClass}>GRADE LEVEL</label>
              <select
                value={form.grade_level}
                onChange={(e) =>
                  setForm({
                    ...form,
                    grade_level: e.target.value as GradeLevel,
                  })
                }
                className={inputClass}
              >
                <option value="Grade 7">Grade 7</option>
                <option value="Grade 8">Grade 8</option>
                <option value="Grade 9">Grade 9</option>
                <option value="Grade 10">Grade 10</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>STUDENT TYPE</label>
              <select
                value={form.student_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    student_type: e.target.value as StudentType,
                  })
                }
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
            <div>
              <label className={labelClass}>ORIGIN SCHOOL</label>
              <select
                value={form.origin_school_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    origin_school_type: e.target.value as
                      | OriginSchoolType
                      | "",
                  })
                }
                className={inputClass}
              >
                <option value="">Not specified</option>
                <option value="Public School">Public School</option>
                <option value="Private School">Private School</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>STATUS</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as EnrollmentStatus,
                  })
                }
                className={inputClass}
              >
                <option value="Enrolled">Enrolled</option>
                <option value="Temporarily Enrolled">
                  Temporarily Enrolled
                </option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>PREVIOUS SCHOOL NAME</label>
              <input
                type="text"
                value={form.origin_school_name}
                onChange={(e) =>
                  setForm({
                    ...form,
                    origin_school_name: e.target.value.toUpperCase(),
                  })
                }
                placeholder="CAA ELEMENTARY SCHOOL"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>PWD / SNED</label>
              <select
                value={form.pwd_sned}
                onChange={(e) =>
                  setForm({ ...form, pwd_sned: e.target.value as PwdSnedType })
                }
                className={inputClass}
              >
                <option value="None">No (Regular)</option>
                <option value="PWD">Yes — PWD</option>
                <option value="SNED">Yes — SNED</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>GENERAL AVERAGE</label>
              <input
                type="number"
                step="0.01"
                min="60"
                max="100"
                value={form.general_average}
                onChange={(e) =>
                  setForm({ ...form, general_average: e.target.value })
                }
                placeholder="89.5"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>
                SECTION (Leave &quot;To Be Assigned&quot; until master list is
                complete)
              </label>
              <input
                type="text"
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                placeholder="To Be Assigned"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>
                ROOM NUMBER (Leave &quot;To Be Assigned&quot; until assigned)
              </label>
              <input
                type="text"
                value={form.room_number}
                onChange={(e) =>
                  setForm({ ...form, room_number: e.target.value })
                }
                placeholder="To Be Assigned"
                className={inputClass}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <IdPhotoCapture
              value={form.id_photo}
              onChange={(photo) => setForm({ ...form, id_photo: photo })}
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
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={form.missing_psa}
                  onChange={(e) =>
                    setForm({ ...form, missing_psa: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-amber-600"
                />
                Missing PSA Birth Certificate
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={form.missing_sf9}
                  onChange={(e) =>
                    setForm({ ...form, missing_sf9: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-amber-600"
                />
                Missing SF9 (Report Card)
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={form.missing_good_moral}
                  onChange={(e) =>
                    setForm({ ...form, missing_good_moral: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-amber-600"
                />
                Missing Good Moral Cert.
              </label>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase text-amber-900">
                  Promised Date:
                </span>
                <div className="w-56">
                  <PromisedDatePicker
                    minDate="2025-01-01"
                    value={form.promised_submission_date}
                    onChange={(next) =>
                      setForm({
                        ...form,
                        promised_submission_date: next,
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? "Saving & Syncing..." : "Save Changes & Sync"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
