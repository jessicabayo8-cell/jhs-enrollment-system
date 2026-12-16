import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { verifyQrToken } from "@/lib/auth";

export async function GET(request: NextRequest) {
  await connection();
  const token = new URL(request.url).searchParams.get("token") ?? undefined;
  const result = verifyQrToken(token);

  if (!result.valid) {
    return NextResponse.json(result, {
      status: result.reason === "expired" ? 410 : 400,
    });
  }

  return NextResponse.json(result);
}
