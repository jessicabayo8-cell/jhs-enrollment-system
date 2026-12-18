import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  AttendanceStatus,
  EnrollmentFormPayload,
  EnrollmentRecord,
  EnrollmentStats,
  EnrollmentStatus,
  GradeLevel,
  OriginSchoolType,
  ParentIdType,
  PwdSnedType,
  RegistrationSource,
  SexOption,
  StudentType,
} from "./types";

const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL
    ? "/tmp/jhs-enrollment-data"
    : path.join(process.cwd(), "data"));
const DB_PATH = path.join(DATA_DIR, "enrollment.db");

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      last_name TEXT NOT NULL,
      first_name TEXT NOT NULL,
      middle_name TEXT NOT NULL DEFAULT '',
      extension TEXT NOT NULL DEFAULT '',
      sex TEXT NOT NULL,
      lrn TEXT NOT NULL UNIQUE,
      birthdate TEXT NOT NULL,
      house_number TEXT NOT NULL DEFAULT '',
      street TEXT NOT NULL DEFAULT '',
      barangay TEXT NOT NULL,
      city_address TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      guardian_contact TEXT NOT NULL,
      guardian_email TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      student_type TEXT NOT NULL,
      origin_school_type TEXT NOT NULL DEFAULT '',
      missing_psa INTEGER NOT NULL DEFAULT 0,
      missing_sf10 INTEGER NOT NULL DEFAULT 0,
      promised_submission_date TEXT NOT NULL DEFAULT '',
      id_photo TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      email_status TEXT NOT NULL DEFAULT 'Queued',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_enrollments_lrn ON enrollments(lrn);
    CREATE INDEX IF NOT EXISTS idx_enrollments_grade ON enrollments(grade_level);
    CREATE INDEX IF NOT EXISTS idx_enrollments_type ON enrollments(student_type);
    CREATE INDEX IF NOT EXISTS idx_enrollments_status ON enrollments(status);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );
  `);

  // Safe schema migrations for Drive & Spreadsheet Tab columns
  const cols = db
    .prepare(`PRAGMA table_info(enrollments)`)
    .all()
    .map((c) => String(c.name));

  const migrations: Array<[string, string]> = [
    ["drive_photo_id", "TEXT NOT NULL DEFAULT ''"],
    ["drive_photo_url", "TEXT NOT NULL DEFAULT ''"],
    ["drive_folder_id", "TEXT NOT NULL DEFAULT ''"],
    ["assigned_tab", "TEXT NOT NULL DEFAULT ''"],
    ["section", "TEXT NOT NULL DEFAULT 'To Be Assigned'"],
    ["room_number", "TEXT NOT NULL DEFAULT 'To Be Assigned'"],
    ["school_year", "TEXT NOT NULL DEFAULT 'SY 2027-2028'"],
    ["missing_sf9", "INTEGER NOT NULL DEFAULT 0"],
    ["missing_good_moral", "INTEGER NOT NULL DEFAULT 0"],
    ["origin_school_name", "TEXT NOT NULL DEFAULT ''"],
    ["pwd_sned", "TEXT NOT NULL DEFAULT 'None'"],
    ["general_average", "TEXT NOT NULL DEFAULT ''"],
    ["registration_source", "TEXT NOT NULL DEFAULT 'Direct / Walk-In'"],
    ["scheduled_visit_date", "TEXT NOT NULL DEFAULT ''"],
    ["attendance_status", "TEXT NOT NULL DEFAULT 'Pending Schedule'"],
    ["parent_id_type", "TEXT NOT NULL DEFAULT ''"],
    ["parent_id_front", "TEXT NOT NULL DEFAULT ''"],
    ["parent_id_back", "TEXT NOT NULL DEFAULT ''"],
    ["psa_page1", "TEXT NOT NULL DEFAULT ''"],
    ["psa_page2", "TEXT NOT NULL DEFAULT ''"],
    ["privacy_accepted", "INTEGER NOT NULL DEFAULT 0"],
  ];

  for (const [colName, colDef] of migrations) {
    if (!cols.includes(colName)) {
      db.exec(`ALTER TABLE enrollments ADD COLUMN ${colName} ${colDef}`);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS photo_sessions (
      session_id TEXT PRIMARY KEY,
      student_info TEXT NOT NULL DEFAULT '{}',
      id_photo TEXT NOT NULL DEFAULT '',
      photo_version TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const psCols = (
    db.prepare(`PRAGMA table_info(photo_sessions)`).all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!psCols.includes("photo_version")) {
    db.exec(`ALTER TABLE photo_sessions ADD COLUMN photo_version TEXT NOT NULL DEFAULT ''`);
  }

  dbInstance = db;
  return db;
}

function mapRow(row: Record<string, unknown>): EnrollmentRecord {
  const rawStatus = String(row.status || "Pending");
  const normalizedStatus: EnrollmentStatus =
    rawStatus === "Verified"
      ? "Enrolled"
      : rawStatus === "Temporarily Enrolled" ||
        rawStatus === "Enrolled" ||
        rawStatus === "Pending"
      ? (rawStatus as EnrollmentStatus)
      : "Pending";

  return {
    id: Number(row.id),
    ticket_code: String(row.ticket_code),
    last_name: String(row.last_name),
    first_name: String(row.first_name),
    middle_name: String(row.middle_name ?? ""),
    extension: String(row.extension ?? ""),
    sex: String(row.sex) as SexOption,
    lrn: String(row.lrn),
    birthdate: String(row.birthdate),
    house_number: String(row.house_number ?? ""),
    street: String(row.street ?? ""),
    barangay: String(row.barangay),
    city_address: String(row.city_address),
    guardian_name: String(row.guardian_name),
    guardian_contact: String(row.guardian_contact),
    guardian_email: String(row.guardian_email),
    grade_level: String(row.grade_level) as GradeLevel,
    student_type: String(row.student_type) as StudentType,
    origin_school_type: String(row.origin_school_type ?? "") as OriginSchoolType | "",
    origin_school_name: String(row.origin_school_name ?? ""),
    pwd_sned: (String(row.pwd_sned || "None") as PwdSnedType),
    general_average: String(row.general_average ?? ""),
    missing_psa: Boolean(row.missing_psa),
    missing_sf9: Boolean(row.missing_sf9 || row.missing_sf10),
    missing_good_moral: Boolean(row.missing_good_moral),
    promised_submission_date: String(row.promised_submission_date ?? ""),
    id_photo: String(row.id_photo ?? ""),
    drive_photo_id: String(row.drive_photo_id ?? ""),
    drive_photo_url: String(row.drive_photo_url ?? ""),
    drive_folder_id: String(row.drive_folder_id ?? ""),
    assigned_tab: String(row.assigned_tab ?? ""),
    section: String(row.section || "To Be Assigned"),
    room_number: String(row.room_number || "To Be Assigned"),
    school_year: String(row.school_year ?? "SY 2027-2028"),
    registration_source: (String(row.registration_source || "Direct / Walk-In") as RegistrationSource),
    scheduled_visit_date: String(row.scheduled_visit_date ?? ""),
    attendance_status: (String(row.attendance_status || "Pending Schedule") as AttendanceStatus),
    parent_id_type: (String(row.parent_id_type ?? "") as ParentIdType | ""),
    parent_id_front: String(row.parent_id_front ?? ""),
    parent_id_back: String(row.parent_id_back ?? ""),
    psa_page1: String(row.psa_page1 ?? ""),
    psa_page2: String(row.psa_page2 ?? ""),
    privacy_accepted: Boolean(row.privacy_accepted),
    status: normalizedStatus,
    email_status: String(row.email_status ?? "Queued"),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function generateTicketCode(): string {
  const year = new Date().getFullYear();
  const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `JHS-${year}-${randomPart}`;
}

export function createEnrollment(
  payload: EnrollmentFormPayload & {
    ticket_code?: string;
    status?: EnrollmentStatus;
  },
  emailStatus = "Queued"
): EnrollmentRecord {
  const db = getDb();
  const ticketCode = payload.ticket_code?.trim() || generateTicketCode();
  const hasMissingDocs = Boolean(
    payload.missing_psa || payload.missing_sf9 || payload.missing_good_moral
  );
  const initialStatus: EnrollmentStatus =
    payload.status ??
    (payload.registration_source === "Official FB Post Link" ||
    payload.student_type === "Open High School Program (OHSP)"
      ? "Pending"
      : hasMissingDocs
      ? "Temporarily Enrolled"
      : "Enrolled");

  const stmt = db.prepare(`
    INSERT INTO enrollments (
      ticket_code, last_name, first_name, middle_name, extension, sex, lrn,
      birthdate, house_number, street, barangay, city_address,
      guardian_name, guardian_contact, guardian_email,
      grade_level, student_type, origin_school_type, origin_school_name, pwd_sned, general_average,
      missing_psa, missing_sf9, missing_good_moral, promised_submission_date,
      id_photo, registration_source, parent_id_type, parent_id_front, parent_id_back, psa_page1, psa_page2, privacy_accepted,
      status, email_status
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?
    )
  `);

  const result = stmt.run(
    ticketCode,
    payload.last_name.trim().toUpperCase(),
    payload.first_name.trim().toUpperCase(),
    payload.middle_name.trim().toUpperCase(),
    payload.extension.trim().toUpperCase(),
    payload.sex,
    payload.lrn.trim(),
    payload.birthdate,
    payload.house_number.trim(),
    payload.street.trim(),
    payload.barangay.trim(),
    payload.city_address.trim(),
    payload.guardian_name.trim().toUpperCase(),
    payload.guardian_contact.trim(),
    payload.guardian_email.trim().toLowerCase(),
    payload.grade_level,
    payload.student_type,
    payload.origin_school_type || "",
    payload.origin_school_name.trim().toUpperCase(),
    payload.pwd_sned || "None",
    payload.general_average.trim(),
    payload.missing_psa ? 1 : 0,
    payload.missing_sf9 ? 1 : 0,
    payload.missing_good_moral ? 1 : 0,
    payload.promised_submission_date || "",
    payload.id_photo || "",
    payload.registration_source || "Direct / Walk-In",
    payload.parent_id_type || "",
    payload.parent_id_front || "",
    payload.parent_id_back || "",
    payload.psa_page1 || "",
    payload.psa_page2 || "",
    payload.privacy_accepted ? 1 : 0,
    initialStatus,
    emailStatus
  );

  const created = getEnrollmentById(Number(result.lastInsertRowid));
  if (!created) {
    throw new Error("Failed to retrieve created enrollment record.");
  }
  return created;
}

export function listEnrollments(filters?: {
  search?: string;
  gradeLevel?: string;
  studentType?: string;
  status?: string;
  missingDocsOnly?: boolean;
}): EnrollmentRecord[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(
      `(last_name LIKE ? OR first_name LIKE ? OR lrn LIKE ? OR ticket_code LIKE ? OR guardian_name LIKE ?)`
    );
    params.push(q, q, q, q, q);
  }
  if (filters?.gradeLevel && filters.gradeLevel !== "All") {
    clauses.push(`grade_level = ?`);
    params.push(filters.gradeLevel);
  }
  if (filters?.studentType && filters.studentType !== "All") {
    clauses.push(`student_type = ?`);
    params.push(filters.studentType);
  }
  if (filters?.status && filters.status !== "All") {
    clauses.push(`status = ?`);
    params.push(filters.status);
  }
  if (filters?.missingDocsOnly) {
    clauses.push(`(missing_psa = 1 OR missing_sf9 = 1 OR missing_good_moral = 1)`);
  }

  const orderSql = `ORDER BY CASE grade_level
    WHEN 'Grade 7' THEN 1
    WHEN 'Grade 8' THEN 2
    WHEN 'Grade 9' THEN 3
    WHEN 'Grade 10' THEN 4
    ELSE 5
  END, last_name ASC, first_name ASC`;

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT * FROM enrollments ${whereSql} ${orderSql}`)
    .all(...params);

  return rows.map(mapRow);
}

