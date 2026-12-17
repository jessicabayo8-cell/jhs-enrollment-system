import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { createDocVerifyToken, getAdminSession } from "@/lib/auth";
import { getEnrollmentById } from "@/lib/db";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Invalid ID." }, { status: 400 });
  }

  const record = getEnrollmentById(numericId);
  if (!record) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const session = await getAdminSession();
  const ticketParam = new URL(request.url).searchParams.get("ticket");
  if (!session && ticketParam !== record.ticket_code) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = new URL(request.url).origin;
  const parentToken = createDocVerifyToken(
    record.id,
    record.ticket_code,
    "parent"
  );
  const registrarToken = createDocVerifyToken(
    record.id,
    record.ticket_code,
    "registrar"
  );

  return NextResponse.json({
    parentVerifyUrl: `${origin}/verify-docs?token=${encodeURIComponent(
      parentToken
    )}`,
    registrarVerifyUrl: `${origin}/verify-docs?token=${encodeURIComponent(
      registrarToken
    )}`,
  });
}
