import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { google } from "googleapis";
import {
  createEnrollment,
  deleteEnrollment,
  getAppSetting,
  listEnrollments,
  updateEnrollment,
} from "./db";
import {
  generateBatchRosterDocx,
  generateKasunduanDocx,
} from "./docxGenerators";
import {
  buildSpreadsheetTabGroups,
  enrollmentToSpreadsheetRow,
  EXACT_SPREADSHEET_HEADERS,
} from "./grouping";
import type { DriveSyncSummary, EnrollmentRecord } from "./types";

const SCHOOL_YEAR = process.env.SCHOOL_YEAR || "SY 2026-2027";
const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL
    ? "/tmp/jhs-enrollment-data"
    : path.join(process.cwd(), "data"));
const SYNC_STATE_PATH = path.join(DATA_DIR, "google-sync-state.json");
const LOCAL_DRIVE_ROOT = path.join(DATA_DIR, "drive-mirror", SCHOOL_YEAR);

function hasGoogleCredentials(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY
  );
}

function getAppsScriptUrl(): string {
  return (
    process.env.GOOGLE_APPS_SCRIPT_URL || getAppSetting("apps_script_url") || ""
  ).trim();
}

function getGoogleAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  const key = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n");
  return new google.auth.JWT({
    email,
    key,
    scopes: [
      "https://www.googleapis.com/auth/drive",
      "https://www.googleapis.com/auth/spreadsheets",
    ],
  });
}

function getTargetSubfolderName(record: EnrollmentRecord): string {
  if (record.student_type === "Transferee") {
    return `${record.grade_level}/Transferees`;
  }
  return record.grade_level;
}

function formatOrdinal60(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th 60`;
  switch (n % 10) {
    case 1:
      return `${n}st 60`;
    case 2:
      return `${n}nd 60`;
    case 3:
      return `${n}rd 60`;
    default:
      return `${n}th 60`;
  }
}

function sanitizeFolderName(input: string): string {
  return input.replace(/[/\\:*?"<>|]/g, "-").trim();
}

export function getSchoolIdBatchFolder(
  assignedTab: string,
  record: EnrollmentRecord
): string {
  const match = assignedTab.match(/Batch\s*(\d+)/i);
  const batchNum = match ? Math.max(1, Number(match[1])) : 1;
  const hasSection =
    Boolean(record.section) &&
    record.section.trim().toLowerCase() !== "to be assigned";

  if (hasSection) {
    const safeSec = sanitizeFolderName(record.section);
    const hasRoom =
      Boolean(record.room_number) &&
      record.room_number.trim().toLowerCase() !== "to be assigned";
    const roomPart = hasRoom ? ` (Room ${sanitizeFolderName(record.room_number)})` : "";
    return `${safeSec}${roomPart} - Batch ${batchNum}`;
  }

  const label = `Batch ${batchNum} (${formatOrdinal60(batchNum)})`;
  if (
    record.student_type === "Transferee" ||
    assignedTab.toLowerCase().includes("transferee")
  ) {
    return `Transferees - ${label}`;
  }
  return label;
}

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function dataUrlToBuffer(dataUrl: string): Buffer | null {
  const match = dataUrl.match(/^data:image\/[a-zA-Z+]+;base64,(.+)$/);
  if (!match) return null;
  return Buffer.from(match[1], "base64");
}

async function findOrCreateDriveFolder(
  drive: ReturnType<typeof google.drive>,
  name: string,
  parentId?: string
): Promise<string> {
  const escapedName = name.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : "";
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and trashed=false${parentClause}`;

  const existing = await drive.files.list({
    q,
    fields: "files(id, name)",
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  if (existing.data.files && existing.data.files.length > 0) {
    return existing.data.files[0].id!;
  }

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : undefined,
    },
    fields: "id",
    supportsAllDrives: true,
  });

  return created.data.id!;
}

