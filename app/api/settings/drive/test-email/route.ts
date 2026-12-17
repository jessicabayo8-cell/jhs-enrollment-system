import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getAppSetting } from "@/lib/db";

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { to?: string };
    const to = String(body.to ?? "").trim();
    if (!to || !to.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid recipient email address." },
        { status: 400 }
      );
    }

    const appsScriptUrl = (
      process.env.GOOGLE_APPS_SCRIPT_URL ||
      getAppSetting("apps_script_url") ||
      ""
    ).trim();

    if (!appsScriptUrl) {
      return NextResponse.json(
        {
          error:
            "Google Apps Script URL is not configured yet. Save your Web App URL first.",
        },
        { status: 400 }
      );
    }

    const res = await fetch(appsScriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_email",
        to,
        subject: "JHS Enrollment System — Email Test Successful",
        htmlBody:
          "<p>This is a test email from your <strong>Junior High School Enrollment System</strong>. Automatic parent/student ticket emails are working!</p>",
      }),
      redirect: "follow",
    });

    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!json.ok) {
      return NextResponse.json(
        {
          error:
            json.error ||
            "Apps Script failed to send email. Make sure you ran authorizeAllPermissions() in script.google.com.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, sentTo: to });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Test email failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
