import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getBatchSizeSetting,
  listEnrollments,
  setBatchSizeSetting,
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
    const tabs = buildSpreadsheetTabGroups(records, batchSize);
    const lastSync = getLastSyncState();
    return NextResponse.json({ tabs, lastSync, batchSize });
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
    const tabs = buildSpreadsheetTabGroups(listEnrollments(), batchSize);
    return NextResponse.json({ tabs, syncSummary, batchSize });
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
    const body = (await request.json()) as { batchSize?: number };
    const nextSize = setBatchSizeSetting(Number(body.batchSize ?? 60));
    const tabs = buildSpreadsheetTabGroups(listEnrollments(), nextSize);
    return NextResponse.json({ batchSize: nextSize, tabs });
  } catch {
    return NextResponse.json(
      { error: "Failed to update batch size." },
      { status: 400 }
    );
  }
}