async function upsertDriveFile(
  drive: ReturnType<typeof google.drive>,
  filename: string,
  mimeType: string,
  buffer: Buffer,
  parentId: string
): Promise<{ id: string; webViewLink: string }> {
  const escaped = filename.replace(/'/g, "\\'");
  const existing = await drive.files.list({
    q: `name='${escaped}' and '${parentId}' in parents and trashed=false`,
    fields: "files(id, webViewLink)",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  if (existing.data.files && existing.data.files.length > 0) {
    const fileId = existing.data.files[0].id!;
    const updated = await drive.files.update({
      fileId,
      media: { mimeType, body: Readable.from(buffer) },
      fields: "id, webViewLink",
      supportsAllDrives: true,
    });
    return {
      id: updated.data.id || fileId,
      webViewLink:
        updated.data.webViewLink ||
        `https://drive.google.com/file/d/${fileId}/view`,
    };
  }

  const created = await drive.files.create({
    requestBody: { name: filename, parents: [parentId] },
    media: { mimeType, body: Readable.from(buffer) },
    fields: "id, webViewLink",
    supportsAllDrives: true,
  });

  const fileId = created.data.id!;
  return {
    id: fileId,
    webViewLink:
      created.data.webViewLink ||
      `https://drive.google.com/file/d/${fileId}/view`,
  };
}

function readSavedState(): Partial<DriveSyncSummary> {
  try {
    if (fs.existsSync(SYNC_STATE_PATH)) {
      return JSON.parse(fs.readFileSync(SYNC_STATE_PATH, "utf-8"));
    }
  } catch {
    // ignore malformed state
  }
  return {};
}

function writeSavedState(summary: DriveSyncSummary) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(SYNC_STATE_PATH, JSON.stringify(summary, null, 2), "utf-8");
}

export function getLastSyncState(): DriveSyncSummary | null {
  const saved = readSavedState();
  if (!saved.syncedAt) return null;
  return saved as DriveSyncSummary;
}

/**
 * Deletes a student's ID photo, Kasunduan .docx, and Google Sheet row from Drive / Local Mirror.
 */
export async function deleteStudentFromDrive(
  record: EnrollmentRecord
): Promise<void> {
  // 1. Clean up local drive mirror files if present
  try {
    const subPath = getTargetSubfolderName(record);
    const localPhoto = path.join(
      LOCAL_DRIVE_ROOT,
      subPath,
      "ID Photos",
      `${record.lrn}_${sanitizeFilename(record.last_name)}_${sanitizeFilename(
        record.first_name
      )}.jpg`
    );
    if (fs.existsSync(localPhoto)) fs.unlinkSync(localPhoto);

    const localKasunduan = path.join(
      LOCAL_DRIVE_ROOT,
      subPath,
      "Kasunduan",
      `Kasunduan_${record.lrn}_${sanitizeFilename(record.last_name)}.docx`
    );
    if (fs.existsSync(localKasunduan)) fs.unlinkSync(localKasunduan);
  } catch {
    // ignore local cleanup errors
  }

  // 2. Clean up in Google Drive & Google Sheets via Apps Script
  const appsScriptUrl = getAppsScriptUrl();
  if (appsScriptUrl) {
    try {
      await fetch(appsScriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_student",
          schoolYear: SCHOOL_YEAR,
          lrn: record.lrn,
        }),
        redirect: "follow",
      });
    } catch (err) {
      console.error("Apps Script delete_student error:", err);
    }
    return;
  }

  // 3. Clean up via Google Drive Service Account if configured
  if (hasGoogleCredentials() && record.drive_photo_id.startsWith("gdrive:")) {
    try {
      const auth = getGoogleAuth();
      const drive = google.drive({ version: "v3", auth });
      const fileId = record.drive_photo_id.replace("gdrive:", "");
      if (fileId) {
        await drive.files.update({
          fileId,
          requestBody: { trashed: true },
          supportsAllDrives: true,
        });
      }
    } catch (err) {
      console.error("Service account delete photo error:", err);
    }
  }
}

let lastDriveMergeAt = 0;
const recentlyDeletedLrns = new Set<string>();

export function markLrnDeleted(lrn: string): void {
  const clean = lrn.replace(/\D/g, "");
  if (clean) recentlyDeletedLrns.add(clean);
}

