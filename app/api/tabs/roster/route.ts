import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getGradeBatchSizesSetting, listEnrollments } from "@/lib/db";
import { buildSpreadsheetTabGroups } from "@/lib/grouping";
import { generateBatchRosterDocx } from "@/lib/docxGenerators";
import { restoreEnrollmentsIfEmpty } from "@/lib/googleSync";

export async function GET(request: NextRequest) {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const tabName = searchParams.get("tab");
  const hintSection = (searchParams.get("section") ?? "").trim();
  const hintRoom = (searchParams.get("room") ?? "").trim();

  if (!tabName) {
    return NextResponse.json(
      { error: "Missing ?tab= query parameter." },
      { status: 400 }
    );
  }

  await restoreEnrollmentsIfEmpty(true);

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

  // Ensure the downloaded .docx reflects the assigned section/room even if Drive propagation is still in flight
  const hasHintSection =
    Boolean(hintSection) && hintSection.toLowerCase() !== "to be assigned";
  const hasHintRoom =
    Boolean(hintRoom) && hintRoom.toLowerCase() !== "to be assigned";
  if (hasHintSection || hasHintRoom) {
    target.students = target.students.map((s) => ({
      ...s,
      section:
        hasHintSection && (!s.section || s.section === "To Be Assigned")
          ? hintSection
          : s.section,
      room_number:
        hasHintRoom && (!s.room_number || s.room_number === "To Be Assigned")
          ? hintRoom
          : s.room_number,
    }));
  }

  const buffer = await generateBatchRosterDocx(target);
  const filename = `${tabName.replace(/[^a-zA-Z0-9_-]/g, "_")}_Roster.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
