import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { listEnrollments, updateEnrollment } from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import {
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
} from "@/lib/googleSync";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await restoreEnrollmentsIfEmpty();
    const body = (await request.json()) as {
      tabName?: string;
      sectionName?: string;
      roomNumber?: string;
    };

    const tabName = String(body.tabName ?? "").trim();
    const sectionName = String(body.sectionName ?? "").trim() || "To Be Assigned";
    const roomNumber = String(body.roomNumber ?? "").trim() || "To Be Assigned";

    if (!tabName) {
      return NextResponse.json(
        { error: "Batch tab name is required." },
        { status: 400 }
      );
    }

    const tabs = buildSpreadsheetTabGroups(listEnrollments());
    const target = tabs.find((t) => t.tabName === tabName);
    if (!target) {
      return NextResponse.json(
        { error: `Tab "${tabName}" not found.` },
        { status: 404 }
      );
    }

    for (const student of target.students) {
      updateEnrollment(student.id, {
        section: sectionName,
        room_number: roomNumber,
      });
    }

    let syncSummary = null;
    try {
      syncSummary = await syncEnrollmentDriveAndSheets();
    } catch (err) {
      console.error("Sync after assign-section failed:", err);
    }

    return NextResponse.json({
      success: true,
      updatedCount: target.students.length,
      sectionName,
      roomNumber,
      syncSummary,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to assign section." },
      { status: 500 }
    );
  }
}