/**
 * Restores and merges any enrollment records from Google Drive that are missing in local SQLite
 * (essential on Vercel serverless where different requests may hit different instances).
 */
export async function restoreEnrollmentsIfEmpty(force = false): Promise<number> {
  const existing = listEnrollments();
  const now = Date.now();
  if (!force && existing.length > 0 && now - lastDriveMergeAt < 8000) {
    return 0;
  }

  const appsScriptUrl = getAppsScriptUrl();
  if (!appsScriptUrl) return 0;

  try {
    lastDriveMergeAt = now;
    const res = await fetch(
      `${appsScriptUrl}?schoolYear=${encodeURIComponent(SCHOOL_YEAR)}`,
      { method: "GET", redirect: "follow" }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      records?: Array<Record<string, string>>;
    };
    if (!data.ok || !Array.isArray(data.records)) return 0;

    const existingLrns = new Set(existing.map((r) => r.lrn.replace(/\D/g, "")));
    let restored = 0;
    for (const row of data.records) {
      const lrn = String(row["LRN"] || "").replace(/\D/g, "");
      if (lrn.length !== 12) continue;
      if (existingLrns.has(lrn) || recentlyDeletedLrns.has(lrn)) continue;
      try {
        const created = createEnrollment(
          {
            ticket_code: row["TICKET CODE"] || undefined,
            status:
              row["STATUS"] === "Temporarily Enrolled"
                ? "Temporarily Enrolled"
                : row["STATUS"] === "Pending"
                ? "Pending"
                : "Enrolled",
            last_name: row["LAST NAME"] || "",
            first_name: row["FIRST NAME"] || "",
            middle_name: row["MIDDLE NAME"] || "",
            extension: row["EXTENSION"] || "",
            sex: row["SEX"] === "Female" ? "Female" : "Male",
            lrn,
            birthdate: row["BIRTHDATE"] || "",
            house_number: row["HOUSE NUMBER"] || "",
            street: row["STREET"] || "",
            barangay: row["BARANGAY"] || "",
            city_address: row["CITY ADDRESS"] || "",
            guardian_name: row["GUARDIAN'S NAME"] || "",
            guardian_contact: row["GUARDIAN'S CONTACT #"] || "",
            guardian_email: row["GUARDIAN'S EMAIL"] || "restored@drive.local",
            grade_level: (row["GRADE LEVEL"] || "Grade 7") as EnrollmentRecord["grade_level"],
            student_type:
              row["STUDENT TYPE"] === "Transferee"
                ? "Transferee"
                : "Incoming Grade 7",
            origin_school_type:
              row["ORIGIN SCHOOL"] === "Public School" ||
              row["ORIGIN SCHOOL"] === "Private School"
                ? row["ORIGIN SCHOOL"]
                : "",
            origin_school_name: row["PREVIOUS SCHOOL NAME"] || "",
            pwd_sned:
              row["PWD / SNED"] === "PWD" || row["PWD / SNED"] === "SNED"
                ? row["PWD / SNED"]
                : "None",
            general_average: row["GENERAL AVERAGE"] || "",
            missing_psa: row["MISSING PSA"] === "YES",
            missing_sf9:
              row["MISSING SF9 (REPORT CARD)"] === "YES" ||
              row["MISSING SF10"] === "YES",
            missing_good_moral: row["MISSING GOOD MORAL"] === "YES",
            promised_submission_date: row["PROMISED SUBMISSION DATE"] || "",
            id_photo: "",
            registration_source:
              row["REGISTRATION SOURCE"] === "Official FB Post Link"
                ? "Official FB Post Link"
                : "Direct / Walk-In",
            parent_id_type: (row["PARENT ID TYPE"] || "") as EnrollmentRecord["parent_id_type"],
          },
          "Restored from Drive"
        );
        updateEnrollment(created.id, {
          email_status: row["EMAIL STATUS"] || "Restored from Drive",
          drive_photo_url: row["DRIVE PHOTO LINK"] || "",
          assigned_tab: row["ASSIGNED TAB"] || "",
          section: row["SECTION"] || "To Be Assigned",
          room_number: row["ROOM NUMBER"] || "To Be Assigned",
          scheduled_visit_date: row["SCHEDULED VISIT"] || "",
          attendance_status:
            row["ATTENDANCE"] === "Scheduled" ||
            row["ATTENDANCE"] === "Showed Up" ||
            row["ATTENDANCE"] === "No Show"
              ? row["ATTENDANCE"]
              : "Pending Schedule",
        });
        restored++;
        existingLrns.add(lrn);
      } catch {
        // skip duplicate LRN
      }
    }

    // Reconcile records deleted on other serverless instances:
    // If a local record is older than 45s and is no longer in Google Drive, remove it locally.
    // (Records < 45s old are preserved so in-flight background Drive syncs are never touched.)
    const driveLrns = new Set(
      data.records
        .map((r) => String(r["LRN"] || "").replace(/\D/g, ""))
        .filter((l) => l.length === 12)
    );
    for (const localRec of existing) {
      const cleanLocalLrn = localRec.lrn.replace(/\D/g, "");
      if (!driveLrns.has(cleanLocalLrn)) {
        const createdMs = Date.parse(
          localRec.created_at.includes("T")
            ? localRec.created_at
            : `${localRec.created_at.replace(" ", "T")}Z`
        );
        const ageMs = Number.isFinite(createdMs) ? now - createdMs : Infinity;
        if (ageMs > 45_000) {
          deleteEnrollment(localRec.id);
        }
      }
    }

    return restored;
  } catch {
    return 0;
  }
}

