import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { listEnrollments } from "@/lib/db";
import {
  compareStudentsAlphabetically,
  enrollmentToKeyPopRow,
  KEYPOP_SPREADSHEET_HEADERS,
} from "@/lib/grouping";
import { restoreEnrollmentsIfEmpty } from "@/lib/googleSync";

function escapeCsv(val: string): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: NextRequest) {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await restoreEnrollmentsIfEmpty(true);

  const { searchParams } = new URL(request.url);
  const grade = (searchParams.get("grade") ?? "All").trim();

  const allRecords = listEnrollments();
  const filtered =
    grade === "Grade 7" ||
    grade === "Grade 8" ||
    grade === "Grade 9" ||
    grade === "Grade 10"
      ? allRecords.filter((r) => r.grade_level === grade)
      : allRecords;

  const sorted = [...filtered].sort((a, b) => {
    if (a.grade_level !== b.grade_level) {
      return a.grade_level.localeCompare(b.grade_level, "en", {
        numeric: true,
      });
    }
    return compareStudentsAlphabetically(a, b);
  });

  const rows = [
    Array.from(KEYPOP_SPREADSHEET_HEADERS),
    ...sorted.map(enrollmentToKeyPopRow),
  ];
  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");

  const safeGrade =
    grade === "All" ? "All_Grades_7_to_10" : grade.replace(/\s+/g, "_");
  const filename = `${safeGrade}_KeyPop_ScanMo.csv`;

  return new NextResponse("\uFEFF" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
