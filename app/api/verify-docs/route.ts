import { after, NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { verifyDocVerifyToken } from "@/lib/auth";
import {
  getEnrollmentById,
  getEnrollmentByTicketCode,
  updateEnrollment,
} from "@/lib/db";
import {
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
  syncEnrollmentDriveAndSheetsWithRetry,
} from "@/lib/googleSync";

export async function GET(request: NextRequest) {
  await connection();
  const token = new URL(request.url).searchParams.get("token") ?? undefined;
  const check = verifyDocVerifyToken(token);
  if (!check.valid) {
    return NextResponse.json({ error: check.message }, { status: 400 });
  }

  let record =
    getEnrollmentByTicketCode(check.data.ticketCode) ??
    getEnrollmentById(check.data.enrollmentId);
  if (!record || record.ticket_code !== check.data.ticketCode) {
    await restoreEnrollmentsIfEmpty(true);
    record =
      getEnrollmentByTicketCode(check.data.ticketCode) ??
      getEnrollmentById(check.data.enrollmentId);
  }
  if (!record || record.ticket_code !== check.data.ticketCode) {
    return NextResponse.json(
      { error: "Enrollment record not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    role: check.data.role,
    enrollment: {
      id: record.id,
      ticket_code: record.ticket_code,
      last_name: record.last_name,
      first_name: record.first_name,
      middle_name: record.middle_name,
      extension: record.extension,
      lrn: record.lrn,
      grade_level: record.grade_level,
      student_type: record.student_type,
      guardian_name: record.guardian_name,
      missing_psa: record.missing_psa,
      missing_sf9: record.missing_sf9,
      missing_good_moral: record.missing_good_moral,
      promised_submission_date: record.promised_submission_date,
      status: record.status,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      token?: string;
      pin?: string;
      submitted_psa?: boolean;
      submitted_sf9?: boolean;
      submitted_good_moral?: boolean;
      verify_all?: boolean;
    };

    const check = verifyDocVerifyToken(body.token);
    if (!check.valid) {
      return NextResponse.json({ error: check.message }, { status: 400 });
    }

    if (!body.pin || String(body.pin).trim() !== check.data.pin) {
      return NextResponse.json(
        {
          error:
            "Invalid 6-digit School Desk PIN. Ask the Adviser or School Registrar for the verification PIN.",
        },
        { status: 403 }
      );
    }

    let record =
      getEnrollmentByTicketCode(check.data.ticketCode) ??
      getEnrollmentById(check.data.enrollmentId);
    if (!record || record.ticket_code !== check.data.ticketCode) {
      await restoreEnrollmentsIfEmpty(true);
      record =
        getEnrollmentByTicketCode(check.data.ticketCode) ??
        getEnrollmentById(check.data.enrollmentId);
    }
    if (!record || record.ticket_code !== check.data.ticketCode) {
      return NextResponse.json(
        { error: "Enrollment record not found." },
        { status: 404 }
      );
    }

    const nextMissingPsa =
      body.verify_all || body.submitted_psa ? false : record.missing_psa;
    const nextMissingSf9 =
      body.verify_all || body.submitted_sf9 ? false : record.missing_sf9;
    const nextMissingGoodMoral =
      body.verify_all || body.submitted_good_moral
        ? false
        : record.missing_good_moral;

    const allClear =
      !nextMissingPsa && !nextMissingSf9 && !nextMissingGoodMoral;

    const updated = updateEnrollment(record.id, {
      missing_psa: nextMissingPsa,
      missing_sf9: nextMissingSf9,
      missing_good_moral: nextMissingGoodMoral,
      status: allClear ? "Enrolled" : "Temporarily Enrolled",
    });

    markLrnUpdated(record.lrn);

    // Try a quick 4s Drive sync so other serverless instances immediately see "Enrolled";
    // if slower or failed, retry in background via after() so the verify button never hangs.
    let syncedImmediately = false;
    try {
      await Promise.race([
        syncEnrollmentDriveAndSheets({ onlyRecordId: record.id, skipRosterDocx: true }).then(() => {
          syncedImmediately = true;
        }),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {
      syncedImmediately = false;
    }

    if (!syncedImmediately) {
      after(async () => {
        await syncEnrollmentDriveAndSheetsWithRetry(
          { onlyRecordId: record.id, skipRosterDocx: true },
          3
        );
      });
    }

    return NextResponse.json({
      success: true,
      role: check.data.role,
      promotedToEnrolled: allClear,
      enrollment: updated,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to process verification." },
      { status: 500 }
    );
  }
}
