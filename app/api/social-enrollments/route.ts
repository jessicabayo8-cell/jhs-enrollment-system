import { after, NextRequest, NextResponse } from "next/server";
import {
  createEnrollment,
  getBatchSizeSetting,
  listEnrollments,
  updateEnrollment,
} from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import { sendEnrollmentTicketEmail } from "@/lib/mailer";
import {
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheetsWithRetry,
} from "@/lib/googleSync";
import { fetchSpecialProgramsUnlocked } from "@/lib/specialPrograms";
import type { EnrollmentFormPayload } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<EnrollmentFormPayload>;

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

    if (!body.parent_id_type || !String(body.parent_id_type).trim()) {
      return NextResponse.json(
        { error: "Please select the Parent/Guardian's Valid Government ID Type." },
        { status: 400 }
      );
    }

    if (!body.parent_id_front || !String(body.parent_id_front).startsWith("data:image/")) {
      return NextResponse.json(
        { error: "Please capture or upload the FRONT of the Parent/Guardian's Valid Government ID." },
        { status: 400 }
      );
    }

    if (!body.parent_id_back || !String(body.parent_id_back).startsWith("data:image/")) {
      return NextResponse.json(
        { error: "Please capture or upload the BACK of the Parent/Guardian's Valid Government ID." },
        { status: 400 }
      );
    }

    if (body.missing_psa && !String(body.promised_submission_date ?? "").trim()) {
      return NextResponse.json(
        { error: "Please choose the promised submission date for the PSA Birth Certificate." },
        { status: 400 }
      );
    }

    if (!body.privacy_accepted) {
      return NextResponse.json(
        { error: "You must accept the Data Privacy & Authenticity Disclaimer before submitting." },
        { status: 400 }
      );
    }

    await restoreEnrollmentsIfEmpty(false);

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
      registration_source: "Official FB Post Link",
      parent_id_type: body.parent_id_type,
      parent_id_front: String(body.parent_id_front),
      parent_id_back: String(body.parent_id_back),
      psa_page1: String(body.psa_page1 ?? ""),
      psa_page2: String(body.psa_page2 ?? ""),
      privacy_accepted: true,
    };

    const created = createEnrollment(payload, "Sending email ticket...");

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
    // so FB Post Link registration completes instantly without hanging.
    after(async () => {
      const emailPromise = sendEnrollmentTicketEmail(
        immediateRecord,
        requestOrigin
      ).catch((err) => {
        console.error("Social ticket email error:", err);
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
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes("unique") && msg.toLowerCase().includes("lrn")) {
      return NextResponse.json(
        { error: "A student with this 12-digit LRN is already registered." },
        { status: 409 }
      );
    }
    console.error("POST /api/social-enrollments error:", error);
    return NextResponse.json(
      { error: "Failed to submit social media registration." },
      { status: 500 }
    );
  }
}
