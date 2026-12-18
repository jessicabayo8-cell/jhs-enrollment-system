import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getBatchSizeSetting, listEnrollments } from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import { generateBatchRosterDocx } from "@/lib/docxGenerators";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const tabName = searchParams.get("tab");

  if (!tabName) {
    return NextResponse.json(
      { error: "Missing ?tab= query parameter." },
      { status: 400 }
    );
  }

  const tabs = buildSpreadsheetTabGroups(listEnrollments(), getBatchSizeSetting());
  const target = tabs.find((t) => t.tabName === tabName);
  if (!target) {
    return NextResponse.json(
      { error: `Tab "${tabName}" not found.` },
      { status: 404 }
    );
  }

  const buffer = await generateBatchRosterDocx(target);
  const filename = `${tabName.replace(/[^a-zA-Z0-9_-]/g, "_")}_Roster.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
