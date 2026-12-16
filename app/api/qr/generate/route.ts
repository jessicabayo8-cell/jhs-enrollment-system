import { NextRequest, NextResponse } from "next/server";
import { createQrToken, getAdminSession } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      lrn?: string;
      last_name?: string;
      first_name?: string;
      grade_level?: string;
      student_type?: string;
      origin_school_type?: string;
      expiresInMinutes?: number;
    };

    const mins = Number(body.expiresInMinutes ?? 20);
    if (!Number.isFinite(mins) || mins < 1 || mins > 1440) {
      return NextResponse.json(
        { error: "Expiration minutes must be between 1 and 1440." },
        { status: 400 }
      );
    }

    const { token, expiresAt } = createQrToken(
      {
        lrn: body.lrn ? String(body.lrn).replace(/\D/g, "") : undefined,
        last_name: body.last_name
          ? String(body.last_name).trim().toUpperCase()
          : undefined,
        first_name: body.first_name
          ? String(body.first_name).trim().toUpperCase()
          : undefined,
        grade_level: body.grade_level || undefined,
        student_type: body.student_type || undefined,
        origin_school_type: body.origin_school_type || undefined,
      },
      mins
    );

    return NextResponse.json({
      token,
      expiresAt,
      expiresInMinutes: Math.round(mins),
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to generate expiring QR token." },
      { status: 400 }
    );
  }
}
