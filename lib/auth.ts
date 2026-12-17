import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getAppSetting, setAppSetting } from "./db";

const ADMIN_COOKIE_NAME = "jhs_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const ADMIN_HASH_KEY = "admin_password_hash";
const ADMIN_SESSION_VER_KEY = "admin_session_version";

export { ADMIN_COOKIE_NAME };

export type UserRole = "admin" | "developer";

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

export function getConfiguredDeveloperCredentials(): {
  username: string;
  email: string;
  password: string;
} {
  return {
    username: process.env.DEV_USERNAME || "developer",
    email: process.env.DEV_EMAIL || "developer@jhs-enrollment.edu.ph",
    password: process.env.DEV_PASSWORD || "dev-super-2026",
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(":");
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function getAppsScriptUrlForAuth(): string {
  return (
    process.env.GOOGLE_APPS_SCRIPT_URL ||
    getAppSetting("apps_script_url") ||
    ""
  ).trim();
}

let cloudAuthCache: {
  adminPasswordHash: string;
  adminSessionVersion: string;
  fetchedAt: number;
} | null = null;

export async function syncCloudAdminAuth(forceRefresh = false): Promise<{
  adminPasswordHash: string;
  adminSessionVersion: string;
}> {
  const localHash = getAppSetting(ADMIN_HASH_KEY);
  const localVer = getAppSetting(ADMIN_SESSION_VER_KEY) || "v1";
  const url = getAppsScriptUrlForAuth();
  if (!url) {
    return { adminPasswordHash: localHash, adminSessionVersion: localVer };
  }

  if (
    !forceRefresh &&
    cloudAuthCache &&
    Date.now() - cloudAuthCache.fetchedAt < 10_000
  ) {
    return {
      adminPasswordHash: cloudAuthCache.adminPasswordHash || localHash,
      adminSessionVersion: cloudAuthCache.adminSessionVersion || localVer,
    };
  }

  try {
    const res = await fetch(`${url}?action=get_admin_auth`, {
      method: "GET",
      redirect: "follow",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      adminPasswordHash?: string;
      adminSessionVersion?: string;
    };
    if (data.ok) {
      const cloudHash = data.adminPasswordHash || "";
      const cloudVer = data.adminSessionVersion || "";
      if (cloudHash) setAppSetting(ADMIN_HASH_KEY, cloudHash);
      if (cloudVer) setAppSetting(ADMIN_SESSION_VER_KEY, cloudVer);
      cloudAuthCache = {
        adminPasswordHash: cloudHash,
        adminSessionVersion: cloudVer,
        fetchedAt: Date.now(),
      };
      return {
        adminPasswordHash: cloudHash || localHash,
        adminSessionVersion: cloudVer || localVer,
      };
    }
  } catch {
    // Fall back to local SQLite
  }
  return { adminPasswordHash: localHash, adminSessionVersion: localVer };
}

export function getAdminSessionVersion(): string {
  return getAppSetting(ADMIN_SESSION_VER_KEY) || "v1";
}

export async function setAdminPasswordByDeveloper(
  newPassword: string
): Promise<void> {
  const hashed = hashPassword(newPassword);
  setAppSetting(ADMIN_HASH_KEY, hashed);
  // Immediately invalidate all existing regular Admin sessions
  const newVer = crypto.randomBytes(8).toString("hex");
  setAppSetting(ADMIN_SESSION_VER_KEY, newVer);
  cloudAuthCache = {
    adminPasswordHash: hashed,
    adminSessionVersion: newVer,
    fetchedAt: Date.now(),
  };

  const url = getAppsScriptUrlForAuth();
  if (url) {
    try {
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_admin_auth",
          adminPasswordHash: hashed,
          adminSessionVersion: newVer,
        }),
        redirect: "follow",
      });
    } catch {
      // Local SQLite is already updated
    }
  }
}

export async function authenticateUser(
  identifier: string,
  password: string
): Promise<{ username: string; role: UserRole } | null> {
  const normalizedId = identifier.trim().toLowerCase();

  // 1. Check System Developer (Super Admin)
  const dev = getConfiguredDeveloperCredentials();
  if (
    normalizedId === dev.username.toLowerCase() ||
    normalizedId === dev.email.toLowerCase()
  ) {
    const a = Buffer.from(password, "utf-8");
    const b = Buffer.from(dev.password, "utf-8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { username: dev.username, role: "developer" };
    }
    return null;
  }

  // 2. Check regular Admin (syncs from cloud PropertiesService so Vercel containers stay in sync)
  const creds = getConfiguredAdminCredentials();
  if (
    normalizedId === creds.username.toLowerCase() ||
    normalizedId === creds.email.toLowerCase()
  ) {
    const { adminPasswordHash } = await syncCloudAdminAuth(true);
    if (adminPasswordHash) {
      return verifyPasswordHash(password, adminPasswordHash)
        ? { username: creds.username, role: "admin" }
        : null;
    }
    const a = Buffer.from(password, "utf-8");
    const b = Buffer.from(creds.password, "utf-8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { username: creds.username, role: "admin" };
    }
  }

  return null;
}

export async function verifyAdminCredentials(
  identifier: string,
  password: string
): Promise<boolean> {
  return (await authenticateUser(identifier, password)) !== null;
}

export function createSessionToken(
  username: string,
  role: UserRole = "admin"
): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const sv = role === "admin" ? getAdminSessionVersion() : undefined;
  const payload = Buffer.from(
    JSON.stringify({ sub: username, role, sv, exp }),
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
    ) as { sub?: string; role?: string; sv?: string; exp?: number };
    if (!parsed.sub || !parsed.exp) return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;

    const role = parsed.role || "admin";
    if (role === "admin") {
      const currentVer = getAdminSessionVersion();
      if ((parsed.sv || "v1") !== currentVer) {
        return null;
      }
    }

    return { username: parsed.sub, role };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<{
  username: string;
  role: string;
} | null> {
  await syncCloudAdminAuth(false);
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

export interface PhotoSessionPayload {
  sessionId: string;
  studentName: string;
  lrn?: string;
  gradeLevel?: string;
  sex?: string;
  exp: number;
}

export function createPhotoSessionToken(
  data: Omit<PhotoSessionPayload, "exp">,
  expiresInMinutes = 60
): { token: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + Math.round(expiresInMinutes * 60);
  const payloadObj: PhotoSessionPayload = { ...data, exp };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf-8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`photo:${payload}`)
    .digest("base64url");
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyPhotoSessionToken(
  token: string | undefined
):
  | { valid: true; data: PhotoSessionPayload }
  | { valid: false; message: string } {
  if (!token || !token.includes(".")) {
    return { valid: false, message: "Invalid photo capture link." };
  }
  const [payload, sig] = token.split(".");
  if (!payload || !sig) {
    return { valid: false, message: "Invalid photo capture link." };
  }

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(`photo:${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf-8");
  const expectedBuf = Buffer.from(expectedSig, "utf-8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, message: "Invalid or tampered photo capture link." };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as PhotoSessionPayload;
    if (!parsed.exp || Math.floor(Date.now() / 1000) > parsed.exp) {
      return {
        valid: false,
        message: "This photo capture link has expired. Please generate a new QR code from the form.",
      };
    }
    return { valid: true, data: parsed };
  } catch {
    return { valid: false, message: "Malformed photo capture link." };
  }
}
