import { after, NextRequest, NextResponse } from "next/server";
import { verifyPhotoSessionToken } from "@/lib/auth";
import { getAppSetting, getPhotoSession, upsertPhotoSession } from "@/lib/db";

function getAppsScriptUrl(): string {
  return (
    process.env.GOOGLE_APPS_SCRIPT_URL || getAppSetting("apps_script_url") || ""
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanId) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const infoToken = request.nextUrl.searchParams.get("info") || undefined;
  const skipCloud = request.nextUrl.searchParams.get("fast") === "1";
  const sinceVer = request.nextUrl.searchParams.get("since") || "";
  let studentInfo: {
    studentName?: string;
    lrn?: string;
    gradeLevel?: string;
    sex?: string;
  } | null = null;

  if (infoToken) {
    const verified = verifyPhotoSessionToken(infoToken);
    if (!verified.valid) {
      return NextResponse.json({ error: verified.message }, { status: 401 });
    }
    if (verified.data.sessionId !== cleanId) {
      return NextResponse.json(
        { error: "Photo session mismatch." },
        { status: 403 }
      );
    }
    studentInfo = {
      studentName: verified.data.studentName,
      lrn: verified.data.lrn,
      gradeLevel: verified.data.gradeLevel,
      sex: verified.data.sex,
    };
  }

  const local = getPhotoSession(cleanId);
  let idPhoto = local?.id_photo || "";
  let photoVersion = local?.photo_version || "";

  if (!studentInfo && local?.student_info) {
    try {
      studentInfo = JSON.parse(local.student_info);
    } catch {
      studentInfo = null;
    }
  }

  if (!skipCloud) {
    const appsScriptUrl = getAppsScriptUrl();
    if (appsScriptUrl) {
      try {
        const res = await fetch(
          `${appsScriptUrl}?action=get_photo_session&sessionId=${encodeURIComponent(cleanId)}&since=${encodeURIComponent(sinceVer || photoVersion)}`,
          { method: "GET", redirect: "follow" }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            unchanged?: boolean;
            id_photo?: string;
            photoVersion?: string;
          };
          if (data.ok && !data.unchanged && data.id_photo) {
            const cloudVer = data.photoVersion || "";
            if (!photoVersion || !cloudVer || cloudVer >= photoVersion) {
              idPhoto = data.id_photo;
              photoVersion = cloudVer || photoVersion;
              upsertPhotoSession(
                cleanId,
                studentInfo ? JSON.stringify(studentInfo) : "{}",
                idPhoto,
                photoVersion
              );
            }
          }
        }
      } catch {
        // Gracefully ignore if Apps Script doesn't have get_photo_session yet
      }
    }
  }

  if (sinceVer && photoVersion && sinceVer === photoVersion) {
    return NextResponse.json({
      ok: true,
      sessionId: cleanId,
      unchanged: true,
      photoVersion,
      hasPhoto: Boolean(idPhoto),
    });
  }

  return NextResponse.json({
    ok: true,
    sessionId: cleanId,
    studentInfo,
    hasPhoto: Boolean(idPhoto),
    id_photo: idPhoto,
    photoVersion,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanId) {
      return NextResponse.json(
        { error: "Invalid session ID." },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      token?: string;
      id_photo?: string;
    };

    const verified = verifyPhotoSessionToken(body.token);
    if (!verified.valid) {
      return NextResponse.json({ error: verified.message }, { status: 401 });
    }
    if (verified.data.sessionId !== cleanId) {
      return NextResponse.json(
        { error: "Photo session mismatch." },
        { status: 403 }
      );
    }

    if (!body.id_photo || !String(body.id_photo).startsWith("data:image/")) {
      return NextResponse.json(
        { error: "Valid cropped School ID photo is required." },
        { status: 400 }
      );
    }

    const studentInfoJson = JSON.stringify({
      studentName: verified.data.studentName,
      lrn: verified.data.lrn,
      gradeLevel: verified.data.gradeLevel,
      sex: verified.data.sex,
    });

    const photoVersion = String(Date.now());
    upsertPhotoSession(cleanId, studentInfoJson, body.id_photo, photoVersion);

    const appsScriptUrl = getAppsScriptUrl();
    if (appsScriptUrl) {
      const photoPayload = body.id_photo;
      after(async () => {
        try {
          await fetch(appsScriptUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_photo_session",
              sessionId: cleanId,
              id_photo: photoPayload,
              photoVersion,
            }),
            redirect: "follow",
          });
        } catch {
          // Non-fatal if Apps Script not updated yet
        }
      });
    }

    return NextResponse.json({ ok: true, photoVersion });
  } catch (error) {
    console.error("POST /api/photo-session/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to sync photo to enrollment form." },
      { status: 500 }
    );
  }
}