/**
 * Re-computes 60-student balanced tabs, updates assigned_tab on every student in SQLite,
 * organizes Drive folders & uploads student ID photos, Kasunduan .docx, and Batch Roster .docx,
 * and syncs Google Sheets tabs.
 */
export interface SchoolIdFolderRename {
  gradeLevel: string;
  oldName: string;
  newName: string;
}

export async function syncEnrollmentDriveAndSheets(options?: {
  onlyRecordId?: number;
  skipRosterDocx?: boolean;
  schoolIdRenames?: SchoolIdFolderRename[];
}): Promise<DriveSyncSummary> {
  // Before any full-roster sync, merge any missing records from Drive so another serverless instance's students are NEVER overwritten
  if (!options?.onlyRecordId) {
    await restoreEnrollmentsIfEmpty(true);
  }
  const allRecords = listEnrollments();
  const tabGroups = buildSpreadsheetTabGroups(allRecords);

  // Persist assigned_tab for every student
  for (const group of tabGroups) {
    for (const student of group.students) {
      if (student.assigned_tab !== group.tabName) {
        updateEnrollment(student.id, { assigned_tab: group.tabName });
      }
    }
  }

  const foldersCreated = new Set<string>();
  let photosUploaded = 0;
  let docsUploaded = 0;

  const appsScriptUrl = getAppsScriptUrl();
  if (appsScriptUrl) {
    const DOCX_MIME =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    const filesPayload: Array<{
      recordId?: number;
      kind: "photo" | "doc";
      folderPath: string;
      filename: string;
      mimeType: string;
      base64: string;
    }> = [];

    const targetRecords = options?.onlyRecordId
      ? allRecords.filter((r) => r.id === options.onlyRecordId)
      : allRecords;

    for (const record of targetRecords) {
      const subPath = getTargetSubfolderName(record);
      let resolvedTab = record.assigned_tab || "";
      if (!resolvedTab) {
        for (const g of tabGroups) {
          if (g.students.some((s) => s.id === record.id)) {
            resolvedTab = g.tabName;
            break;
          }
        }
      }
      if (record.id_photo && !record.drive_photo_id.startsWith("gdrive:")) {
        const buf = dataUrlToBuffer(record.id_photo);
        if (buf) {
          const batchFolder = getSchoolIdBatchFolder(resolvedTab, record);
          const photoFolder = `SCHOOL ID/${record.grade_level}/${batchFolder}`;
          filesPayload.push({
            recordId: record.id,
            kind: "photo",
            folderPath: photoFolder,
            filename: `${record.lrn}_${sanitizeFilename(record.last_name)}.jpg`,
            mimeType: "image/jpeg",
            base64: buf.toString("base64"),
          });
          foldersCreated.add(`${SCHOOL_YEAR} JHS Enrollment/${photoFolder}`);
        }
      }

      if (record.missing_psa || record.missing_sf9 || record.missing_good_moral) {
        const kBuf = await generateKasunduanDocx(record);
        filesPayload.push({
          kind: "doc",
          folderPath: `${subPath}/Kasunduan`,
          filename: `Kasunduan_${record.lrn}_${sanitizeFilename(
            record.last_name
          )}.docx`,
          mimeType: DOCX_MIME,
          base64: kBuf.toString("base64"),
        });
        foldersCreated.add(`${SCHOOL_YEAR} JHS Enrollment/${subPath}/Kasunduan`);
      }

      // Upload Parent Gov ID (Front/Back) & PSA Birth Certificate (Page 1/2) for Official FB Post Link
      const docPairs: Array<[string, string]> = [
        [record.parent_id_front, `ParentID_Front_${record.lrn}_${sanitizeFilename(record.last_name)}.jpg`],
        [record.parent_id_back, `ParentID_Back_${record.lrn}_${sanitizeFilename(record.last_name)}.jpg`],
        [record.psa_page1, `PSA_Page1_${record.lrn}_${sanitizeFilename(record.last_name)}.jpg`],
        [record.psa_page2, `PSA_Page2_${record.lrn}_${sanitizeFilename(record.last_name)}.jpg`],
      ];
      for (const [docData, docFilename] of docPairs) {
        if (docData && docData.startsWith("data:image/")) {
          const dBuf = dataUrlToBuffer(docData);
          if (dBuf) {
            const docFolder =
              record.registration_source === "Official FB Post Link"
                ? `Official FB Post Link/${subPath}/Verification Docs`
                : `${subPath}/Verification Docs`;
            filesPayload.push({
              kind: "doc",
              folderPath: docFolder,
              filename: docFilename,
              mimeType: "image/jpeg",
              base64: dBuf.toString("base64"),
            });
            foldersCreated.add(`${SCHOOL_YEAR} JHS Enrollment/${docFolder}`);
          }
        }
      }
    }

    if (!options?.skipRosterDocx) {
      for (const group of tabGroups) {
        const rBuf = await generateBatchRosterDocx(group);
        filesPayload.push({
          kind: "doc",
          folderPath: "Batch Rosters",
          filename: `${sanitizeFilename(group.tabName)}_Roster.docx`,
          mimeType: DOCX_MIME,
          base64: rBuf.toString("base64"),
        });
      }
      foldersCreated.add(`${SCHOOL_YEAR} JHS Enrollment/Batch Rosters`);
    }

    const singleTargetRecord =
      options?.onlyRecordId && targetRecords.length === 1
        ? targetRecords[0]
        : null;

    let upsertStudentPayload:
      | {
          targetTab: string;
          gradeLevel: string;
          lrn: string;
          headers: string[];
          row: string[];
        }
      | undefined;

    if (singleTargetRecord) {
      let assignedTab = singleTargetRecord.assigned_tab || "";
      if (!assignedTab) {
        for (const g of tabGroups) {
          if (g.students.some((s) => s.id === singleTargetRecord.id)) {
            assignedTab = g.tabName;
            break;
          }
        }
      }
      if (!assignedTab) {
        assignedTab =
          singleTargetRecord.student_type === "Transferee"
            ? `Transferees - ${singleTargetRecord.grade_level} (${singleTargetRecord.origin_school_type || "Public School"}) - Batch 1`
            : `${singleTargetRecord.grade_level} - Batch 1`;
      }
      upsertStudentPayload = {
        targetTab: assignedTab,
        gradeLevel: singleTargetRecord.grade_level,
        lrn: singleTargetRecord.lrn,
        headers: Array.from(EXACT_SPREADSHEET_HEADERS),
        row: enrollmentToSpreadsheetRow(singleTargetRecord, assignedTab),
      };
    }

    const tabsPayload = singleTargetRecord
      ? []
      : tabGroups.map((group) => ({
          tabName: group.tabName,
          rows: [
            Array.from(EXACT_SPREADSHEET_HEADERS),
            ...group.students.map((s) =>
              enrollmentToSpreadsheetRow(s, group.tabName)
            ),
          ],
        }));

    const res = await fetch(appsScriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schoolYear: SCHOOL_YEAR,
        files: filesPayload,
        tabs: tabsPayload,
        upsertStudent: upsertStudentPayload,
        schoolIdRenames: options?.schoolIdRenames,
      }),
      redirect: "follow",
    });

    const resultText = await res.text();
    let resultJson: {
      ok?: boolean;
      error?: string;
      rootFolderId?: string;
      rootFolderUrl?: string;
      spreadsheetId?: string;
      spreadsheetUrl?: string;
      photosUploaded?: number;
      docsUploaded?: number;
      photoLinks?: Record<string, string>;
    };
    try {
      resultJson = JSON.parse(resultText);
    } catch {
      throw new Error(
        "Unexpected response from Google Apps Script. Make sure you deployed it as Web App (Who has access: Anyone)."
      );
    }

    if (!resultJson.ok) {
      throw new Error(resultJson.error || "Apps Script sync failed.");
    }

    if (resultJson.photoLinks) {
      for (const [recId, url] of Object.entries(resultJson.photoLinks)) {
        updateEnrollment(Number(recId), {
          drive_photo_id: `gdrive:${recId}`,
          drive_photo_url: url,
          drive_folder_id: resultJson.rootFolderId || "",
        });
      }
    }

    const summary: DriveSyncSummary = {
      mode: "google-api",
      schoolYear: SCHOOL_YEAR,
      rootFolderName: `${SCHOOL_YEAR} JHS Enrollment`,
      rootFolderId: resultJson.rootFolderId,
      rootFolderUrl: resultJson.rootFolderUrl,
      spreadsheetId: resultJson.spreadsheetId,
      spreadsheetUrl: resultJson.spreadsheetUrl,
      foldersCreated: Array.from(foldersCreated),
      tabsSynced: tabGroups.map((g) => ({
        tabName: g.tabName,
        rowCount: g.totalCount,
        maleCount: g.maleCount,
        femaleCount: g.femaleCount,
      })),
      photosUploaded: resultJson.photosUploaded ?? 0,
      docsUploaded: resultJson.docsUploaded ?? 0,
      message: `Synced ${tabGroups.length} tab(s), ${
        resultJson.photosUploaded ?? 0
      } photo(s), and ${
        resultJson.docsUploaded ?? 0
      } .docx file(s) to your Google Drive folder!`,
      syncedAt: new Date().toISOString(),
    };
    writeSavedState(summary);
    return summary;
  }

  if (!hasGoogleCredentials()) {
    // Local Mirror Mode
    if (!fs.existsSync(LOCAL_DRIVE_ROOT)) {
      fs.mkdirSync(LOCAL_DRIVE_ROOT, { recursive: true });
    }

    for (const record of allRecords) {
      const subPath = getTargetSubfolderName(record);
      const photoFolder = path.join(LOCAL_DRIVE_ROOT, subPath, "ID Photos");
      if (!fs.existsSync(photoFolder)) {
        fs.mkdirSync(photoFolder, { recursive: true });
      }
      foldersCreated.add(`${SCHOOL_YEAR}/${subPath}/ID Photos`);

      if (record.id_photo && !record.drive_photo_id) {
        const buffer = dataUrlToBuffer(record.id_photo);
        if (buffer) {
          const filename = `${record.lrn}_${sanitizeFilename(
            record.last_name
          )}_${sanitizeFilename(record.first_name)}.jpg`;
          fs.writeFileSync(path.join(photoFolder, filename), buffer);
          const localRel = `drive-mirror/${SCHOOL_YEAR}/${subPath}/ID Photos/${filename}`;
          updateEnrollment(record.id, {
            drive_photo_id: `local:${filename}`,
            drive_photo_url: localRel,
            drive_folder_id: `local:${subPath}`,
          });
          photosUploaded++;
        }
      }

      if (record.missing_psa || record.missing_sf9 || record.missing_good_moral) {
        const kasunduanFolder = path.join(
          LOCAL_DRIVE_ROOT,
          subPath,
          "Kasunduan"
        );
        if (!fs.existsSync(kasunduanFolder)) {
          fs.mkdirSync(kasunduanFolder, { recursive: true });
        }
        foldersCreated.add(`${SCHOOL_YEAR}/${subPath}/Kasunduan`);
        const kBuffer = await generateKasunduanDocx(record);
        const kFilename = `Kasunduan_${record.lrn}_${sanitizeFilename(
          record.last_name
        )}.docx`;
        fs.writeFileSync(path.join(kasunduanFolder, kFilename), kBuffer);
        docsUploaded++;
      }
    }

    const rosterFolder = path.join(LOCAL_DRIVE_ROOT, "Batch Rosters");
    if (!fs.existsSync(rosterFolder)) {
      fs.mkdirSync(rosterFolder, { recursive: true });
    }
    foldersCreated.add(`${SCHOOL_YEAR}/Batch Rosters`);
    for (const group of tabGroups) {
      const rBuffer = await generateBatchRosterDocx(group);
      const rFilename = `${sanitizeFilename(group.tabName)}_Roster.docx`;
      fs.writeFileSync(path.join(rosterFolder, rFilename), rBuffer);
      docsUploaded++;
    }

    const summary: DriveSyncSummary = {
      mode: "local-mirror",
      schoolYear: SCHOOL_YEAR,
      rootFolderName: `${SCHOOL_YEAR} JHS Enrollment`,
      foldersCreated: Array.from(foldersCreated),
      tabsSynced: tabGroups.map((g) => ({
        tabName: g.tabName,
        rowCount: g.totalCount,
        maleCount: g.maleCount,
        femaleCount: g.femaleCount,
      })),
      photosUploaded,
      docsUploaded,
      message:
        "Tabs grouped (60 students/tab) & local Drive mirror synced. Add GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, and GOOGLE_DRIVE_ROOT_FOLDER_ID to save all files directly in your Google Drive folder.",
      syncedAt: new Date().toISOString(),
    };
    writeSavedState(summary);
    return summary;
  }

  // Live Google Drive + Google Sheets Mode
  const auth = getGoogleAuth();
  const drive = google.drive({ version: "v3", auth });
  const sheets = google.sheets({ version: "v4", auth });

  const parentRootId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || undefined;
  const rootFolderName = `${SCHOOL_YEAR} JHS Enrollment`;
  const rootFolderId = await findOrCreateDriveFolder(
    drive,
    rootFolderName,
    parentRootId
  );
  foldersCreated.add(rootFolderName);

  const folderCache = new Map<string, string>();
  const getSubFolderId = async (
    subPath: string,
    leafFolder: string
  ): Promise<string> => {
    const cacheKey = `${subPath}/${leafFolder}`;
    if (folderCache.has(cacheKey)) return folderCache.get(cacheKey)!;
    const parts = subPath.split("/");
    let currentParent = rootFolderId;
    for (const part of parts) {
      currentParent = await findOrCreateDriveFolder(drive, part, currentParent);
    }
    const leafId = await findOrCreateDriveFolder(
      drive,
      leafFolder,
      currentParent
    );
    foldersCreated.add(`${rootFolderName}/${subPath}/${leafFolder}`);
    folderCache.set(cacheKey, leafId);
    return leafId;
  };

  const DOCX_MIME =
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  // 1. Upload ID photos & Kasunduan .docx files into Drive
  for (const record of allRecords) {
    const subPath = getTargetSubfolderName(record);

    if (record.id_photo && !record.drive_photo_id.startsWith("gdrive:")) {
      const buffer = dataUrlToBuffer(record.id_photo);
      if (buffer) {
        const folderId = await getSubFolderId(subPath, "ID Photos");
        const filename = `${record.lrn}_${sanitizeFilename(
          record.last_name
        )}_${sanitizeFilename(record.first_name)}.jpg`;

        const uploaded = await upsertDriveFile(
          drive,
          filename,
          "image/jpeg",
          buffer,
          folderId
        );

        updateEnrollment(record.id, {
          drive_photo_id: `gdrive:${uploaded.id}`,
          drive_photo_url: uploaded.webViewLink,
          drive_folder_id: folderId,
        });
        record.drive_photo_url = uploaded.webViewLink;
        photosUploaded++;
      }
    }

    if (record.missing_psa || record.missing_sf9 || record.missing_good_moral) {
      const kFolderId = await getSubFolderId(subPath, "Kasunduan");
      const kBuffer = await generateKasunduanDocx(record);
      const kFilename = `Kasunduan_${record.lrn}_${sanitizeFilename(
        record.last_name
      )}.docx`;
      await upsertDriveFile(drive, kFilename, DOCX_MIME, kBuffer, kFolderId);
      docsUploaded++;
    }
  }

  // 2. Upload 60-Student Batch Roster .docx files into Batch Rosters folder
  const rosterFolderId = await findOrCreateDriveFolder(
    drive,
    "Batch Rosters",
    rootFolderId
  );
  foldersCreated.add(`${rootFolderName}/Batch Rosters`);
  for (const group of tabGroups) {
    const rBuffer = await generateBatchRosterDocx(group);
    const rFilename = `${sanitizeFilename(group.tabName)}_Roster.docx`;
    await upsertDriveFile(drive, rFilename, DOCX_MIME, rBuffer, rosterFolderId);
    docsUploaded++;
  }

  // 3. Find or create Master Google Spreadsheet inside rootFolderId
  const saved = readSavedState();
  let spreadsheetId =
    process.env.GOOGLE_SPREADSHEET_ID || saved.spreadsheetId || "";

  if (!spreadsheetId) {
    const createSheetRes = await sheets.spreadsheets.create({
      requestBody: {
        properties: {
          title: `${SCHOOL_YEAR} JHS Master Enrollment`,
        },
      },
    });
    spreadsheetId = createSheetRes.data.spreadsheetId!;

    await drive.files.update({
      fileId: spreadsheetId,
      addParents: rootFolderId,
      fields: "id, parents",
      supportsAllDrives: true,
    });
  }

  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const existingTitles = new Set(
    (meta.data.sheets || []).map((s) => s.properties?.title || "")
  );

  const requests: Array<{ addSheet: { properties: { title: string } } }> = [];
  for (const group of tabGroups) {
    if (!existingTitles.has(group.tabName)) {
      requests.push({ addSheet: { properties: { title: group.tabName } } });
    }
  }
  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests },
    });
  }

  for (const group of tabGroups) {
    const rows = [
      Array.from(EXACT_SPREADSHEET_HEADERS),
      ...group.students.map((s) => enrollmentToSpreadsheetRow(s, group.tabName)),
    ];

    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: `'${group.tabName}'!A:Z`,
    });

    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${group.tabName}'!A1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: rows },
    });
  }

  const summary: DriveSyncSummary = {
    mode: "google-api",
    schoolYear: SCHOOL_YEAR,
    rootFolderName,
    rootFolderId,
    rootFolderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    foldersCreated: Array.from(foldersCreated),
    tabsSynced: tabGroups.map((g) => ({
      tabName: g.tabName,
      rowCount: g.totalCount,
      maleCount: g.maleCount,
      femaleCount: g.femaleCount,
    })),
    photosUploaded,
    docsUploaded,
    message: `Synced ${tabGroups.length} tab(s), ${photosUploaded} photo(s), and ${docsUploaded} .docx file(s) to Google Drive & Sheets.`,
    syncedAt: new Date().toISOString(),
  };

  writeSavedState(summary);
  return summary;
}

export async function syncEnrollmentDriveAndSheetsWithRetry(
  options?: {
    onlyRecordId?: number;
    skipRosterDocx?: boolean;
  },
  maxRetries = 5
): Promise<DriveSyncSummary | null> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await syncEnrollmentDriveAndSheets(options);
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delayMs = attempt * 800 + Math.round(Math.random() * 400);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  console.error(
    `Drive/Sheets sync failed after ${maxRetries} attempts:`,
    lastError
  );
  return null;
}
