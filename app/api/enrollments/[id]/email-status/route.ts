import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getEnrollmentById, getEnrollmentByTicketCode } from "@/lib/db";
import { restoreEnrollmentsIfEmpty } from "@/lib/googleSync";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
  let record =
    (ticket ? getEnrollmentByTicketCode(ticket) : null) ??
    getEnrollmentById(numericId);
  if (!record) {
    await restoreEnrollmentsIfEmpty(true);
    record =
      (ticket ? getEnrollmentByTicketCode(ticket) : null) ??
      getEnrollmentById(numericId);
  }
  if (!record) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await getAdminSession();
  if (!session && ticket !== record.ticket_code) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    email_status: record.email_status,
    status: record.status,
  });
}
