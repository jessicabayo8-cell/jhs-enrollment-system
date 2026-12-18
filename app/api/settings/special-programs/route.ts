import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  fetchSpecialProgramsUnlocked,
  updateSpecialProgramsUnlocked,
} from "@/lib/specialPrograms";

export async function GET() {
  await connection();
  const unlocked = await fetchSpecialProgramsUnlocked();
  return NextResponse.json({ unlocked });
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { unlocked?: boolean };
    const unlocked = await updateSpecialProgramsUnlocked(Boolean(body.unlocked));
    return NextResponse.json({ ok: true, unlocked });
  } catch {
    return NextResponse.json(
      { error: "Failed to update Balik-Aral / OHSP lock setting." },
      { status: 400 }
    );
  }
}
