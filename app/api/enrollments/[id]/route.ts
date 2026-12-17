import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  deleteEnrollment,
  getEnrollmentById,
  updateEnrollment,
} from "@/lib/db";
import {
  deleteStudentFromDrive,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
} from "@/lib/googleSync";
import type { EnrollmentFormPayload, EnrollmentStatus } from "@/lib/types";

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
      EnrollmentFormPayload & { status: EnrollmentStatus }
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

    try {
      await syncEnrollmentDriveAndSheets();
    } catch (syncErr) {
      console.error("Auto-sync after PATCH failed:", syncErr);
    }

    return NextResponse.json({ enrollment: getEnrollmentById(numericId) ?? updated });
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
  const existing = getEnrollmentById(numericId);
  if (!existing) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  const deleted = deleteEnrollment(numericId);
  if (!deleted) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  try {
    await deleteStudentFromDrive(existing);
    await syncEnrollmentDriveAndSheets();
  } catch (syncErr) {
    console.error("Auto-sync after DELETE failed:", syncErr);
  }

  return NextResponse.json({ success: true });
}
