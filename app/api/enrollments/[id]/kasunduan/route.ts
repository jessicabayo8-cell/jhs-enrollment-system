import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getEnrollmentById } from "@/lib/db";
import { generateKasunduanDocx } from "@/lib/docxGenerators";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json(
      { error: "Invalid enrollment ID." },
      { status: 400 }
    );
  }

  const record = getEnrollmentById(numericId);
  if (!record) {
    return NextResponse.json(
      { error: "Enrollment not found." },
      { status: 404 }
    );
  }

  const session = await getAdminSession();
  const ticketParam = new URL(_request.url).searchParams.get("ticket");
  if (!session && ticketParam !== record.ticket_code) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const buffer = await generateKasunduanDocx(record);
  const safeLast = record.last_name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const filename = `Kasunduan_${record.lrn}_${safeLast}.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
