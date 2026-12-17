import type { EnrollmentRecord, SpreadsheetTabGroup } from "./types";

export const BATCH_SIZE = 60;
export const TARGET_PER_SEX = 30;

export const EXACT_SPREADSHEET_HEADERS = [
  "LAST NAME",
  "FIRST NAME",
  "MIDDLE NAME",
  "EXTENSION",
  "SEX",
  "LRN",
  "BIRTHDATE",
  "HOUSE NUMBER",
  "STREET",
  "BARANGAY",
  "CITY ADDRESS",
  "GUARDIAN'S NAME",
  "GUARDIAN'S CONTACT #",
  // Helper/metadata columns appended without breaking exact headers
  "GUARDIAN'S EMAIL",
  "GRADE LEVEL",
  "STUDENT TYPE",
  "ORIGIN SCHOOL",
  "MISSING PSA",
  "MISSING SF9 (REPORT CARD)",
  "MISSING GOOD MORAL",
  "PROMISED SUBMISSION DATE",
  "TICKET CODE",
  "STATUS",
  "DRIVE PHOTO LINK",
  "ASSIGNED TAB",
  "SECTION",
  "ROOM NUMBER",
] as const;

export function compareStudentsAlphabetically(
  a: EnrollmentRecord,
  b: EnrollmentRecord
): number {
  const last = a.last_name.localeCompare(b.last_name, "en", {
    sensitivity: "base",
  });
  if (last !== 0) return last;

  const first = a.first_name.localeCompare(b.first_name, "en", {
    sensitivity: "base",
  });
  if (first !== 0) return first;

  const middle = a.middle_name.localeCompare(b.middle_name, "en", {
    sensitivity: "base",
  });
  if (middle !== 0) return middle;

  return a.extension.localeCompare(b.extension, "en", { sensitivity: "base" });
}

function gradeRank(gradeLevel: string): number {
  switch (gradeLevel) {
    case "Grade 7":
      return 7;
    case "Grade 8":
      return 8;
    case "Grade 9":
      return 9;
    case "Grade 10":
      return 10;
    default:
      return 99;
  }
}

/**
 * Groups students into 60-student tabs:
 * 1. Grade 7 Priority (Incoming Grade 7 / non-transferee Grade 7):
 *    Alphabetical by LAST NAME (tie-break FIRST/MIDDLE), balanced 30 Male / 30 Female
 *    per 60-student tab, filling remaining slots cleanly if one sex has fewer enrollees.
 * 2. Transferees across Grades 7-10:
 *    Grouped into 60-student tabs sorted by Grade Level, Origin School (Public/Private),
 *    and alphabetically by name.
 * 3. Any continuing non-transferee Grades 8-10:
 *    Grouped per grade level in 60-student tabs.
 */
export function buildSpreadsheetTabGroups(
  allRecords: EnrollmentRecord[]
): SpreadsheetTabGroup[] {
  const tabs: SpreadsheetTabGroup[] = [];

  // 1. Grade 7 Priority (non-transferees)
  const grade7Priority = allRecords.filter(
    (r) => r.grade_level === "Grade 7" && r.student_type !== "Transferee"
  );

  const males = grade7Priority
    .filter((r) => r.sex === "Male")
    .sort(compareStudentsAlphabetically);
  const females = grade7Priority
    .filter((r) => r.sex === "Female")
    .sort(compareStudentsAlphabetically);

  let mIdx = 0;
  let fIdx = 0;
  let g7Batch = 1;

  while (mIdx < males.length || fIdx < females.length) {
    const remM = males.length - mIdx;
    const remF = females.length - fIdx;

    // Aim for 30 Male / 30 Female, then fill leftover slots if one sex has fewer
    let takeM = Math.min(TARGET_PER_SEX, remM);
    let takeF = Math.min(TARGET_PER_SEX, remF);

    if (takeM + takeF < BATCH_SIZE) {
      const deficit = BATCH_SIZE - (takeM + takeF);
      const extraM = Math.min(deficit, remM - takeM);
      takeM += extraM;
      const extraF = Math.min(deficit - extraM, remF - takeF);
      takeF += extraF;
    }

    const batchStudents = [
      ...males.slice(mIdx, mIdx + takeM),
      ...females.slice(fIdx, fIdx + takeF),
    ].sort(compareStudentsAlphabetically);

    mIdx += takeM;
    fIdx += takeF;

    tabs.push({
      tabName: `Grade 7 - Batch ${g7Batch}`,
      category: "Grade 7 Priority",
      batchNumber: g7Batch,
      totalCount: batchStudents.length,
      maleCount: takeM,
      femaleCount: takeF,
      students: batchStudents,
    });
    g7Batch++;
  }

  // 2. Transferees across Grades 7-10 (Public & Private School clearly indicated)
  const transferees = allRecords
    .filter((r) => r.student_type === "Transferee")
    .sort((a, b) => {
      const gDiff = gradeRank(a.grade_level) - gradeRank(b.grade_level);
      if (gDiff !== 0) return gDiff;
      const oDiff = a.origin_school_type.localeCompare(b.origin_school_type);
      if (oDiff !== 0) return oDiff;
      return compareStudentsAlphabetically(a, b);
    });

  for (let i = 0, batchNum = 1; i < transferees.length; i += BATCH_SIZE, batchNum++) {
    const slice = transferees.slice(i, i + BATCH_SIZE);
    tabs.push({
      tabName: `Transferees - Batch ${batchNum}`,
      category: "Transferees",
      batchNumber: batchNum,
      totalCount: slice.length,
      maleCount: slice.filter((s) => s.sex === "Male").length,
      femaleCount: slice.filter((s) => s.sex === "Female").length,
      students: slice,
    });
  }

  // 3. Continuing Grade 8-10 (non-transferees, if any)
  for (const grade of ["Grade 8", "Grade 9", "Grade 10"] as const) {
    const group = allRecords
      .filter((r) => r.grade_level === grade && r.student_type !== "Transferee")
      .sort(compareStudentsAlphabetically);

    for (let i = 0, batchNum = 1; i < group.length; i += BATCH_SIZE, batchNum++) {
      const slice = group.slice(i, i + BATCH_SIZE);
      tabs.push({
        tabName: `${grade} - Batch ${batchNum}`,
        category: "Continuing Grade Level",
        batchNumber: batchNum,
        totalCount: slice.length,
        maleCount: slice.filter((s) => s.sex === "Male").length,
        femaleCount: slice.filter((s) => s.sex === "Female").length,
        students: slice,
      });
    }
  }

  return tabs;
}

export function enrollmentToSpreadsheetRow(
  record: EnrollmentRecord,
  assignedTab: string
): string[] {
  return [
    record.last_name,
    record.first_name,
    record.middle_name,
    record.extension,
    record.sex,
    record.lrn,
    record.birthdate,
    record.house_number,
    record.street,
    record.barangay,
    record.city_address,
    record.guardian_name,
    record.guardian_contact,
    record.guardian_email,
    record.grade_level,
    record.student_type,
    record.origin_school_type || "N/A",
    record.missing_psa ? "YES" : "NO",
    record.missing_sf9 ? "YES" : "NO",
    record.missing_good_moral ? "YES" : "NO",
    record.promised_submission_date || "",
    record.ticket_code,
    record.status,
    record.drive_photo_url || (record.id_photo ? "Captured (Local)" : ""),
    assignedTab,
    record.section || "To Be Assigned",
    record.room_number || "To Be Assigned",
  ];
}
