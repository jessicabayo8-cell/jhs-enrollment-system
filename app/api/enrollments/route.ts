import { after, NextRequest, NextResponse } from "next/server";
import { getAdminSession, verifyQrToken } from "@/lib/auth";
import {
  createEnrollment,
  getBatchSizeSetting,
  getEnrollmentStats,
  listEnrollments,
  updateEnrollment,
} from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import { sendEnrollmentTicketEmail } from "@/lib/mailer";
import {
  getLastSyncState,
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheetsWithRetry,
} from "@/lib/googleSync";
import { fetchSpecialProgramsUnlocked } from "@/lib/specialPrograms";
import type { EnrollmentFormPayload } from "@/lib/types";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    // Always merge latest from Google Drive so all serverless instances return the exact same roster
    await restoreEnrollmentsIfEmpty(true);
    const { searchParams } = new URL(request.url);
    const records = listEnrollments({
      search: searchParams.get("search") ?? undefined,
      gradeLevel: searchParams.get("gradeLevel") ?? undefined,
      studentType: searchParams.get("studentType") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      missingDocsOnly: searchParams.get("missingDocsOnly") === "true",
    });
    const allRecords = listEnrollments();
    const stats = getEnrollmentStats();
    const tabs = buildSpreadsheetTabGroups(allRecords, getBatchSizeSetting());
    const lastSync = getLastSyncState();

    return NextResponse.json({ enrollments: records, stats, tabs, lastSync });
  } catch (error) {
    console.error("GET /api/enrollments error:", error);
    return NextResponse.json(
      { error: "Failed to load enrollment records." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<
      EnrollmentFormPayload & { qr_token?: string }
    >;

    if (body.qr_token) {
      const qrCheck = verifyQrToken(body.qr_token);
      if (!qrCheck.valid) {
        return NextResponse.json(
          { error: qrCheck.message },
          { status: qrCheck.reason === "expired" ? 410 : 400 }
        );
      }
    }

    const requiredFields: Array<[keyof EnrollmentFormPayload, string]> = [
      ["last_name", "LAST NAME"],
      ["first_name", "FIRST NAME"],
      ["sex", "SEX"],
      ["lrn", "LRN"],
      ["birthdate", "BIRTHDATE"],
      ["barangay", "BARANGAY"],
      ["city_address", "CITY ADDRESS"],
      ["guardian_name", "GUARDIAN'S NAME"],
      ["guardian_contact", "GUARDIAN'S CONTACT #"],
      ["guardian_email", "GUARDIAN'S EMAIL"],
      ["grade_level", "GRADE LEVEL"],
      ["student_type", "STUDENT TYPE"],
    ];

    for (const [key, label] of requiredFields) {
      const val = body[key];
      if (typeof val !== "string" || !val.trim()) {
        return NextResponse.json(
          { error: `${label} is required.` },
          { status: 400 }
        );
      }
    }

    const cleanLrn = String(body.lrn).replace(/\D/g, "");
    if (cleanLrn.length !== 12) {
      return NextResponse.json(
        { error: "LRN must be a valid 12-digit Learner Reference Number." },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(String(body.guardian_email).trim())) {
      return NextResponse.json(
        { error: "Please provide a valid Guardian Email address." },
        { status: 400 }
      );
    }

    if (
      body.student_type === "Balik-Aral" ||
      body.student_type === "Open High School Program (OHSP)"
    ) {
      const unlocked = await fetchSpecialProgramsUnlocked();
      if (!unlocked) {
        return NextResponse.json(
          {
            error:
              "Balik-Aral and Open High School Program (OHSP) are currently locked. Please ask an Administrator to unlock them.",
          },
          { status: 403 }
        );
      }
    }

    if (
      body.student_type === "Transferee" &&
      !body.origin_school_type
    ) {
      return NextResponse.json(
        {
          error:
            "Please select whether the transferee's school of origin is a Public School or Private School.",
        },
        { status: 400 }
      );
    }

    if (
      (body.missing_psa || body.missing_sf9 || body.missing_good_moral) &&
      !body.promised_submission_date?.trim()
    ) {
      return NextResponse.json(
        {
          error:
            "Please select a Promised Submission Date for the missing document(s).",
        },
        { status: 400 }
      );
    }

    const payload: EnrollmentFormPayload = {
      last_name: String(body.last_name),
      first_name: String(body.first_name),
      middle_name: String(body.middle_name ?? ""),
      extension: String(body.extension ?? ""),
      sex: body.sex!,
      lrn: cleanLrn,
      birthdate: String(body.birthdate),
      house_number: String(body.house_number ?? ""),
      street: String(body.street ?? ""),
      barangay: String(body.barangay),
      city_address: String(body.city_address),
      guardian_name: String(body.guardian_name),
      guardian_contact: String(body.guardian_contact),
      guardian_email: String(body.guardian_email),
      grade_level: body.grade_level!,
      student_type: body.student_type!,
      origin_school_type: body.origin_school_type ?? "",
      origin_school_name: String(body.origin_school_name ?? ""),
      pwd_sned:
        body.pwd_sned === "PWD" || body.pwd_sned === "SNED"
          ? body.pwd_sned
          : "None",
      general_average: String(body.general_average ?? ""),
      missing_psa: Boolean(body.missing_psa),
      missing_sf9: Boolean(body.missing_sf9),
      missing_good_moral: Boolean(body.missing_good_moral),
      promised_submission_date: String(body.promised_submission_date ?? ""),
      id_photo: String(body.id_photo ?? ""),
    };

    // Fast local restore only if this serverless instance has 0 records
    await restoreEnrollmentsIfEmpty(false);

    const created = createEnrollment(payload, "Sending email ticket...");

    // Accurately assign the student's 60-student batch tab immediately
    const allNow = listEnrollments();
    const tabGroups = buildSpreadsheetTabGroups(allNow, getBatchSizeSetting());
    let assignedTab = created.assigned_tab;
    for (const group of tabGroups) {
      if (group.students.some((s) => s.id === created.id)) {
        assignedTab = group.tabName;
        break;
      }
    }
    const immediateRecord =
      (assignedTab && assignedTab !== created.assigned_tab
        ? updateEnrollment(created.id, { assigned_tab: assignedTab })
        : created) ?? created;

    markLrnUpdated(immediateRecord.lrn);
    const requestOrigin = new URL(request.url).origin;

    // Sync to Google Drive/Sheets & send email ticket in the background via after()
    // so parent/officer submission completes instantly without hanging.
    after(async () => {
      const emailPromise = sendEnrollmentTicketEmail(
        immediateRecord,
        requestOrigin
      ).catch((err) => {
        console.error("Ticket email error:", err);
        return {
          sent: false,
          statusLabel: "Email Failed (Ticket Saved)",
          detail: err instanceof Error ? err.message : "Email error",
          hasKasunduanAttachment: Boolean(
            immediateRecord.missing_psa ||
              immediateRecord.missing_sf9 ||
              immediateRecord.missing_good_moral
          ),
        };
      });

      const syncPromise = syncEnrollmentDriveAndSheetsWithRetry(
        {
          onlyRecordId: immediateRecord.id,
          skipRosterDocx: true,
        },
        3
      );

      const [emailResult] = await Promise.all([emailPromise, syncPromise]);

      updateEnrollment(immediateRecord.id, {
        email_status: emailResult.statusLabel,
      });
    });

    const latestRecord =
      listEnrollments().find((r) => r.id === immediateRecord.id) ??
      immediateRecord;

    return NextResponse.json(
      {
        enrollment: latestRecord,
        emailResult: {
          sent: false,
          statusLabel: "Sending email ticket...",
          detail:
            "Saved to Google Drive! Your Enrollment Ticket is being emailed.",
          hasKasunduanAttachment: Boolean(
            latestRecord.missing_psa ||
              latestRecord.missing_sf9 ||
              latestRecord.missing_good_moral
          ),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("unique") && message.toLowerCase().includes("lrn")) {
      return NextResponse.json(
        { error: "A student with this 12-digit LRN is already enrolled." },
        { status: 409 }
      );
    }
    console.error("POST /api/enrollments error:", error);
    return NextResponse.json(
      { error: "Failed to save enrollment record." },
      { status: 500 }
    );
  }
}
