import fs from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { compareStudentsAlphabetically } from "./grouping";
import type { EnrollmentRecord, SpreadsheetTabGroup } from "./types";

// A4 dimensions in twips (210mm x 297mm)
const A4_WIDTH = 11906;
const A4_HEIGHT = 16838;
const MARGIN_TWIPS = 1134; // ~20mm

const SCHOOL_NAME =
  process.env.SCHOOL_NAME || "LAS PIÑAS CAA NATIONAL HIGH SCHOOL";
const SCHOOL_CONTACT =
  process.env.SCHOOL_CONTACT ||
  "Las Piñas CAA National High School • Email: 320302@deped.gov.ph";

function formatLongEnglishDate(dateStr: string): string {
  if (!dateStr || !dateStr.trim()) return "To be determined";
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const localDate = new Date(year, month, day);
    return localDate.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  return dateStr;
}

function loadLogoBuffer(): Buffer | null {
  try {
    const logoPath = path.join(
      process.cwd(),
      "public",
      "assets",
      "school-logo.png"
    );
    if (fs.existsSync(logoPath)) {
      return fs.readFileSync(logoPath);
    }
  } catch {
    // ignore missing logo
  }
  return null;
}

function buildSchoolHeader(): Header {
  const logoBuffer = loadLogoBuffer();

  const logoCellChildren: Paragraph[] = logoBuffer
    ? [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              data: logoBuffer,
              transformation: { width: 52, height: 52 },
              type: "png",
            }),
          ],
        }),
      ]
    : [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: "LOGO", bold: true, size: 16 })],
        }),
      ];

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      bottom: { style: BorderStyle.SINGLE, size: 8, color: "1E40AF" },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            children: logoCellChildren,
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: "1E40AF" },
            },
          }),
          new TableCell({
            width: { size: 86, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: "1E40AF" },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: "REPUBLIC OF THE PHILIPPINES • DEPARTMENT OF EDUCATION",
                    size: 16,
                    color: "475569",
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: SCHOOL_NAME,
                    bold: true,
                    size: 24,
                    color: "0F172A",
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { after: 80 },
                children: [
                  new TextRun({
                    text: SCHOOL_CONTACT,
                    size: 16,
                    color: "1E40AF",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return new Header({
    children: [headerTable],
  });
}

function buildSchoolFooter(docNote: string): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: {
          top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
        },
        spacing: { before: 80 },
        children: [
          new TextRun({
            text: `${docNote} • ${SCHOOL_CONTACT}`,
            size: 16,
            color: "64748B",
            italics: true,
          }),
        ],
      }),
    ],
  });
}

function makeCell(
  text: string,
  options?: {
    bold?: boolean;
    fill?: string;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    widthPct?: number;
  }
): TableCell {
  return new TableCell({
    width: options?.widthPct
      ? { size: options.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    shading: options?.fill
      ? { fill: options.fill, type: ShadingType.CLEAR, color: "auto" }
      : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        alignment: options?.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: options?.bold ?? false,
            size: 20,
            color: options?.color ?? "0F172A",
          }),
        ],
      }),
    ],
  });
}

/**
 * Generates an A4-formatted Kasunduan (.docx) for transferees with missing PSA / SF10.
 */
