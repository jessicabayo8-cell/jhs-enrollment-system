import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  deleteEnrollment,
  getEnrollmentById,
  updateEnrollment,
} from "@/lib/db";
import { syncEnrollmentDriveAndSheets } from "@/lib/googleSync";
import type { EnrollmentStatus } from "@/lib/types";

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

    const body = (await request.json()) as Partial<{
      status: EnrollmentStatus;
      missing_psa: boolean;
      missing_sf10: boolean;
      promised_submission_date: string;
    }>;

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

  const deleted = deleteEnrollment(numericId);
  if (!deleted) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  try {
    await syncEnrollmentDriveAndSheets();
  } catch (syncErr) {
    console.error("Auto-sync after DELETE failed:", syncErr);
  }

  return NextResponse.json({ success: true });
}
