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

function buildBalancedGradeBatches(
  students: EnrollmentRecord[],
  gradeLabel: EnrollmentRecord["grade_level"],
  category: SpreadsheetTabGroup["category"],
  batchSize = BATCH_SIZE
): SpreadsheetTabGroup[] {
  if (students.length === 0) return [];
  const safeBatchSize = Math.max(20, Math.min(250, Math.round(batchSize || BATCH_SIZE)));
  const targetPerSex = Math.ceil(safeBatchSize / 2);
  const batchCount = Math.ceil(students.length / safeBatchSize);
  const maleBuckets: EnrollmentRecord[][] = Array.from(
    { length: batchCount },
    () => []
  );
  const femaleBuckets: EnrollmentRecord[][] = Array.from(
    { length: batchCount },
    () => []
  );

  const partitionSexPool = (sex: "Male" | "Female") => {
    const allSex = students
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

  // Step A: Scatter 88+ average students evenly across all batches
  const mOverflow1 = scatterRoundRobin(
    mPools.highAvg,
    maleBuckets,
    targetPerSex,
    0
  );
  const fOverflow1 = scatterRoundRobin(
    fPools.highAvg,
    femaleBuckets,
    targetPerSex,
    0
  );

  // Step B: Scatter PWD / SNED learners evenly across all batches
  const mOverflow2 = scatterRoundRobin(
    mPools.pwdSned,
    maleBuckets,
    targetPerSex,
    1 % batchCount
  );
  const fOverflow2 = scatterRoundRobin(
    fPools.pwdSned,
    femaleBuckets,
    targetPerSex,
    1 % batchCount
  );

  // Step C: Distribute remaining learners evenly
  const mOverflow3 = scatterRoundRobin(
    mPools.regular,
    maleBuckets,
    targetPerSex,
    0
  );
  const fOverflow3 = scatterRoundRobin(
    fPools.regular,
    femaleBuckets,
    targetPerSex,
    0
  );

  // Step D: Combine per batch and fill any remaining slots up to safeBatchSize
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
  scatterRoundRobin(remainingOverflow, combinedBuckets, safeBatchSize, 0);

  return combinedBuckets.map((bucket, idx) => {
    const batchStudents = bucket.sort(compareStudentsAlphabetically);
    return {
      tabName: `${gradeLabel} - Batch ${idx + 1}`,
      category,
      batchNumber: idx + 1,
      batchCapacity: safeBatchSize,
      totalCount: batchStudents.length,
      maleCount: batchStudents.filter((s) => s.sex === "Male").length,
      femaleCount: batchStudents.filter((s) => s.sex === "Female").length,
      students: batchStudents,
    };
  });
}

export type GradeBatchSizeInput =
  | number
  | Partial<Record<EnrollmentRecord["grade_level"], number>>;

function resolveGradeBatchSize(
  input: GradeBatchSizeInput | undefined,
  grade: EnrollmentRecord["grade_level"]
): number {
  if (typeof input === "number") return input;
  if (input && typeof input[grade] === "number") return input[grade]!;
  return BATCH_SIZE;
}

/**
 * Groups students strictly by Grade Level (never mixing Grades 7, 8, 9, and 10)
 * into flexible N-student balanced batches (supports <60 or >60 per grade level):
 * - Scatters students with General Average >= 88 evenly across batches of that grade.
 * - Scatters PWD / SNED learners evenly across batches of that grade.
 * - Targets balanced Male/Female split per batch.
 * - Sorts every batch alphabetically by LAST NAME (tie-break FIRST/MIDDLE).
 */
export function buildSpreadsheetTabGroups(
  allRecords: EnrollmentRecord[],
  batchSizeOrMap: GradeBatchSizeInput = BATCH_SIZE
): SpreadsheetTabGroup[] {
  const tabs: SpreadsheetTabGroup[] = [];

  // 1. Grade 7 (Priority: all Grade 7 students together, never mixed with Grades 8-10)
  const grade7Students = allRecords.filter((r) => r.grade_level === "Grade 7");
  tabs.push(
    ...buildBalancedGradeBatches(
      grade7Students,
      "Grade 7",
      "Grade 7 Priority",
      resolveGradeBatchSize(batchSizeOrMap, "Grade 7")
    )
  );

  // 2. Grades 8, 9, and 10 (each strictly separated into its own Grade batches)
  for (const grade of ["Grade 8", "Grade 9", "Grade 10"] as const) {
    const group = allRecords.filter((r) => r.grade_level === grade);
    tabs.push(
      ...buildBalancedGradeBatches(
        group,
        grade,
        "Continuing Grade Level",
        resolveGradeBatchSize(batchSizeOrMap, grade)
      )
    );
  }

  return tabs;
}

export const KEYPOP_SPREADSHEET_HEADERS = [
  "StudentID",
  "CustomID",
  "FirstName",
  "LastName",
  "GradeLevel",
  "Section",
] as const;

export function enrollmentToKeyPopRow(record: EnrollmentRecord): string[] {
  const firstName = [record.first_name, record.extension]
    .filter(Boolean)
    .join(" ")
    .trim();
  const section =
    record.section && record.section !== "To Be Assigned"
      ? record.section.trim()
      : "";
  return [
    "", // KeyPop StudentID must be blank
    record.lrn.trim(),
    firstName,
    record.last_name.trim(),
    record.grade_level,
    section,
  ];
}

export function buildKeyPopGradeGroups(allRecords: EnrollmentRecord[]): Array<{
  gradeLevel: EnrollmentRecord["grade_level"];
  rows: string[][];
  studentCount: number;
}> {
  const grades: EnrollmentRecord["grade_level"][] = [
    "Grade 7",
    "Grade 8",
    "Grade 9",
    "Grade 10",
  ];
  return grades.map((gradeLevel) => {
    const gradeStudents = allRecords
      .filter((r) => r.grade_level === gradeLevel)
      .sort(compareStudentsAlphabetically);
    return {
      gradeLevel,
      studentCount: gradeStudents.length,
      rows: [
        Array.from(KEYPOP_SPREADSHEET_HEADERS),
        ...gradeStudents.map(enrollmentToKeyPopRow),
      ],
    };
  });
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
