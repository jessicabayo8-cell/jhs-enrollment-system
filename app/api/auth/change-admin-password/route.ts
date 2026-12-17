import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, setAdminPasswordByDeveloper } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.role !== "developer") {
    return NextResponse.json(
      {
        error:
          "Forbidden: Only the System Developer (Super Admin) can change the Admin password.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as { newPassword?: string };
    const newPassword = String(body.newPassword ?? "");

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "New Admin password must be at least 6 characters." },
        { status: 400 }
      );
    }

    await setAdminPasswordByDeveloper(newPassword);
    return NextResponse.json({
      success: true,
      message: "Admin password has been updated by System Developer.",
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to update Admin password." },
      { status: 500 }
    );
  }
}
