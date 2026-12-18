import { after, NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getGradeBatchSizesSetting,
  listEnrollments,
  updateEnrollment,
} from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import {
  getSchoolIdBatchFolder,
  markLrnUpdated,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
  syncEnrollmentDriveAndSheetsWithRetry,
  type SchoolIdFolderRename,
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

    const tabs = buildSpreadsheetTabGroups(
      listEnrollments(),
      getGradeBatchSizesSetting()
    );
    const target = tabs.find((t) => t.tabName === tabName);
    if (!target) {
      return NextResponse.json(
        { error: `Tab "${tabName}" not found.` },
        { status: 404 }
      );
    }

    const firstStudent = target.students[0];
    const oldFolderName = firstStudent
      ? getSchoolIdBatchFolder(tabName, firstStudent)
      : "";

    let updatedFirstStudent = firstStudent;
    for (const student of target.students) {
      const updated = updateEnrollment(student.id, {
        section: sectionName,
        room_number: roomNumber,
      });
      markLrnUpdated(student.lrn);
      if (updated && student.id === firstStudent?.id) {
        updatedFirstStudent = updated;
      }
    }

    const schoolIdRenames: SchoolIdFolderRename[] = [];
    if (firstStudent && updatedFirstStudent) {
      const newFolderName = getSchoolIdBatchFolder(tabName, updatedFirstStudent);
      if (oldFolderName && newFolderName && oldFolderName !== newFolderName) {
        schoolIdRenames.push({
          gradeLevel: updatedFirstStudent.grade_level,
          oldName: oldFolderName,
          newName: newFolderName,
        });
      }
    }

    let syncSummary = null;
    try {
      syncSummary = await syncEnrollmentDriveAndSheets({
        skipRosterDocx: true,
        schoolIdRenames,
      });
    } catch (err) {
      console.error("Sync after assign-section failed:", err);
      syncSummary = await syncEnrollmentDriveAndSheetsWithRetry(
        { skipRosterDocx: true },
        2
      );
    }

    // Also update the Batch Rosters .docx in Google Drive in the background
    after(async () => {
      await syncEnrollmentDriveAndSheetsWithRetry(
        { skipRosterDocx: false },
        2
      );
    });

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
