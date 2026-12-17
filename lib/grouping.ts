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
  "PREVIOUS SCHOOL NAME",
  "PWD / SNED",
  "GENERAL AVERAGE",
  "MISSING PSA",
  "MISSING SF9 (REPORT CARD)",
  "MISSING GOOD MORAL",
  "PROMISED SUBMISSION DATE",
  "TICKET CODE",
  "STATUS",
  "EMAIL STATUS",
  "DRIVE PHOTO LINK",
  "ASSIGNED TAB",
  "SECTION",
  "ROOM NUMBER",
  "REGISTRATION SOURCE",
  "PARENT ID TYPE",
  "SCHEDULED VISIT",
  "ATTENDANCE",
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

function isHighAverage(r: EnrollmentRecord): boolean {
  const num = Number.parseFloat(r.general_average);
  return Number.isFinite(num) && num >= 88;
}

function isPwdOrSned(r: EnrollmentRecord): boolean {
  return r.pwd_sned === "PWD" || r.pwd_sned === "SNED";
}

/**
 * Distributes a pool of students evenly across `batchCount` buckets
 * using round-robin placement while respecting per-bucket max capacity.
 */
function scatterRoundRobin(
  pool: EnrollmentRecord[],
  buckets: EnrollmentRecord[][],
  maxPerBucket: number,
  startOffset = 0
): EnrollmentRecord[] {
  const overflow: EnrollmentRecord[] = [];
  const totalBuckets = buckets.length;
  if (totalBuckets === 0) return pool;

  let cursor = startOffset % totalBuckets;
  for (const student of pool) {
    let placed = false;
    for (let step = 0; step < totalBuckets; step++) {
      const idx = (cursor + step) % totalBuckets;
      if (buckets[idx].length < maxPerBucket) {
        buckets[idx].push(student);
        cursor = (idx + 1) % totalBuckets;
        placed = true;
        break;
      }
    }
    if (!placed) {
      overflow.push(student);
    }
  }
  return overflow;
}

/**
 * Groups students into 60-student tabs:
 * 1. Grade 7 Priority (non-transferee Grade 7):
 *    - Scatters students with General Average >= 88 evenly across all Grade 7 batches
 *      (so 88+ students are never concentrated in a single section).
 *    - Scatters PWD / SNED learners evenly across batches.
 *    - Targets balanced Male/Female split (30M / 30F) per 60-student batch.
 *    - Sorts every resulting batch alphabetically by LAST NAME (tie-break FIRST/MIDDLE).
 * 2. Transferees across Grades 7-10:
 *    - Grouped into 60-student tabs sorted by Grade Level, Origin School (Public/Private),
 *      and alphabetically by name.
 * 3. Continuing Grades 8-10 (non-transferees, if any):
 *    - Grouped per grade level in 60-student tabs.
 */
export function buildSpreadsheetTabGroups(
  allRecords: EnrollmentRecord[]
): SpreadsheetTabGroup[] {
  const tabs: SpreadsheetTabGroup[] = [];

  // 1. Grade 7 Priority (non-transferees)
  const grade7Priority = allRecords.filter(
    (r) => r.grade_level === "Grade 7" && r.student_type !== "Transferee"
  );

  if (grade7Priority.length > 0) {
    const batchCount = Math.ceil(grade7Priority.length / BATCH_SIZE);
    const maleBuckets: EnrollmentRecord[][] = Array.from(
      { length: batchCount },
      () => []
    );
    const femaleBuckets: EnrollmentRecord[][] = Array.from(
      { length: batchCount },
      () => []
    );

    const partitionSexPool = (sex: "Male" | "Female") => {
      const allSex = grade7Priority
        .filter((r) => r.sex === sex)
        .sort(compareStudentsAlphabetically);
      const highAvg = allSex.filter((r) => isHighAverage(r));
      const pwdSned = allSex.filter(
        (r) => !isHighAverage(r) && isPwdOrSned(r)
      );
      const regular = allSex.filter(
        (r) => !isHighAverage(r) && !isPwdOrSned(r)
      );
      return { highAvg, pwdSned, regular };
    };

    const mPools = partitionSexPool("Male");
    const fPools = partitionSexPool("Female");

    // Step A: Scatter 88+ average students evenly across all batches (aiming <= 30 per sex per batch)
    const mOverflow1 = scatterRoundRobin(
      mPools.highAvg,
      maleBuckets,
      TARGET_PER_SEX,
      0
    );
    const fOverflow1 = scatterRoundRobin(
      fPools.highAvg,
      femaleBuckets,
      TARGET_PER_SEX,
      0
    );

    // Step B: Scatter PWD / SNED learners evenly across all batches
    const mOverflow2 = scatterRoundRobin(
      mPools.pwdSned,
      maleBuckets,
      TARGET_PER_SEX,
      1 % batchCount
    );
    const fOverflow2 = scatterRoundRobin(
      fPools.pwdSned,
      femaleBuckets,
      TARGET_PER_SEX,
      1 % batchCount
    );

    // Step C: Distribute remaining learners evenly up to 30 per sex
    const mOverflow3 = scatterRoundRobin(
      mPools.regular,
      maleBuckets,
      TARGET_PER_SEX,
      0
    );
    const fOverflow3 = scatterRoundRobin(
      fPools.regular,
      femaleBuckets,
      TARGET_PER_SEX,
      0
    );

    // Step D: Combine per batch and fill any remaining slots up to 60 if one sex has < 30
    const combinedBuckets: EnrollmentRecord[][] = Array.from(
      { length: batchCount },
      (_, idx) => [...maleBuckets[idx], ...femaleBuckets[idx]]
    );

    const remainingOverflow = [
      ...mOverflow1,
      ...mOverflow2,
      ...mOverflow3,
      ...fOverflow1,
      ...fOverflow2,
      ...fOverflow3,
    ];
    scatterRoundRobin(remainingOverflow, combinedBuckets, BATCH_SIZE, 0);

    for (let idx = 0; idx < combinedBuckets.length; idx++) {
      const batchStudents = combinedBuckets[idx].sort(
        compareStudentsAlphabetically
      );
      tabs.push({
        tabName: `Grade 7 - Batch ${idx + 1}`,
        category: "Grade 7 Priority",
        batchNumber: idx + 1,
        totalCount: batchStudents.length,
        maleCount: batchStudents.filter((s) => s.sex === "Male").length,
        femaleCount: batchStudents.filter((s) => s.sex === "Female").length,
        students: batchStudents,
      });
    }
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

  for (
    let i = 0, batchNum = 1;
    i < transferees.length;
    i += BATCH_SIZE, batchNum++
  ) {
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

    for (
      let i = 0, batchNum = 1;
      i < group.length;
      i += BATCH_SIZE, batchNum++
    ) {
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
    record.origin_school_name || "",
    record.pwd_sned || "None",
    record.general_average || "",
    record.missing_psa ? "YES" : "NO",
    record.missing_sf9 ? "YES" : "NO",
    record.missing_good_moral ? "YES" : "NO",
    record.promised_submission_date || "",
    record.ticket_code,
    record.status,
    record.email_status || "Queued",
    record.drive_photo_url || (record.id_photo ? "Captured (Local)" : ""),
    assignedTab,
    record.section || "To Be Assigned",
    record.room_number || "To Be Assigned",
    record.registration_source || "Direct / Walk-In",
    record.parent_id_type || "",
    record.scheduled_visit_date || "",
    record.attendance_status || "Pending Schedule",
  ];
}
