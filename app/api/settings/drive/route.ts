import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getAppSetting, setAppSetting } from "@/lib/db";

export async function GET() {
  await connection();
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const appsScriptUrl =
    process.env.GOOGLE_APPS_SCRIPT_URL || getAppSetting("apps_script_url");
  return NextResponse.json({ appsScriptUrl });
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { appsScriptUrl?: string };
    const url = String(body.appsScriptUrl ?? "").trim();

    if (
      url &&
      !url.startsWith("https://script.google.com/")
    ) {
      return NextResponse.json(
        {
          error:
            "Please enter a valid Google Apps Script Web App URL (starts with https://script.google.com/).",
        },
        { status: 400 }
      );
    }

    setAppSetting("apps_script_url", url);
    return NextResponse.json({ appsScriptUrl: url });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }
}
