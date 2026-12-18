import { NextRequest, NextResponse } from "next/server";
import {
  getEnrollmentById,
  getEnrollmentByLrn,
  getEnrollmentByTicketCode,
  updateEnrollment,
} from "@/lib/db";
import {
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
} from "@/lib/googleSync";
import { sendEnrollmentTicketEmail } from "@/lib/mailer";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid enrollment ID." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const lrnParam = searchParams.get("lrn") ?? "";
  const ticketParam = searchParams.get("ticket") ?? "";

  const findRecord = () =>
    (ticketParam ? getEnrollmentByTicketCode(ticketParam) : null) ??
    (lrnParam ? getEnrollmentByLrn(lrnParam) : null) ??
    getEnrollmentById(numericId);

  let record = findRecord();
  if (!record) {
    await restoreEnrollmentsIfEmpty(true);
    record = findRecord();
  }
  if (!record) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  const requestOrigin = new URL(request.url).origin;
  const emailResult = await sendEnrollmentTicketEmail(record, requestOrigin);
  const updated =
    updateEnrollment(record.id, { email_status: emailResult.statusLabel }) ??
    record;
  markLrnUpdated(record.lrn);

  try {
    await syncEnrollmentDriveAndSheets({
      onlyRecordId: record.id,
      skipRosterDocx: true,
    });
  } catch (err) {
    console.error("Sync after resend-ticket failed:", err);
  }

  return NextResponse.json({
    enrollment: updated,
    emailResult,
  });
}
