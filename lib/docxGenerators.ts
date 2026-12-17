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
  "Office of the School Registrar • Email: 320302@deped.gov.ph";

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
                text: `${record.grade_level} (${record.student_type})`,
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
                  makeCell(`${record.grade_level} • ${record.student_type}`),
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
 * Generates an A4-formatted 60-Student Male/Female Roster (.docx) for a batch tab.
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

  const formatStudentLine = (idx: number, s?: EnrollmentRecord): string => {
    if (!s) return "";
    const mi = s.middle_name ? ` ${s.middle_name.charAt(0)}.` : "";
    const ext = s.extension ? ` ${s.extension}` : "";
    const extra =
      s.student_type === "Transferee"
        ? ` (${s.grade_level}${
            s.origin_school_type ? ` - ${s.origin_school_type}` : ""
          })`
        : "";
    return `${idx + 1}. ${s.last_name}, ${s.first_name}${mi}${ext}${extra}`;
  };

  const studentRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell(`MALE (${males.length})`, {
          bold: true,
          fill: "DBEAFE",
          color: "1E3A8A",
          align: AlignmentType.CENTER,
          widthPct: 50,
        }),
        makeCell(`FEMALE (${females.length})`, {
          bold: true,
          fill: "FCE7F3",
          color: "831843",
          align: AlignmentType.CENTER,
          widthPct: 50,
        }),
      ],
    }),
  ];

  for (let i = 0; i < maxRows; i++) {
    const rowFill = i % 2 === 1 ? "F8FAFC" : undefined;
    studentRows.push(
      new TableRow({
        children: [
          makeCell(formatStudentLine(i, males[i]), {
            fill: rowFill,
            widthPct: 50,
          }),
          makeCell(formatStudentLine(i, females[i]), {
            fill: rowFill,
            widthPct: 50,
          }),
        ],
      })
    );
  }

  const summaryTable = new Table({
    width: { size: 55, type: WidthType.PERCENTAGE },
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
              top: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
            },
          },
        },
        headers: { default: buildSchoolHeader() },
        footers: {
          default: buildSchoolFooter(`${tab.tabName} • Official Batch Roster`),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 140, after: 40 },
            children: [
              new TextRun({
                text: tab.tabName.toUpperCase(),
                bold: true,
                size: 28,
                color: "0F172A",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `${tab.category} • Generated ${new Date().toLocaleDateString()}`,
                size: 18,
                color: "475569",
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: studentRows,
          }),
          new Paragraph({
            spacing: { before: 240, after: 100 },
            children: [
              new TextRun({
                text: `Summary: MALE - ${males.length}  |  FEMALE - ${females.length}  |  TOTAL = ${tab.totalCount}`,
                bold: true,
                size: 20,
                color: "1E3A8A",
              }),
            ],
          }),
          summaryTable,
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
