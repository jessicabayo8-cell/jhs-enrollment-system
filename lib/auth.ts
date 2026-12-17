import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "jhs_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function getSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    "jhs-enrollment-dev-session-secret-change-in-prod"
  );
}

export function getConfiguredAdminCredentials(): {
  username: string;
  email: string;
  password: string;
} {
  return {
    username: process.env.ADMIN_USERNAME || "admin",
    email: process.env.ADMIN_EMAIL || "admin@jhs-enrollment.edu.ph",
    password: process.env.ADMIN_PASSWORD || "admin123",
  };
}

export function verifyAdminCredentials(
  identifier: string,
  password: string
): boolean {
  const creds = getConfiguredAdminCredentials();
  const normalizedId = identifier.trim().toLowerCase();
  const matchesUser =
    normalizedId === creds.username.toLowerCase() ||
    normalizedId === creds.email.toLowerCase();

  if (!matchesUser) return false;

  const a = Buffer.from(password, "utf-8");
  const b = Buffer.from(creds.password, "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(username: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({ sub: username, role: "admin", exp }),
    "utf-8"
  ).toString("base64url");

  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { username: string; role: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf-8");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as { sub?: string; role?: string; exp?: number };
    if (!parsed.sub || !parsed.exp) return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return { username: parsed.sub, role: parsed.role || "admin" };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<{
  username: string;
  role: string;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export interface QrTokenPayload {
  lrn?: string;
  last_name?: string;
  first_name?: string;
  grade_level?: string;
  student_type?: string;
  origin_school_type?: string;
  exp: number;
}

export function createQrToken(
  data: Omit<QrTokenPayload, "exp">,
  expiresInMinutes: number
): { token: string; expiresAt: string } {
  const mins = Math.max(1, Math.min(1440, Math.round(expiresInMinutes || 20)));
  const exp = Math.floor(Date.now() / 1000) + mins * 60;
  const payloadObj: QrTokenPayload = { ...data, exp };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf-8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`qr:${payload}`)
    .digest("base64url");

  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyQrToken(token: string | undefined):
  | { valid: true; data: QrTokenPayload; expiresAt: string }
  | { valid: false; reason: "expired" | "invalid"; message: string } {
  if (!token || !token.includes(".")) {
    return {
      valid: false,
      reason: "invalid",
      message: "Invalid QR / Barcode link.",
    };
  }
  const [payload, sig] = token.split(".");
  if (!payload || !sig) {
    return {
      valid: false,
      reason: "invalid",
      message: "Invalid QR / Barcode link.",
    };
  }

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`qr:${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf-8");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return {
      valid: false,
      reason: "invalid",
      message: "Invalid or tampered QR / Barcode link.",
    };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as QrTokenPayload;
    if (!parsed.exp || Math.floor(Date.now() / 1000) > parsed.exp) {
      return {
        valid: false,
        reason: "expired",
        message:
          "This QR / Barcode link has expired. Please request a new one from the School Registrar.",
      };
    }
    return {
      valid: true,
      data: parsed,
      expiresAt: new Date(parsed.exp * 1000).toISOString(),
    };
  } catch {
    return {
      valid: false,
      reason: "invalid",
      message: "Malformed QR / Barcode link.",
    };
  }
}

export interface DocVerifyTokenPayload {
  enrollmentId: number;
  ticketCode: string;
  role: "parent" | "registrar";
  pin: string;
  exp: number;
}

export function createDocVerifyToken(
  enrollmentId: number,
  ticketCode: string,
  role: "parent" | "registrar",
  expiresInMinutes = 15
): { token: string; pin: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + expiresInMinutes * 60;
  const pin = String(crypto.randomInt(100000, 999999));
  const payloadObj: DocVerifyTokenPayload = {
    enrollmentId,
    ticketCode,
    role,
    pin,
    exp,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf-8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`docverify:${payload}`)
    .digest("base64url");
  return {
    token: `${payload}.${sig}`,
    pin,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyDocVerifyToken(
  token: string | undefined
):
  | { valid: true; data: DocVerifyTokenPayload }
  | { valid: false; message: string } {
  if (!token || !token.includes(".")) {
    return { valid: false, message: "Invalid verification link." };
  }
  const [payload, sig] = token.split(".");
  if (!payload || !sig) {
    return { valid: false, message: "Invalid verification link." };
  }

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`docverify:${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf-8");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, message: "Invalid or tampered verification link." };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as DocVerifyTokenPayload;
    if (!parsed.exp || Math.floor(Date.now() / 1000) > parsed.exp) {
      return { valid: false, message: "This verification link has expired." };
    }
    return { valid: true, data: parsed };
  } catch {
    return { valid: false, message: "Malformed verification link." };
  }
}
