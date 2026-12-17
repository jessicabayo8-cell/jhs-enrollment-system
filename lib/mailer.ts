import nodemailer from "nodemailer";
import { createDocVerifyToken } from "./auth";
import { getAppSetting } from "./db";
import { generateKasunduanDocx } from "./docxGenerators";
import type { EnrollmentRecord } from "./types";

export interface TicketEmailResult {
  sent: boolean;
  statusLabel: string;
  detail: string;
  hasKasunduanAttachment: boolean;
}

const SCHOOL_NAME =
  process.env.SCHOOL_NAME || "Las Piñas CAA National High School";
const SCHOOL_CONTACT =
  process.env.SCHOOL_CONTACT ||
  "Office of the School Registrar • Las Piñas CAA National High School • 320302@deped.gov.ph";

function formatLongEnglishDate(dateStr: string): string {
  if (!dateStr || !dateStr.trim()) return "To be scheduled";
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const localDate = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );
    return localDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  return dateStr;
}

function getPublicBaseUrl(): string {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

function buildTicketEmailContent(record: EnrollmentRecord, baseUrl?: string) {
  const fullName = [
    `${record.last_name},`,
    record.first_name,
    record.middle_name,
    record.extension,
  ]
    .filter(Boolean)
    .join(" ");

  const enrolleeTypeLabel =
    record.student_type === "Transferee" && record.origin_school_type
      ? `${record.student_type} - ${record.origin_school_type}`
      : record.student_type;

  const missingItems: string[] = [];
  if (record.missing_psa) missingItems.push("PSA Birth Certificate");
  if (record.missing_sf9) {
    missingItems.push("SF9 / Report Card (Form 138)");
  }
  if (record.missing_good_moral) {
    missingItems.push("Certificate of Good Moral Character");
  }

  const resolvedBase = (baseUrl || getPublicBaseUrl()).replace(/\/$/, "");
  const parentVerifyLink = `${resolvedBase}/verify-docs?token=${encodeURIComponent(
    createDocVerifyToken(record.id, record.ticket_code, "parent")
  )}`;
  const registrarVerifyLink = `${resolvedBase}/verify-docs?token=${encodeURIComponent(
    createDocVerifyToken(record.id, record.ticket_code, "registrar")
  )}`;

  const requirementsHtml =
    missingItems.length > 0
      ? `
        <div style="margin-top:16px;padding:12px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;color:#92400e;">
          <strong>Pending Parent-Submitted Requirements:</strong> ${missingItems.join(", ")}<br/>
          <strong>Promised Submission Date:</strong> ${formatLongEnglishDate(
            record.promised_submission_date
          )}<br/>
          <span style="font-size:12px;">Attached is your <strong>Undertaking (.docx)</strong> form. Please print, sign, and submit it along with the pending document(s) on or before the commitment date. (Note: SF10 is requested directly school-to-school.)</span>
          <div style="margin-top:10px;">
            <a href="${parentVerifyLink}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:12px;font-weight:700;">Confirm Submitted Requirements Online</a>
          </div>
          <p style="margin:8px 0 0;font-size:11px;color:#78350f;">For School Registrar Personnel Verification: <a href="${registrarVerifyLink}" style="color:#92400e;">Verify &amp; Mark Enrolled</a></p>
        </div>
      `
      : `
        <div style="margin-top:16px;padding:12px 16px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;color:#166534;">
          <strong>Requirements Status:</strong> Complete (PSA, SF9 / Report Card, and Good Moral submitted; SF10 is handled school-to-school).
        </div>
      `;

  const subject = `Enrollment Transaction Ticket ${record.ticket_code} — ${fullName}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;padding:24px;color:#0f172a;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#1d4ed8;text-transform:uppercase;">${SCHOOL_NAME}</p>
      <h2 style="margin:0 0 12px;color:#0f172a;">Enrollment Transaction Ticket</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#334155;">
        Dear <strong>${record.guardian_name}</strong>,<br/>
        Thank you for submitting the enrollment application. Below are your official transaction details:
      </p>

      <table style="width:100%;border-collapse:collapse;font-size:14px;border-top:1px solid #e2e8f0;">
        <tr><td style="padding:8px 0;color:#64748b;width:42%;">Ticket / Reference Number</td><td style="padding:8px 0;font-weight:700;color:#1d4ed8;">${record.ticket_code}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Date &amp; Time of Transaction</td><td style="padding:8px 0;">${new Date(record.created_at).toLocaleString()}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Student Name</td><td style="padding:8px 0;font-weight:700;">${fullName}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">LRN</td><td style="padding:8px 0;font-family:monospace;">${record.lrn}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Grade Level &amp; Enrollee Type</td><td style="padding:8px 0;">${record.grade_level} (${enrolleeTypeLabel})</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Enrollment Status</td><td style="padding:8px 0;font-weight:700;color:${
          record.status === "Enrolled" ? "#15803d" : "#b45309"
        };">${record.status}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Section</td><td style="padding:8px 0;">${
          record.section && record.section !== "To Be Assigned"
            ? record.section
            : "To Be Assigned (once master list is complete)"
        }</td></tr>
      </table>

      ${requirementsHtml}

      <div style="margin-top:18px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;">
        <strong>Next Steps:</strong><br/>
        Please keep this Ticket / Reference Number and present it at the School Registrar's Office during document verification and section assignment.<br/><br/>
        <span style="font-size:12px;color:#64748b;">${SCHOOL_CONTACT}</span>
      </div>
    </div>
  `;

  return { subject, html };
}

export async function sendEnrollmentTicketEmail(
  record: EnrollmentRecord,
  baseUrl?: string
): Promise<TicketEmailResult> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || "320302@deped.gov.ph";

  const hasMissingDocs = Boolean(
    record.missing_psa || record.missing_sf9 || record.missing_good_moral
  );
  const { subject, html } = buildTicketEmailContent(record, baseUrl);

  let kasunduanBuffer: Buffer | null = null;
  const safeLast = record.last_name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const kasunduanFilename = `Kasunduan_${record.lrn}_${safeLast}.docx`;

  if (hasMissingDocs) {
    kasunduanBuffer = await generateKasunduanDocx(record);
  }

  // Path 1: Direct SMTP (if configured)
  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });

      const attachments = kasunduanBuffer
        ? [
            {
              filename: kasunduanFilename,
              content: kasunduanBuffer,
              contentType:
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            },
          ]
        : [];

      await transporter.sendMail({
        from,
        to: record.guardian_email,
        subject,
        attachments,
        html,
      });

      return {
        sent: true,
        statusLabel: hasMissingDocs
          ? `Sent with Kasunduan (.docx) to ${record.guardian_email}`
          : `Sent to ${record.guardian_email}`,
        detail: hasMissingDocs
          ? `Enrollment ticket and Kasunduan (.docx) emailed to ${record.guardian_email}.`
          : `Enrollment ticket emailed to ${record.guardian_email}.`,
        hasKasunduanAttachment: hasMissingDocs,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown SMTP error";
      return {
        sent: false,
        statusLabel: "Email Failed (Ticket Saved)",
        detail: message,
        hasKasunduanAttachment: hasMissingDocs,
      };
    }
  }

  // Path 2: Automatic Gmail delivery via Google Apps Script (no SMTP needed!)
  const appsScriptUrl = (
    process.env.GOOGLE_APPS_SCRIPT_URL ||
    getAppSetting("apps_script_url") ||
    ""
  ).trim();

  if (appsScriptUrl) {
    try {
      const res = await fetch(appsScriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_email",
          to: record.guardian_email,
          subject,
          htmlBody: html,
          attachmentBase64: kasunduanBuffer
            ? kasunduanBuffer.toString("base64")
            : undefined,
          attachmentFilename: kasunduanBuffer ? kasunduanFilename : undefined,
        }),
        redirect: "follow",
      });

      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!json.ok) {
        throw new Error(json.error || "Apps Script MailApp failed.");
      }

      return {
        sent: true,
        statusLabel: hasMissingDocs
          ? `Sent via Gmail with Kasunduan to ${record.guardian_email}`
          : `Sent via Gmail to ${record.guardian_email}`,
        detail: hasMissingDocs
          ? `Enrollment ticket and Kasunduan (.docx) emailed via Gmail to ${record.guardian_email}.`
          : `Enrollment ticket emailed via Gmail to ${record.guardian_email}.`,
        hasKasunduanAttachment: hasMissingDocs,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Apps Script email error";
      return {
        sent: false,
        statusLabel: "Email Failed (Check Apps Script Permissions)",
        detail: message,
        hasKasunduanAttachment: hasMissingDocs,
      };
    }
  }

  return {
    sent: false,
    statusLabel: hasMissingDocs
      ? "Email Not Configured (Set GOOGLE_APPS_SCRIPT_URL or SMTP)"
      : "Email Not Configured (Set GOOGLE_APPS_SCRIPT_URL or SMTP)",
    detail:
      "Connect Google Apps Script (GOOGLE_APPS_SCRIPT_URL) or SMTP credentials to automatically send tickets to parents.",
    hasKasunduanAttachment: hasMissingDocs,
  };
}
