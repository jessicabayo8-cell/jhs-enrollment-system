"use client";

import React from "react";
import {
  Calendar,
  Camera,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Phone,
  School,
  User,
  X,
} from "lucide-react";
import { formatReadableDate, resolveStudentPhotoSrc } from "@/lib/photoUtils";
import type { EnrollmentRecord } from "@/lib/types";

interface StudentProfileModalProps {
  record: EnrollmentRecord | null;
  onClose: () => void;
  onEdit: (record: EnrollmentRecord) => void;
  onViewTicket: (record: EnrollmentRecord) => void;
}

export default function StudentProfileModal({
  record,
  onClose,
  onEdit,
  onViewTicket,
}: StudentProfileModalProps) {
  if (!record) return null;

  const photoSrc = resolveStudentPhotoSrc(
    record.id_photo,
    record.drive_photo_url
  );

  const fullName = [
    `${record.last_name},`,
    record.first_name,
    record.middle_name,
    record.extension,
  ]
    .filter(Boolean)
    .join(" ");

  const fullAddress = [
    record.house_number,
    record.street,
    record.barangay,
    record.city_address,
  ]
    .filter(Boolean)
    .join(", ");

  const hasMissing =
    record.missing_psa || record.missing_sf9 || record.missing_good_moral;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-6"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
              Learner Profile • {record.ticket_code}
            </p>
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
              {fullName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            aria-label="Close profile"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-6 p-5 sm:p-6">
          {/* Top Profile Card */}
          <div className="flex flex-col items-center gap-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-start">
            <div className="shrink-0">
              {photoSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoSrc}
                  alt={fullName}
                  referrerPolicy="no-referrer"
                  className="h-44 w-36 rounded-xl border-2 border-blue-200 bg-white object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-44 w-36 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-400">
                  <User className="h-10 w-10" />
                  <span className="mt-1 text-xs">No Photo</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(record);
                }}
                className="mt-2 flex w-36 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-blue-800"
              >
                <Camera className="h-3.5 w-3.5" />
                {photoSrc ? "Retake ID Photo" : "Take ID Photo"}
              </button>
              {record.drive_photo_url &&
                record.drive_photo_url.startsWith("http") && (
                  <a
                    href={record.drive_photo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 flex items-center justify-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    Open in Drive <ExternalLink className="h-3 w-3" />
                  </a>
                )}
            </div>

            <div className="grid w-full flex-1 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  LRN (12-Digit)
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {record.lrn}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Enrollment Status
                </span>
                <span
                  className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    record.status === "Enrolled"
                      ? "bg-emerald-100 text-emerald-800"
                      : record.status === "Temporarily Enrolled"
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {record.status}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Sex &amp; Birthdate
                </span>
                <span className="font-medium text-slate-800">
                  {record.sex} • {formatReadableDate(record.birthdate)}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Grade Level &amp; Type
                </span>
                <span className="font-semibold text-blue-800">
                  {record.grade_level} ({record.student_type})
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Assigned Batch Tab
                </span>
                <span className="font-medium text-slate-800">
                  {record.assigned_tab || "Not yet grouped"}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Section &amp; Room
                </span>
                <span className="font-semibold text-indigo-700">
                  {record.section || "To Be Assigned"} • Room{" "}
                  {record.room_number || "To Be Assigned"}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  PWD / SNED
                </span>
                <span className="font-medium text-slate-800">
                  {record.pwd_sned && record.pwd_sned !== "None"
                    ? record.pwd_sned
                    : "None (Regular)"}
                </span>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  General Average (SF9)
                </span>
                <span className="font-bold text-slate-900">
                  {record.general_average || "Not provided"}
                </span>
              </div>
            </div>
          </div>

          {/* Address & Previous School */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                Residential Address
              </div>
              <p className="font-medium text-slate-800">{fullAddress}</p>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
                <School className="h-3.5 w-3.5 text-blue-600" />
                Previous / Origin School
              </div>
              <p className="font-medium text-slate-800">
                {record.origin_school_type || "Not specified"}
                {record.origin_school_name
                  ? ` — ${record.origin_school_name}`
                  : ""}
              </p>
            </div>
          </div>

          {/* Guardian & Email Status */}
          <div className="rounded-xl border border-slate-200 p-4 text-sm">
            <p className="mb-2 text-xs font-bold uppercase text-slate-500">
              Parent / Guardian Contact &amp; Ticket Delivery
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <span className="block text-[11px] text-slate-500">Name</span>
                <span className="font-semibold text-slate-900">
                  {record.guardian_name}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                <span className="font-medium text-slate-800">
                  {record.guardian_contact}
                </span>
              </div>
              <div className="flex items-center gap-1.5 break-all">
                <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-medium text-slate-800">
                  {record.guardian_email}
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              <strong>Email Status:</strong> {record.email_status}
            </p>
          </div>

          {/* Official FB Post Verification Docs (Parent Gov ID & PSA) */}
          {(record.registration_source === "Official FB Post Link" ||
            record.parent_id_front ||
            record.psa_page1) && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
                  Source: {record.registration_source}
                  {record.parent_id_type ? ` • ID Type: ${record.parent_id_type}` : ""}
                </span>
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-800">
                  Attendance: {record.attendance_status || "Pending Schedule"}
                  {record.scheduled_visit_date
                    ? ` (${formatReadableDate(record.scheduled_visit_date)})`
                    : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {record.parent_id_front && (
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Parent ID (Front)
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={record.parent_id_front}
                      alt="Parent ID Front"
                      className="h-24 w-full rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  </div>
                )}
                {record.parent_id_back && (
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Parent ID (Back)
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={record.parent_id_back}
                      alt="Parent ID Back"
                      className="h-24 w-full rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  </div>
                )}
                {record.psa_page1 && (
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      PSA Birth Cert (Page 1)
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={record.psa_page1}
                      alt="PSA Page 1"
                      className="h-24 w-full rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  </div>
                )}
                {record.psa_page2 && (
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                      PSA Birth Cert (Page 2)
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={record.psa_page2}
                      alt="PSA Page 2"
                      className="h-24 w-full rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Requirements Status */}
          {hasMissing && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <div className="mb-1 flex items-center gap-1.5 font-bold">
                <Calendar className="h-4 w-4 text-amber-700" />
                Pending Requirements
              </div>
              <p>
                Missing:{" "}
                {[
                  record.missing_psa ? "PSA Birth Certificate" : "",
                  record.missing_sf9 ? "SF9 (Report Card)" : "",
                  record.missing_good_moral ? "Good Moral Certificate" : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
                {" • "}Promised Date:{" "}
                <strong>
                  {formatReadableDate(record.promised_submission_date) || "TBD"}
                </strong>
              </p>
            </div>
          )}

          {/* Footer Quick Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {hasMissing && (
              <a
                href={`/api/enrollments/${record.id}/kasunduan`}
                download
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <FileText className="h-3.5 w-3.5" />
                Download Kasunduan (.docx)
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(record);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Student
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewTicket(record);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              <Eye className="h-3.5 w-3.5" />
              View Enrollment Ticket
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
