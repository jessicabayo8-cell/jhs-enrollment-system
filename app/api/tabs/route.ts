import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { listEnrollments } from "@/lib/db";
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
    const tabs = buildSpreadsheetTabGroups(records);
    const lastSync = getLastSyncState();
    return NextResponse.json({ tabs, lastSync });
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
    const tabs = buildSpreadsheetTabGroups(listEnrollments());
    return NextResponse.json({ tabs, syncSummary });
  } catch (error) {
    console.error("POST /api/tabs error:", error);
    const msg = error instanceof Error ? error.message : "Sync failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