export function getEnrollmentById(id: number): EnrollmentRecord | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM enrollments WHERE id = ?`).get(id);
  return row ? mapRow(row) : null;
}

export function getEnrollmentByLrn(lrn: string): EnrollmentRecord | null {
  const db = getDb();
  const clean = lrn.trim();
  if (!clean) return null;
  const row = db.prepare(`SELECT * FROM enrollments WHERE lrn = ?`).get(clean);
  return row ? mapRow(row) : null;
}

export function getEnrollmentByTicketCode(
  ticketCode: string
): EnrollmentRecord | null {
  const db = getDb();
  const clean = ticketCode.trim();
  if (!clean) return null;
  const row = db
    .prepare(`SELECT * FROM enrollments WHERE ticket_code = ?`)
    .get(clean);
  return row ? mapRow(row) : null;
}

export function updateEnrollment(
  id: number,
  updates: Partial<
    EnrollmentFormPayload & {
      status: EnrollmentStatus;
      email_status: string;
      drive_photo_id: string;
      drive_photo_url: string;
      drive_folder_id: string;
      assigned_tab: string;
      section: string;
      room_number: string;
      school_year: string;
      scheduled_visit_date: string;
      attendance_status: AttendanceStatus;
    }
  >
): EnrollmentRecord | null {
  const db = getDb();
  const existing = getEnrollmentById(id);
  if (!existing) return null;

  const nextMissingPsa =
    updates.missing_psa !== undefined
      ? updates.missing_psa
      : existing.missing_psa;
  const nextMissingSf9 =
    updates.missing_sf9 !== undefined
      ? updates.missing_sf9
      : existing.missing_sf9;
  const nextMissingGoodMoral =
    updates.missing_good_moral !== undefined
      ? updates.missing_good_moral
      : existing.missing_good_moral;

  let resolvedStatus: EnrollmentStatus = updates.status ?? existing.status;
  if (updates.status === undefined) {
    if (
      !nextMissingPsa &&
      !nextMissingSf9 &&
      !nextMissingGoodMoral &&
      existing.status === "Temporarily Enrolled"
    ) {
      resolvedStatus = "Enrolled";
    } else if (
      (nextMissingPsa || nextMissingSf9 || nextMissingGoodMoral) &&
      existing.status === "Enrolled"
    ) {
      resolvedStatus = "Temporarily Enrolled";
    }
  }

  const next = {
    last_name:
      updates.last_name !== undefined
        ? updates.last_name.trim().toUpperCase()
        : existing.last_name,
    first_name:
      updates.first_name !== undefined
        ? updates.first_name.trim().toUpperCase()
        : existing.first_name,
    middle_name:
      updates.middle_name !== undefined
        ? updates.middle_name.trim().toUpperCase()
        : existing.middle_name,
    extension:
      updates.extension !== undefined
        ? updates.extension.trim().toUpperCase()
        : existing.extension,
    sex: updates.sex ?? existing.sex,
    lrn: updates.lrn !== undefined ? updates.lrn.trim() : existing.lrn,
    birthdate: updates.birthdate ?? existing.birthdate,
    house_number:
      updates.house_number !== undefined
        ? updates.house_number.trim()
        : existing.house_number,
    street:
      updates.street !== undefined ? updates.street.trim() : existing.street,
    barangay:
      updates.barangay !== undefined
        ? updates.barangay.trim()
        : existing.barangay,
    city_address:
      updates.city_address !== undefined
        ? updates.city_address.trim()
        : existing.city_address,
    guardian_name:
      updates.guardian_name !== undefined
        ? updates.guardian_name.trim().toUpperCase()
        : existing.guardian_name,
    guardian_contact:
      updates.guardian_contact !== undefined
        ? updates.guardian_contact.trim()
        : existing.guardian_contact,
    guardian_email:
      updates.guardian_email !== undefined
        ? updates.guardian_email.trim().toLowerCase()
        : existing.guardian_email,
    grade_level: updates.grade_level ?? existing.grade_level,
    student_type: updates.student_type ?? existing.student_type,
    origin_school_type:
      updates.origin_school_type !== undefined
        ? updates.origin_school_type
        : existing.origin_school_type,
    origin_school_name:
      updates.origin_school_name !== undefined
        ? updates.origin_school_name.trim().toUpperCase()
        : existing.origin_school_name,
    pwd_sned: updates.pwd_sned ?? existing.pwd_sned,
    general_average:
      updates.general_average !== undefined
        ? updates.general_average.trim()
        : existing.general_average,
    missing_psa: nextMissingPsa,
    missing_sf9: nextMissingSf9,
    missing_good_moral: nextMissingGoodMoral,
    promised_submission_date:
      updates.promised_submission_date !== undefined
        ? updates.promised_submission_date
        : existing.promised_submission_date,
    id_photo:
      updates.id_photo !== undefined ? updates.id_photo : existing.id_photo,
    status: resolvedStatus,
    email_status: updates.email_status ?? existing.email_status,
    drive_photo_id:
      updates.drive_photo_id !== undefined
        ? updates.drive_photo_id
        : updates.id_photo !== undefined && updates.id_photo !== existing.id_photo
        ? ""
        : existing.drive_photo_id,
    drive_photo_url: updates.drive_photo_url ?? existing.drive_photo_url,
    drive_folder_id: updates.drive_folder_id ?? existing.drive_folder_id,
    assigned_tab: updates.assigned_tab ?? existing.assigned_tab,
    section:
      updates.section !== undefined
        ? updates.section.trim() || "To Be Assigned"
        : existing.section,
    room_number:
      updates.room_number !== undefined
        ? updates.room_number.trim() || "To Be Assigned"
        : existing.room_number,
    school_year: updates.school_year ?? existing.school_year,
    scheduled_visit_date:
      updates.scheduled_visit_date !== undefined
        ? updates.scheduled_visit_date
        : existing.scheduled_visit_date,
    attendance_status:
      updates.attendance_status ?? existing.attendance_status,
    parent_id_type:
      updates.parent_id_type !== undefined
        ? updates.parent_id_type
        : existing.parent_id_type,
  };

  db.prepare(
    `UPDATE enrollments
     SET last_name = ?, first_name = ?, middle_name = ?, extension = ?, sex = ?, lrn = ?,
         birthdate = ?, house_number = ?, street = ?, barangay = ?, city_address = ?,
         guardian_name = ?, guardian_contact = ?, guardian_email = ?,
         grade_level = ?, student_type = ?, origin_school_type = ?, origin_school_name = ?, pwd_sned = ?, general_average = ?,
         missing_psa = ?, missing_sf9 = ?, missing_good_moral = ?, missing_sf10 = 0, promised_submission_date = ?, id_photo = ?,
         status = ?, email_status = ?,
         drive_photo_id = ?, drive_photo_url = ?, drive_folder_id = ?, assigned_tab = ?, section = ?, room_number = ?, school_year = ?,
         scheduled_visit_date = ?, attendance_status = ?, parent_id_type = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    next.last_name,
    next.first_name,
    next.middle_name,
    next.extension,
    next.sex,
    next.lrn,
    next.birthdate,
    next.house_number,
    next.street,
    next.barangay,
    next.city_address,
    next.guardian_name,
    next.guardian_contact,
    next.guardian_email,
    next.grade_level,
    next.student_type,
    next.origin_school_type,
    next.origin_school_name,
    next.pwd_sned,
    next.general_average,
    next.missing_psa ? 1 : 0,
    next.missing_sf9 ? 1 : 0,
    next.missing_good_moral ? 1 : 0,
    next.promised_submission_date,
    next.id_photo,
    next.status,
    next.email_status,
    next.drive_photo_id,
    next.drive_photo_url,
    next.drive_folder_id,
    next.assigned_tab,
    next.section,
    next.room_number,
    next.school_year,
    next.scheduled_visit_date,
    next.attendance_status,
    next.parent_id_type,
    id
  );

  return getEnrollmentById(id);
}

