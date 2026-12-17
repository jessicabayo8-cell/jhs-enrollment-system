import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createPhotoSessionToken } from "@/lib/auth";
import { upsertPhotoSession } from "@/lib/db";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      studentName?: string;
      lrn?: string;
      gradeLevel?: string;
      sex?: string;
    };

    const sessionId = crypto.randomUUID();
    const studentName =
      String(body.studentName || "").trim().toUpperCase() ||
      "NEW ENROLLEE (UNSPECIFIED NAME)";
    const lrn = String(body.lrn || "").replace(/\D/g, "");
    const gradeLevel = String(body.gradeLevel || "").trim();
    const sex = String(body.sex || "").trim();

    const { token, expiresAt } = createPhotoSessionToken(
      {
        sessionId,
        studentName,
        lrn,
        gradeLevel,
        sex,
      },
      60
    );

    upsertPhotoSession(
      sessionId,
      JSON.stringify({ studentName, lrn, gradeLevel, sex }),
      ""
    );

    return NextResponse.json({
      ok: true,
      sessionId,
      token,
      expiresAt,
    });
  } catch (error) {
    console.error("POST /api/photo-session error:", error);
    return NextResponse.json(
      { error: "Failed to create mobile photo capture session." },
      { status: 500 }
    );
  }
}
