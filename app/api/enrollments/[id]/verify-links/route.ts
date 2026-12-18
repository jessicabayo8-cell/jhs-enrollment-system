import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { createDocVerifyToken, getAdminSession } from "@/lib/auth";
import {
  getEnrollmentById,
  getEnrollmentByLrn,
  getEnrollmentByTicketCode,
} from "@/lib/db";
import { restoreEnrollmentsIfEmpty } from "@/lib/googleSync";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid ID." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const lrnParam = searchParams.get("lrn") ?? "";
  const ticketParam = searchParams.get("ticket") ?? "";

  const findRecord = () =>
    (ticketParam ? getEnrollmentByTicketCode(ticketParam) : null) ??
    (lrnParam ? getEnrollmentByLrn(lrnParam) : null) ??
    getEnrollmentById(numericId);

  let record = findRecord();
  if (!record) {
    await restoreEnrollmentsIfEmpty(true);
    record = findRecord();
  }
  if (!record) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const origin = new URL(request.url).origin;
  const parentIssued = createDocVerifyToken(
    record.id,
    record.ticket_code,
    "parent",
    15
  );
  const registrarIssued = createDocVerifyToken(
    record.id,
    record.ticket_code,
    "registrar",
    15
  );

  return NextResponse.json({
    parentVerifyUrl: `${origin}/verify-docs?token=${encodeURIComponent(
      parentIssued.token
    )}`,
    parentPin: parentIssued.pin,
    registrarVerifyUrl: `${origin}/verify-docs?token=${encodeURIComponent(
      registrarIssued.token
    )}`,
    registrarPin: registrarIssued.pin,
    expiresInMinutes: 15,
  });
}
