import { NextRequest, NextResponse } from "next/server";
import { getEnrollmentById, updateEnrollment } from "@/lib/db";
import { sendEnrollmentTicketEmail } from "@/lib/mailer";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid enrollment ID." }, { status: 400 });
  }

  const record = getEnrollmentById(numericId);
  if (!record) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  const requestOrigin = new URL(_request.url).origin;
  const emailResult = await sendEnrollmentTicketEmail(record, requestOrigin);
  const updated =
    updateEnrollment(numericId, { email_status: emailResult.statusLabel }) ??
    record;

  try {
    const { syncEnrollmentDriveAndSheets } = await import("@/lib/googleSync");
    await syncEnrollmentDriveAndSheets({
      onlyRecordId: numericId,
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
