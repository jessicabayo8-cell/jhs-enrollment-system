import { after, NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  deleteEnrollment,
  getEnrollmentById,
  getEnrollmentByLrn,
  updateEnrollment,
} from "@/lib/db";
import {
  deleteStudentFromDrive,
  markLrnDeleted,
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
  syncEnrollmentDriveAndSheetsWithRetry,
} from "@/lib/googleSync";
import type {
  AttendanceStatus,
  EnrollmentFormPayload,
  EnrollmentStatus,
} from "@/lib/types";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid enrollment ID." }, { status: 400 });
  }

  await restoreEnrollmentsIfEmpty();
  const record = getEnrollmentById(numericId);
  if (!record) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  return NextResponse.json({ enrollment: record });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: "Invalid enrollment ID." }, { status: 400 });
    }

    await restoreEnrollmentsIfEmpty();
    const body = (await request.json()) as Partial<
      EnrollmentFormPayload & {
        status: EnrollmentStatus;
        scheduled_visit_date: string;
        attendance_status: AttendanceStatus;
      }
    >;

    if (body.lrn !== undefined) {
      const cleanLrn = String(body.lrn).replace(/\D/g, "");
      if (cleanLrn.length !== 12) {
        return NextResponse.json(
          { error: "LRN must be a valid 12-digit Learner Reference Number." },
          { status: 400 }
        );
      }
      body.lrn = cleanLrn;
    }

    const updated = updateEnrollment(numericId, body);
    if (!updated) {
      return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
    }

    markLrnUpdated(updated.lrn);

    // Sync updated record to Google Drive & Sheets in the background so Admin edits/status changes feel instant
    after(async () => {
      await syncEnrollmentDriveAndSheetsWithRetry(
        { onlyRecordId: numericId, skipRosterDocx: true },
        3
      );
    });

    return NextResponse.json({ enrollment: updated });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes("unique") && msg.toLowerCase().includes("lrn")) {
      return NextResponse.json(
        { error: "Another student is already using this 12-digit LRN." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/enrollments/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update enrollment." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid enrollment ID." }, { status: 400 });
  }

  const lrnParam = new URL(request.url).searchParams.get("lrn") ?? "";
  await restoreEnrollmentsIfEmpty();
  const existing =
    (lrnParam ? getEnrollmentByLrn(lrnParam) : null) ??
    getEnrollmentById(numericId);

  if (!existing) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  markLrnDeleted(existing.lrn);
  const deleted = deleteEnrollment(existing.id);
  if (!deleted) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  await deleteStudentFromDrive(existing);
  const syncSummary = await syncEnrollmentDriveAndSheets();

  return NextResponse.json({
    success: true,
    deletedLrn: existing.lrn,
    syncSummary,
  });
}