export function deleteEnrollment(id: number): boolean {
  const db = getDb();
  const res = db.prepare(`DELETE FROM enrollments WHERE id = ?`).run(id);
  return res.changes > 0;
}

export function getAppSetting(key: string): string {
  const db = getDb();
  const row = db
    .prepare(`SELECT value FROM app_settings WHERE key = ?`)
    .get(key);
  return row ? String(row.value) : "";
}

export function setAppSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

export function getEnrollmentStats(): EnrollmentStats {
  const db = getDb();
  const rows = db.prepare(`SELECT grade_level, student_type, missing_psa, missing_sf9, missing_good_moral, status FROM enrollments`).all();

  const stats: EnrollmentStats = {
    total: rows.length,
    byGrade: {
      "Grade 7": 0,
      "Grade 8": 0,
      "Grade 9": 0,
      "Grade 10": 0,
    },
    incomingGrade7: 0,
    transferees: 0,
    withMissingDocs: 0,
    byStatus: {
      Enrolled: 0,
      "Temporarily Enrolled": 0,
      Pending: 0,
    },
  };

  for (const row of rows) {
    const grade = String(row.grade_level) as GradeLevel;
    if (grade in stats.byGrade) stats.byGrade[grade]++;

    const type = String(row.student_type);
    if (type === "Incoming Grade 7") stats.incomingGrade7++;
    if (type === "Transferee") stats.transferees++;

    if (
      Boolean(row.missing_psa) ||
      Boolean(row.missing_sf9) ||
      Boolean(row.missing_good_moral)
    ) {
      stats.withMissingDocs++;
    }

    const rawStatus = String(row.status);
    const status: EnrollmentStatus =
      rawStatus === "Verified"
        ? "Enrolled"
        : rawStatus === "Temporarily Enrolled" ||
          rawStatus === "Enrolled" ||
          rawStatus === "Pending"
        ? (rawStatus as EnrollmentStatus)
        : "Pending";
    stats.byStatus[status]++;
  }

  return stats;
}

