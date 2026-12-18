"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Mail,
  Printer,
  Send,
  User,
  X,
} from "lucide-react";
import { useFeedback } from "./FeedbackProvider";
import { formatReadableDate, resolveStudentPhotoSrc } from "@/lib/photoUtils";
import type { EnrollmentRecord } from "@/lib/types";

interface EnrollmentTicketModalProps {
  record: EnrollmentRecord | null;
  emailDetail?: string;
  onClose: () => void;
  onRecordUpdated?: (updated: EnrollmentRecord) => void;
}

export default function EnrollmentTicketModal({
  record,
  emailDetail,
  onClose,
  onRecordUpdated,
}: EnrollmentTicketModalProps) {
  const { toast } = useFeedback();
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(
    emailDetail ?? null
  );
  const [liveEmailStatus, setLiveEmailStatus] = useState<string>(
    record?.email_status ?? ""
  );

  useEffect(() => {
    setLiveEmailStatus(record?.email_status ?? "");
  }, [record?.id, record?.email_status]);

  useEffect(() => {
    if (!record) return;
    if (
      !liveEmailStatus.toLowerCase().includes("sending") &&
      !liveEmailStatus.toLowerCase().includes("queued")
    ) {
      return;
    }

    let cancelled = false;
    const poll = (attempt: number) => {
      if (cancelled || attempt > 5) return;
      setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/enrollments/${record.id}/email-status?ticket=${encodeURIComponent(
              record.ticket_code
            )}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.email_status && !cancelled) {
              setLiveEmailStatus(data.email_status);
              if (
                data.email_status.toLowerCase().includes("sending") ||
                data.email_status.toLowerCase().includes("queued")
              ) {
                poll(attempt + 1);
              } else {
                onRecordUpdated?.({
                  ...record,
                  email_status: data.email_status,
                });
              }
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }, 2000);
    };

    poll(1);
    return () => {
      cancelled = true;
    };
  }, [record, liveEmailStatus, onRecordUpdated]);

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

  const handleResend = async () => {
    setResending(true);
    setResendMessage(null);
    try {
      const res = await fetch(
        `/api/enrollments/${record.id}/resend-ticket?lrn=${encodeURIComponent(
          record.lrn
        )}&ticket=${encodeURIComponent(record.ticket_code)}`,
        {
          method: "POST",
        }
      );
      const data = await res.json();
      if (res.ok && data.enrollment) {
        onRecordUpdated?.(data.enrollment);
        const msg = data.emailResult?.detail || "Ticket email processed.";
        setResendMessage(msg);
        toast({
          type: data.emailResult?.sent ? "success" : "info",
          title: data.emailResult?.sent
            ? "Email Ticket Sent!"
            : "Ticket Processed",
          message: msg,
        });
      } else {
        const err = data.error || "Failed to resend ticket.";
        setResendMessage(err);
        toast({ type: "error", title: "Email Error", message: err });
      }
    } catch {
      setResendMessage("Network error while resending ticket.");
      toast({
        type: "error",
        title: "Network Error",
        message: "Could not reach server to resend email.",
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Official Enrollment Ticket
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
            aria-label="Close ticket"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Ticket Body */}
        <div className="p-5 sm:p-7">
          <div className="rounded-xl border-2 border-slate-800 bg-white p-5">
            {/* School Header */}
            <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/school-logo.png"
                  alt="School Logo"
                  className="h-14 w-14 rounded-full border border-slate-200 bg-white object-contain p-0.5"
                />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Junior High School (Grades 7–10)
                  </p>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Enrollment Verification Ticket
                  </h3>
                  <p className="text-xs text-slate-500">
                    Generated {new Date(record.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="rounded-lg bg-blue-50 px-3.5 py-2 text-left sm:text-right">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Ticket Code
                </span>
                <span className="font-mono text-base font-extrabold text-blue-900">
                  {record.ticket_code}
                </span>
              </div>
            </div>

            {/* Learner Summary + ID Photo */}
            <div className="mt-5 flex flex-col-reverse gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="grid flex-1 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    Learner Name
                  </span>
                  <span className="text-base font-bold text-slate-900">
                    {fullName}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    LRN
                  </span>
                  <span className="font-mono font-semibold text-slate-800">
                    {record.lrn}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    Sex / Birthdate
                  </span>
                  <span className="font-medium text-slate-800">
                    {record.sex} • {formatReadableDate(record.birthdate)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    Grade Level &amp; Type
                  </span>
                  <span className="font-semibold text-blue-800">
                    {record.grade_level} ({record.student_type})
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    School of Origin
                  </span>
                  <span className="font-medium text-slate-800">
                    {record.origin_school_type || "Not specified"}
                    {record.origin_school_name
                      ? ` (${record.origin_school_name})`
                      : ""}
                  </span>
                </div>

                {(record.pwd_sned && record.pwd_sned !== "None") ||
                record.general_average ? (
                  <div className="sm:col-span-2">
                    <span className="block text-[11px] font-semibold uppercase text-slate-500">
                      Learner Classification &amp; Average
                    </span>
                    <span className="font-medium text-slate-800">
                      {record.pwd_sned && record.pwd_sned !== "None"
                        ? `${record.pwd_sned} Learner`
                        : "Regular"}
                      {record.general_average
                        ? ` • General Average: ${record.general_average}`
                        : ""}
                    </span>
                  </div>
                ) : null}

                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    Section &amp; Room Assignment
                  </span>
                  <span className="font-semibold text-indigo-700">
                    {record.section && record.section !== "To Be Assigned"
                      ? `${record.section}${
                          record.room_number &&
                          record.room_number !== "To Be Assigned"
                            ? ` • Room ${record.room_number}`
                            : " • Room: To Be Assigned"
                        }`
                      : "To Be Assigned (Pending finalization of master list)"}
                  </span>
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    Address
                  </span>
                  <span className="text-slate-800">{fullAddress}</span>
                </div>
              </div>

              {/* ID Photo */}
              <div className="flex shrink-0 flex-col items-center">
                {photoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoSrc}
                    alt={`${record.first_name} ID`}
                    referrerPolicy="no-referrer"
                    className="h-32 w-32 rounded-xl border-2 border-slate-300 object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-32 w-32 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400">
                    <User className="h-8 w-8" />
                    <span className="mt-1 text-[11px]">No Photo</span>
                  </div>
                )}
                <span
                  className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    record.status === "Enrolled"
                      ? "bg-emerald-100 text-emerald-800"
                      : record.status === "Temporarily Enrolled"
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Status: {record.status}
                </span>
              </div>
            </div>

            {/* Guardian Info */}
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-3">
              <div>
                <span className="block text-[11px] font-semibold uppercase text-slate-500">
                  Guardian&apos;s Name
                </span>
                <span className="font-medium text-slate-900">
                  {record.guardian_name}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-slate-500">
                  Contact #
                </span>
                <span className="font-medium text-slate-900">
                  {record.guardian_contact}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-slate-500">
                  Email
                </span>
                <span className="break-all font-medium text-slate-900">
                  {record.guardian_email}
                </span>
              </div>
            </div>

            {/* Missing Documents Warning if applicable */}
            {(record.missing_psa ||
              record.missing_sf9 ||
              record.missing_good_moral) && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Pending Documents Reminder
                </div>
                <p className="mt-1">
                  Missing:{" "}
                  {[
                    record.missing_psa ? "PSA Birth Certificate" : "",
                    record.missing_sf9 ? "SF9 (Report Card)" : "",
                    record.missing_good_moral ? "Good Moral Certificate" : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  {" • "}
                  Promised Submission Date:{" "}
                  <strong>
                    {formatReadableDate(record.promised_submission_date) ||
                      "TBD"}
                  </strong>
                </p>
              </div>
            )}
          </div>

          {/* Email Status Banner */}
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 print:hidden">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <div>
              <span className="font-semibold">Email Status: </span>
              <span
                className={
                  liveEmailStatus.toLowerCase().includes("sent")
                    ? "font-semibold text-emerald-700"
                    : liveEmailStatus.toLowerCase().includes("failed")
                    ? "font-semibold text-rose-700"
                    : "text-slate-700"
                }
              >
                {liveEmailStatus || record.email_status}
              </span>
              {resendMessage && (
                <p className="mt-0.5 text-slate-500">{resendMessage}</p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 print:hidden">
            {(record.missing_psa ||
              record.missing_sf9 ||
              record.missing_good_moral) && (
              <a
                href={`/api/enrollments/${record.id}/kasunduan?ticket=${encodeURIComponent(
                  record.ticket_code
                )}`}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <FileText className="h-3.5 w-3.5" />
                Download Kasunduan (.docx)
              </a>
            )}
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {resending ? "Sending..." : "Resend Ticket Email"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
