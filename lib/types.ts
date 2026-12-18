export type SexOption = "Male" | "Female";

export type GradeLevel = "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10";

export type StudentType =
  | "Incoming Grade 7"
  | "Continuing / Regular (eCD)"
  | "Transferee"
  | "Balik-Aral"
  | "Open High School Program (OHSP)";

export type OriginSchoolType = "Public School" | "Private School";

export type PwdSnedType = "None" | "PWD" | "SNED";

export type ParentIdType =
  | "National ID (PhilSys)"
  | "Driver's License (LTO)"
  | "Passport"
  | "PRC ID"
  | "Postal ID"
  | "UMID (Unified Multi-Purpose ID)"
  | "SSS ID"
  | "Pag-IBIG Loyalty Card"
  | "TIN ID (BIR)"
  | "PhilHealth ID"
  | "GSIS eCard"
  | "Voter's ID (COMELEC)"
  | "Senior Citizen ID (OSCA)"
  | "PWD ID"
  | "NBI Clearance"
  | "Police Clearance ID"
  | "Barangay ID"
  | "Solo Parent ID"
  | "OWWA / OFW eCard"
  | "IBP ID"
  | "UMID / SSS ID"
  | "Voter's ID"
  | "Senior Citizen / PWD ID";

export type RegistrationSource = "Direct / Walk-In" | "Official FB Post Link";

export type AttendanceStatus = "Pending Schedule" | "Scheduled" | "Showed Up" | "No Show";

export type EnrollmentStatus = "Enrolled" | "Temporarily Enrolled" | "Pending";

export interface EnrollmentRecord {
  id: number;
  ticket_code: string;
  last_name: string;
  first_name: string;
  middle_name: string;
  extension: string;
  sex: SexOption;
  lrn: string;
  birthdate: string;
  house_number: string;
  street: string;
  barangay: string;
  city_address: string;
  guardian_name: string;
  guardian_contact: string;
  guardian_email: string;
  grade_level: GradeLevel;
  student_type: StudentType;
  origin_school_type: OriginSchoolType | "";
  origin_school_name: string;
  pwd_sned: PwdSnedType;
  general_average: string;
  missing_psa: boolean;
  missing_sf9: boolean;
  missing_good_moral: boolean;
  promised_submission_date: string;
  id_photo: string;
  drive_photo_id: string;
  drive_photo_url: string;
  drive_folder_id: string;
  assigned_tab: string;
  section: string;
  room_number: string;
  school_year: string;
  registration_source: RegistrationSource;
  scheduled_visit_date: string;
  attendance_status: AttendanceStatus;
  parent_id_type: ParentIdType | "";
  parent_id_front: string;
  parent_id_back: string;
  psa_page1: string;
  psa_page2: string;
  privacy_accepted: boolean;
  status: EnrollmentStatus;
  email_status: string;
  created_at: string;
  updated_at: string;
}

export interface SpreadsheetTabGroup {
  tabName: string;
  category: "Grade 7 Priority" | "Transferees" | "Continuing Grade Level";
  batchNumber: number;
  batchCapacity?: number;
  totalCount: number;
  maleCount: number;
  femaleCount: number;
  students: EnrollmentRecord[];
}

export interface DriveSyncSummary {
  mode: "google-api" | "local-mirror";
  schoolYear: string;
  rootFolderName: string;
  rootFolderId?: string;
  rootFolderUrl?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  foldersCreated: string[];
  tabsSynced: Array<{
    tabName: string;
    rowCount: number;
    maleCount: number;
    femaleCount: number;
  }>;
  photosUploaded: number;
  docsUploaded?: number;
  message: string;
  syncedAt: string;
}

export interface EnrollmentFormPayload {
  last_name: string;
  first_name: string;
  middle_name: string;
  extension: string;
  sex: SexOption;
  lrn: string;
  birthdate: string;
  house_number: string;
  street: string;
  barangay: string;
  city_address: string;
  guardian_name: string;
  guardian_contact: string;
  guardian_email: string;
  grade_level: GradeLevel;
  student_type: StudentType;
  origin_school_type: OriginSchoolType | "";
  origin_school_name: string;
  pwd_sned: PwdSnedType;
  general_average: string;
  missing_psa: boolean;
  missing_sf9: boolean;
  missing_good_moral: boolean;
  promised_submission_date: string;
  id_photo: string;
  registration_source?: RegistrationSource;
  parent_id_type?: ParentIdType | "";
  parent_id_front?: string;
  parent_id_back?: string;
  psa_page1?: string;
  psa_page2?: string;
  privacy_accepted?: boolean;
}

export interface EnrollmentStats {
  total: number;
  byGrade: Record<GradeLevel, number>;
  incomingGrade7: number;
  transferees: number;
  withMissingDocs: number;
  byStatus: Record<EnrollmentStatus, number>;
}