export function getBatchSizeSetting(): number {
  const raw = getAppSetting("batch_size");
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 250) {
    return Math.round(parsed);
  }
  return 60;
}

export function setBatchSizeSetting(size: number): number {
  const clamped = Math.max(20, Math.min(250, Math.round(Number(size) || 60)));
  setAppSetting("batch_size", String(clamped));
  return clamped;
}

export type GradeBatchSizesMap = Record<
  "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10",
  number
>;

export function getGradeBatchSizesSetting(): GradeBatchSizesMap {
  const fallback = getBatchSizeSetting();
  const raw = getAppSetting("grade_batch_sizes");
  const result: GradeBatchSizesMap = {
    "Grade 7": fallback,
    "Grade 8": fallback,
    "Grade 9": fallback,
    "Grade 10": fallback,
  };
  if (!raw) return result;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const g of ["Grade 7", "Grade 8", "Grade 9", "Grade 10"] as const) {
      const val = Number(parsed[g]);
      if (Number.isFinite(val) && val >= 20 && val <= 250) {
        result[g] = Math.round(val);
      }
    }
  } catch {
    // ignore malformed JSON
  }
  return result;
}

export function setGradeBatchSizeSetting(
  grade: "All" | "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10",
  size: number
): GradeBatchSizesMap {
  const clamped = Math.max(20, Math.min(250, Math.round(Number(size) || 60)));
  const current = getGradeBatchSizesSetting();
  if (grade === "All") {
    setBatchSizeSetting(clamped);
    const updated: GradeBatchSizesMap = {
      "Grade 7": clamped,
      "Grade 8": clamped,
      "Grade 9": clamped,
      "Grade 10": clamped,
    };
    setAppSetting("grade_batch_sizes", JSON.stringify(updated));
    return updated;
  }
  const updated: GradeBatchSizesMap = {
    ...current,
    [grade]: clamped,
  };
  setAppSetting("grade_batch_sizes", JSON.stringify(updated));
  return updated;
}