export async function generateKasunduanDocx(
  record: EnrollmentRecord
): Promise<Buffer> {
  const fullName = [
    `${record.last_name},`,
    record.first_name,
    record.middle_name,
    record.extension,
  ]
    .filter(Boolean)
    .join(" ");

  const fullAddress = [
    record.house_number,
    record.street,
    record.barangay,
    record.city_address,
  ]
    .filter(Boolean)
    .join(", ");

  const missingDocs: string[] = [];
  if (record.missing_psa) missingDocs.push("PSA Birth Certificate");
  if (record.missing_sf9) {
    missingDocs.push("SF9 / Learner's Report Card (Form 138)");
  }
  if (record.missing_good_moral) {
    missingDocs.push("Certificate of Good Moral Character");
  }
  const missingListText =
    missingDocs.length > 0
      ? missingDocs.join(" and ")
      : "Required Enrollment Document(s)";

  const promisedDate = formatLongEnglishDate(record.promised_submission_date);
  const todayStr = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH, height: A4_HEIGHT },
            margin: {
              top: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
            },
          },
        },
        headers: { default: buildSchoolHeader() },
        footers: {
          default: buildSchoolFooter(
            `Official Enrollment Undertaking (Ref: ${record.ticket_code})`
          ),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 160, after: 220 },
            children: [
              new TextRun({
                text: "PARENTAL UNDERTAKING AND AGREEMENT ON THE SUBMISSION OF PENDING ENROLLMENT REQUIREMENTS",
                bold: true,
                size: 28,
                color: "1E3A8A",
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `Date: ${todayStr}    |    Ticket Reference: ${record.ticket_code}`,
                size: 20,
                color: "475569",
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: "To the Office of the School Registrar, Las Piñas CAA National High School,",
                bold: true,
                size: 22,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `I, `,
                size: 21,
              }),
              new TextRun({
                text: record.guardian_name,
                bold: true,
                size: 21,
              }),
              new TextRun({
                text: `, parent/legal guardian of the learner detailed below, respectfully execute this formal Undertaking and Agreement in support of the temporary/conditional enrollment of my child at `,
                size: 21,
              }),
              new TextRun({
                text: "Las Piñas CAA National High School",
                bold: true,
                size: 21,
              }),
              new TextRun({
                text: ` for `,
                size: 21,
              }),
              new TextRun({
                text:
                  record.student_type === "Incoming Grade 7"
                    ? record.grade_level
                    : `${record.grade_level} (${record.student_type})`,
                bold: true,
                size: 21,
              }),
              new TextRun({
                text: ".",
                size: 21,
              }),
            ],
          }),

          // Student Details Table
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell("SCHOOL", {
                    bold: true,
                    fill: "EFF6FF",
                    widthPct: 35,
                  }),
                  makeCell("Las Piñas CAA National High School", {
                    bold: true,
                    widthPct: 65,
                  }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("LEARNER FULL NAME", {
                    bold: true,
                    fill: "EFF6FF",
                    widthPct: 35,
                  }),
                  makeCell(fullName, { bold: true, widthPct: 65 }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("LRN (12-Digit)", { bold: true, fill: "EFF6FF" }),
                  makeCell(record.lrn),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("GRADE LEVEL & ENROLLEE TYPE", {
                    bold: true,
                    fill: "EFF6FF",
                  }),
                  makeCell(
                    record.student_type === "Incoming Grade 7"
                      ? record.grade_level
                      : `${record.grade_level} • ${record.student_type}`
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("RESIDENTIAL ADDRESS", {
                    bold: true,
                    fill: "EFF6FF",
                  }),
                  makeCell(fullAddress),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("GUARDIAN CONTACT", {
                    bold: true,
                    fill: "EFF6FF",
                  }),
                  makeCell(
                    `${record.guardian_contact} • ${record.guardian_email}`
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("MISSING DOCUMENT(S)", {
                    bold: true,
                    fill: "FEF3C7",
                    color: "92400E",
                  }),
                  makeCell(missingListText, {
                    bold: true,
                    fill: "FFFBEB",
                    color: "92400E",
                  }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("COMMITMENT DATE", {
                    bold: true,
                    fill: "FEF3C7",
                    color: "92400E",
                  }),
                  makeCell(promisedDate, {
                    bold: true,
                    fill: "FFFBEB",
                    color: "92400E",
                  }),
                ],
              }),
            ],
          }),

          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { before: 220, after: 160 },
            children: [
              new TextRun({
                text: `I hereby promise and commit to submit the above-mentioned pending requirement(s) (${missingListText}) to the Office of the School Registrar at Las Piñas CAA National High School on or before `,
                size: 21,
              }),
              new TextRun({
                text: promisedDate,
                bold: true,
                size: 21,
              }),
              new TextRun({
                text: ". I understand that the learner's official permanent record and final clearance are subject to the complete submission and verification of these documents.",
                size: 21,
              }),
            ],
          }),

          new Paragraph({
            spacing: { after: 320 },
            children: [
              new TextRun({
                text: "Thank you very much for your kind consideration and assistance.",
                size: 21,
              }),
            ],
          }),

          // Signature Blocks
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              insideHorizontal: {
                style: BorderStyle.NONE,
                size: 0,
                color: "FFFFFF",
              },
              insideVertical: {
                style: BorderStyle.NONE,
                size: 0,
                color: "FFFFFF",
              },
            },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 48, type: WidthType.PERCENTAGE },
                    borders: {
                      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                      bottom: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      left: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      right: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                    },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 240 },
                        children: [
                          new TextRun({
                            text: "___________________________________",
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: record.guardian_name.toUpperCase(),
                            bold: true,
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: "Parent / Guardian Signature over Printed Name",
                            size: 18,
                            color: "475569",
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 4, type: WidthType.PERCENTAGE },
                    borders: {
                      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                      bottom: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      left: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      right: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                    },
                    children: [new Paragraph("")],
                  }),
                  new TableCell({
                    width: { size: 48, type: WidthType.PERCENTAGE },
                    borders: {
                      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                      bottom: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      left: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                      right: {
                        style: BorderStyle.NONE,
                        size: 0,
                        color: "FFFFFF",
                      },
                    },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 240 },
                        children: [
                          new TextRun({
                            text: "___________________________________",
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: "SCHOOL REGISTRAR / ENROLLMENT OFFICER",
                            bold: true,
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: "Received & Noted By",
                            size: 18,
                            color: "475569",
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

/**
 * Generates an A4-formatted 60-Student Male/Female Roster (.docx) matching the
 * school door-list format: LIST OF LEARNERS / SY / Section / Room / M = X F = Y T = Z
 * with side-by-side No. | NAME (Male) and No. | NAME (Female) columns.
 */
export async function generateBatchRosterDocx(
  tab: SpreadsheetTabGroup
): Promise<Buffer> {
  const males = tab.students
    .filter((s) => s.sex === "Male")
    .sort(compareStudentsAlphabetically);
  const females = tab.students
    .filter((s) => s.sex === "Female")
    .sort(compareStudentsAlphabetically);

  const maxRows = Math.max(males.length, females.length, 1);

  const assignedSections = Array.from(
    new Set(
      tab.students
        .map((s) => s.section)
        .filter((s) => s && s !== "To Be Assigned")
    )
  );
  const assignedRooms = Array.from(
    new Set(
      tab.students
        .map((s) => s.room_number)
        .filter((r) => r && r !== "To Be Assigned")
    )
  );

  const sectionLabel =
    assignedSections.length > 0
      ? assignedSections.join(" / ")
      : `${tab.tabName} (Section: To Be Assigned)`;
  const roomLabel =
    assignedRooms.length > 0
      ? `Room ${assignedRooms.join(" / ")}`
      : "Room: To Be Assigned";
  const schoolYear =
    tab.students[0]?.school_year || process.env.SCHOOL_YEAR || "SY 2027-2028";

  const formatDoorName = (s?: EnrollmentRecord): string => {
    if (!s) return "";
    const firstPart = s.extension
      ? `${s.first_name} ${s.extension}`
      : s.first_name;
    const middlePart = s.middle_name ? s.middle_name : "-";
    return `${s.last_name},${firstPart}, ${middlePart}`;
  };

  const NO_COL_DXA = 553;
  const NAME_COL_DXA = 4550;
  const TOTAL_TABLE_DXA = (NO_COL_DXA + NAME_COL_DXA) * 2; // 10206 dxa = A4 (11906) - margins (850*2)

  const makeRosterCell = (
    text: string,
    opts?: {
      bold?: boolean;
      widthDxa?: number;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      fill?: string;
    }
  ) =>
    new TableCell({
      width: opts?.widthDxa
        ? { size: opts.widthDxa, type: WidthType.DXA }
        : undefined,
      shading: opts?.fill
        ? { fill: opts.fill, type: ShadingType.CLEAR, color: "auto" }
        : undefined,
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      },
      margins: { top: 28, bottom: 28, left: 60, right: 60 },
      children: [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          children: [
            new TextRun({
              text,
              bold: opts?.bold ?? false,
              size: 17,
              color: "0F172A",
            }),
          ],
        }),
      ],
    });

  const studentRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeRosterCell("No.", { bold: true, widthDxa: NO_COL_DXA }),
        makeRosterCell("NAME", {
          bold: true,
          widthDxa: NAME_COL_DXA,
          align: AlignmentType.CENTER,
        }),
        makeRosterCell("No.", { bold: true, widthDxa: NO_COL_DXA }),
        makeRosterCell("NAME", {
          bold: true,
          widthDxa: NAME_COL_DXA,
          align: AlignmentType.CENTER,
        }),
      ],
    }),
  ];

  for (let i = 0; i < maxRows; i++) {
    const m = males[i];
    const f = females[i];
    studentRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          makeRosterCell(m ? String(i + 1) : "", { widthDxa: NO_COL_DXA }),
          makeRosterCell(formatDoorName(m), { widthDxa: NAME_COL_DXA }),
          makeRosterCell(f ? String(i + 1) : "", { widthDxa: NO_COL_DXA }),
          makeRosterCell(formatDoorName(f), { widthDxa: NAME_COL_DXA }),
        ],
      })
    );
  }

  const summaryTable = new Table({
    width: { size: 50, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeCell("ROSTER SUMMARY", {
            bold: true,
            fill: "1E3A8A",
            color: "FFFFFF",
            widthPct: 65,
          }),
          makeCell("COUNT", {
            bold: true,
            fill: "1E3A8A",
            color: "FFFFFF",
            align: AlignmentType.CENTER,
            widthPct: 35,
          }),
        ],
      }),
      new TableRow({
        children: [
          makeCell("MALE", { bold: true, fill: "EFF6FF" }),
          makeCell(String(males.length), {
            bold: true,
            align: AlignmentType.CENTER,
          }),
        ],
      }),
      new TableRow({
        children: [
          makeCell("FEMALE", { bold: true, fill: "FDF2F8" }),
          makeCell(String(females.length), {
            bold: true,
            align: AlignmentType.CENTER,
          }),
        ],
      }),
      new TableRow({
        children: [
          makeCell("TOTAL", { bold: true, fill: "E2E8F0" }),
          makeCell(String(tab.totalCount), {
            bold: true,
            fill: "E2E8F0",
            align: AlignmentType.CENTER,
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH, height: A4_HEIGHT },
            margin: {
              top: 900,
              right: 850,
              bottom: 900,
              left: 850,
            },
          },
        },
        headers: { default: buildSchoolHeader() },
        footers: {
          default: buildSchoolFooter(
            `${sectionLabel} • ${roomLabel} • ${tab.tabName}`
          ),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 20 },
            children: [
              new TextRun({
                text: "LIST OF LEARNERS",
                bold: true,
                size: 28,
                color: "0F172A",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: schoolYear,
                bold: true,
                size: 24,
                color: "0F172A",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 20 },
            children: [
              new TextRun({
                text: sectionLabel,
                bold: true,
                size: 24,
                color: "1E3A8A",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: roomLabel,
                bold: true,
                size: 20,
                color: "334155",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `M = ${males.length}    F = ${females.length}    T = ${tab.totalCount}`,
                bold: true,
                size: 20,
                color: "0F172A",
              }),
            ],
          }),
          new Table({
            width: { size: TOTAL_TABLE_DXA, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: [NO_COL_DXA, NAME_COL_DXA, NO_COL_DXA, NAME_COL_DXA],
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
              insideHorizontal: {
                style: BorderStyle.NONE,
                size: 0,
                color: "FFFFFF",
              },
              insideVertical: {
                style: BorderStyle.NONE,
                size: 0,
                color: "FFFFFF",
              },
            },
            rows: studentRows,
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
