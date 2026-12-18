import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getBatchSizeSetting,
  getGradeBatchSizesSetting,
  listEnrollments,
  setGradeBatchSizeSetting,
} from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import {
  getLastSyncState,
  restoreEnrollmentsIfEmpty,
  syncEnrollmentDriveAndSheets,
} from "@/lib/googleSync";

export async function GET() {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await restoreEnrollmentsIfEmpty();
    const records = listEnrollments();
    const batchSize = getBatchSizeSetting();
    const gradeBatchSizes = getGradeBatchSizesSetting();
    const tabs = buildSpreadsheetTabGroups(records, gradeBatchSizes);
    const lastSync = getLastSyncState();
    return NextResponse.json({ tabs, lastSync, batchSize, gradeBatchSizes });
  } catch (error) {
    console.error("GET /api/tabs error:", error);
    return NextResponse.json(
      { error: "Failed to load spreadsheet tabs." },
      { status: 500 }
    );
  }
}

export async function POST() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const syncSummary = await syncEnrollmentDriveAndSheets();
    const batchSize = getBatchSizeSetting();
    const gradeBatchSizes = getGradeBatchSizesSetting();
    const tabs = buildSpreadsheetTabGroups(listEnrollments(), gradeBatchSizes);
    return NextResponse.json({ tabs, syncSummary, batchSize, gradeBatchSizes });
  } catch (error) {
    console.error("POST /api/tabs error:", error);
    const msg = error instanceof Error ? error.message : "Sync failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = (await request.json()) as {
      batchSize?: number;
      grade?: "All" | "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10";
    };
    const grade =
      body.grade === "Grade 7" ||
      body.grade === "Grade 8" ||
      body.grade === "Grade 9" ||
      body.grade === "Grade 10"
        ? body.grade
        : "All";
    const gradeBatchSizes = setGradeBatchSizeSetting(
      grade,
      Number(body.batchSize ?? 60)
    );
    const nextSize = getBatchSizeSetting();
    const tabs = buildSpreadsheetTabGroups(listEnrollments(), gradeBatchSizes);
    return NextResponse.json({ batchSize: nextSize, gradeBatchSizes, tabs });
  } catch {
    return NextResponse.json(
      { error: "Failed to update batch size." },
      { status: 400 }
    );
  }
}