export function getSpecialProgramsUnlocked(): boolean {
  return getAppSetting("special_programs_unlocked") === "1";
}

export function setSpecialProgramsUnlocked(unlocked: boolean): boolean {
  setAppSetting("special_programs_unlocked", unlocked ? "1" : "0");
  return unlocked;
}

export function upsertPhotoSession(
  sessionId: string,
  studentInfoJson: string,
  idPhoto: string,
  photoVersion = ""
): void {
  const db = getDb();
  // Clean up sessions older than 3 hours
  db.prepare(
    `DELETE FROM photo_sessions WHERE updated_at < datetime('now', '-3 hours')`
  ).run();

  db.prepare(
    `INSERT INTO photo_sessions (session_id, student_info, id_photo, photo_version, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(session_id) DO UPDATE SET
       student_info = CASE WHEN excluded.student_info != '{}' THEN excluded.student_info ELSE photo_sessions.student_info END,
       id_photo = CASE WHEN excluded.id_photo != '' THEN excluded.id_photo ELSE photo_sessions.id_photo END,
       photo_version = CASE WHEN excluded.photo_version != '' THEN excluded.photo_version ELSE photo_sessions.photo_version END,
       updated_at = datetime('now')`
  ).run(sessionId, studentInfoJson, idPhoto, photoVersion);
}

export function getPhotoSession(
  sessionId: string
): {
  session_id: string;
  student_info: string;
  id_photo: string;
  photo_version: string;
} | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT session_id, student_info, id_photo, photo_version FROM photo_sessions WHERE session_id = ?`
    )
    .get(sessionId) as
    | {
        session_id: string;
        student_info: string;
        id_photo: string;
        photo_version: string;
      }
    | undefined;
  return row ?? null;
}
