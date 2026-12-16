import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getEnrollmentStats } from "@/lib/db";
import { restoreEnrollmentsIfEmpty } from "@/lib/googleSync";

export async function GET() {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await restoreEnrollmentsIfEmpty();
  try {
    const stats = getEnrollmentStats();
    return NextResponse.json({ stats });
  } catch (error) {
    console.error("GET /api/stats error:", error);
    return NextResponse.json(
      { error: "Failed to load enrollment statistics." },
      { status: 500 }
    );
  }
}
