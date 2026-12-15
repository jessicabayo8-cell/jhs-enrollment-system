import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { google } from "googleapis";
import { listEnrollments, updateEnrollment } from "./db";
import {
  buildSpreadsheetTabGroups,
  enrollmentToSpreadsheetRow,
  EXACT_SPREADSHEET_HEADERS,
} from "./grouping";
import type { DriveSyncSummary, EnrollmentRecord } from "./types";

const SCHOOL_YEAR = process.env.SCHOOL_YEAR || "SY 2026-2027";
const DATA_DIR = path.join(process.cwd(), "data");
const SYNC_STATE_PATH = path.join(DATA_DIR, "google-sync-state.json");
const LOCAL_DRIVE_ROOT = path.join(DATA_DIR, "drive-mirror", SCHOOL_YEAR);

function hasGoogleCredentials(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY
  );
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
    return `Transferees/${record.grade_level}`;
  }
  return record.grade_level;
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
  });

  return created.data.id!;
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
 * Re-computes 60-student balanced tabs, updates assigned_tab on every student in SQLite,
 * organizes Drive folders & uploads student ID photos, and syncs Spreadsheet tabs.
 */
export async function syncEnrollmentDriveAndSheets(): Promise<DriveSyncSummary> {
  const allRecords = listEnrollments();
  const tabGroups = buildSpreadsheetTabGroups(allRecords);

  // Persist assigned_tab for every student
  const tabLookup = new Map<number, string>();
  for (const group of tabGroups) {
    for (const student of group.students) {
      tabLookup.set(student.id, group.tabName);
      if (student.assigned_tab !== group.tabName) {
        updateEnrollment(student.id, { assigned_tab: group.tabName });
      }
    }
  }

  const foldersCreated = new Set<string>();
  let photosUploaded = 0;

  if (!hasGoogleCredentials()) {
    // Local Mirror Mode (deterministic folder & photo organization ready for deployment)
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
          const filePath = path.join(photoFolder, filename);
          fs.writeFileSync(filePath, buffer);
          const localRel = `drive-mirror/${SCHOOL_YEAR}/${subPath}/ID Photos/${filename}`;
          updateEnrollment(record.id, {
            drive_photo_id: `local:${filename}`,
            drive_photo_url: localRel,
            drive_folder_id: `local:${subPath}`,
          });
          photosUploaded++;
        }
      }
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
      message:
        "Tabs grouped (60 students/tab) & local Drive mirror synced. Add GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY to sync directly to Google Drive & Google Sheets.",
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
  const getPhotoFolderId = async (subPath: string): Promise<string> => {
    if (folderCache.has(subPath)) return folderCache.get(subPath)!;
    const parts = subPath.split("/");
    let currentParent = rootFolderId;
    for (const part of parts) {
      currentParent = await findOrCreateDriveFolder(drive, part, currentParent);
    }
    const photosFolderId = await findOrCreateDriveFolder(
      drive,
      "ID Photos",
      currentParent
    );
    foldersCreated.add(`${rootFolderName}/${subPath}/ID Photos`);
    folderCache.set(subPath, photosFolderId);
    return photosFolderId;
  };

  // Upload missing ID photos to Drive
  for (const record of allRecords) {
    if (record.id_photo && !record.drive_photo_id.startsWith("gdrive:")) {
      const buffer = dataUrlToBuffer(record.id_photo);
      if (buffer) {
        const subPath = getTargetSubfolderName(record);
        const folderId = await getPhotoFolderId(subPath);
        const filename = `${record.lrn}_${sanitizeFilename(
          record.last_name
        )}_${sanitizeFilename(record.first_name)}.jpg`;

        const uploadRes = await drive.files.create({
          requestBody: {
            name: filename,
            parents: [folderId],
          },
          media: {
            mimeType: "image/jpeg",
            body: Readable.from(buffer),
          },
          fields: "id, webViewLink",
        });

        const fileId = uploadRes.data.id || "";
        const webViewLink =
          uploadRes.data.webViewLink ||
          `https://drive.google.com/file/d/${fileId}/view`;

        updateEnrollment(record.id, {
          drive_photo_id: `gdrive:${fileId}`,
          drive_photo_url: webViewLink,
          drive_folder_id: folderId,
        });
        record.drive_photo_url = webViewLink;
        photosUploaded++;
      }
    }
  }

  // Find or create Google Spreadsheet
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

    // Move spreadsheet into rootFolderId
    await drive.files.update({
      fileId: spreadsheetId,
      addParents: rootFolderId,
      fields: "id, parents",
    });
  }

  // Fetch existing sheet tabs
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const existingTitles = new Set(
    (meta.data.sheets || []).map((s) => s.properties?.title || "")
  );

  // Create any missing tabs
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

  // Clear and populate each tab cleanly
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
    message: `Synced ${tabGroups.length} tab(s) and ${photosUploaded} photo(s) to Google Drive & Google Sheets.`,
    syncedAt: new Date().toISOString(),
  };

  writeSavedState(summary);
  return summary;
}
