"use client";

import React, { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Pencil,
  QrCode,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Unlock,
  User,
  Users,
  X,
} from "lucide-react";
import SpreadsheetTabsPanel from "./SpreadsheetTabsPanel";
import AdminEditModal from "./AdminEditModal";
import StudentQrModal from "./StudentQrModal";
import StudentProfileModal from "./StudentProfileModal";
import AdminWalkthroughTour from "./AdminWalkthroughTour";
import { useFeedback } from "./FeedbackProvider";
import { formatReadableDate, resolveStudentPhotoSrc } from "@/lib/photoUtils";
import type {
  DriveSyncSummary,
  EnrollmentRecord,
  EnrollmentStats,
  EnrollmentStatus,
  SpreadsheetTabGroup,
} from "@/lib/types";

interface RegistrarDashboardProps {
  refreshTrigger: number;
  userRole?: string;
  onViewTicket: (record: EnrollmentRecord) => void;
  onSessionExpired?: () => void;
}

export default function RegistrarDashboard({
  refreshTrigger,
  userRole = "admin",
  onViewTicket,
  onSessionExpired,
}: RegistrarDashboardProps) {
  const { toast, confirm } = useFeedback();
  const [records, setRecords] = useState<EnrollmentRecord[]>([]);
  const [stats, setStats] = useState<EnrollmentStats | null>(null);
  const [tabsSummary, setTabsSummary] = useState<SpreadsheetTabGroup[]>([]);
  const [lastSync, setLastSync] = useState<DriveSyncSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"records" | "fb-post" | "tabs">(
    "records"
  );
  const [editingRecord, setEditingRecord] = useState<EnrollmentRecord | null>(
    null
  );
  const [profileRecord, setProfileRecord] = useState<EnrollmentRecord | null>(
    null
  );
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [deskPinModal, setDeskPinModal] = useState<{
    studentName: string;
    lrn: string;
    url: string;
    scanUrl: string;
    qrDataUrl: string;
    pin: string;
    expiresInMinutes: number;
  } | null>(null);
  const [devPassModalOpen, setDevPassModalOpen] = useState(false);
  const [devInfoModalOpen, setDevInfoModalOpen] = useState(false);
  const [specialProgramsUnlocked, setSpecialProgramsUnlocked] = useState(false);
  const [togglingSpecialLock, setTogglingSpecialLock] = useState(false);
  const [newAdminPass, setNewAdminPass] = useState("");
  const [confirmAdminPass, setConfirmAdminPass] = useState("");
  const [savingAdminPass, setSavingAdminPass] = useState(false);

  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [missingDocsOnly, setMissingDocsOnly] = useState(false);
  const [openGrades, setOpenGrades] = useState<Record<string, boolean>>({
    "Grade 7": true,
    "Grade 8": true,
    "Grade 9": true,
    "Grade 10": true,
  });

  const toggleGradeOpen = (grade: string) => {
    setOpenGrades((prev) => ({ ...prev, [grade]: !prev[grade] }));
  };

  const setAllGradesOpen = (isOpen: boolean) => {
    setOpenGrades({
      "Grade 7": isOpen,
      "Grade 8": isOpen,
      "Grade 9": isOpen,
      "Grade 10": isOpen,
    });
  };

  const handleCopyVerifyLink = async (
    record: EnrollmentRecord,
    which: "parent" | "registrar"
  ) => {
    try {
      const res = await fetch(
        `/api/enrollments/${record.id}/verify-links?lrn=${encodeURIComponent(
          record.lrn
        )}&ticket=${encodeURIComponent(record.ticket_code)}`
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Link Error",
          message: data.error || "Could not generate link.",
        });
        return;
      }
      const url =
        which === "parent" ? data.parentVerifyUrl : data.registrarVerifyUrl;
      const pin = which === "parent" ? data.parentPin : data.registrarPin;
      const scanUrl = `${url}&pin=${encodeURIComponent(pin)}`;
      const qrDataUrl = await QRCode.toDataURL(scanUrl, {
        width: 320,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      setDeskPinModal({
        studentName: `${record.last_name}, ${record.first_name}`,
        lrn: record.lrn,
        url,
        scanUrl,
        qrDataUrl,
        pin,
        expiresInMinutes: data.expiresInMinutes ?? 15,
      });
      navigator.clipboard?.writeText(scanUrl).catch(() => {});
      toast({
        type: "success",
        title: `Verify QR & Link Ready (PIN: ${pin})`,
        message: `Valid for ${data.expiresInMinutes} mins.`,
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to copy link.",
      });
    }
  };

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (gradeFilter !== "All") params.set("gradeLevel", gradeFilter);
      if (typeFilter !== "All") params.set("studentType", typeFilter);
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (missingDocsOnly) params.set("missingDocsOnly", "true");

      const enrollRes = await fetch(`/api/enrollments?${params.toString()}`);

      if (enrollRes.status === 401) {
        onSessionExpired?.();
        return;
      }

      if (enrollRes.ok) {
        const d = await enrollRes.json();
        setRecords(d.enrollments ?? []);
        if (d.stats) setStats(d.stats);
        if (d.tabs) setTabsSummary(d.tabs);
        if (d.lastSync !== undefined) setLastSync(d.lastSync ?? null);
      }
    } catch (err) {
      console.error("Failed to fetch dashboard:", err);
    } finally {
      setLoading(false);
    }
  }, [search, gradeFilter, typeFilter, statusFilter, missingDocsOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDashboard(false);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchDashboard, refreshTrigger]);

  useEffect(() => {
    fetch("/api/settings/special-programs")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.unlocked === "boolean") {
          setSpecialProgramsUnlocked(d.unlocked);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleSpecialProgramsLock = async () => {
    setTogglingSpecialLock(true);
    const nextUnlocked = !specialProgramsUnlocked;
    try {
      const res = await fetch("/api/settings/special-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unlocked: nextUnlocked }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Lock Update Failed",
          message: data.error || "Could not update lock setting.",
        });
        return;
      }
      setSpecialProgramsUnlocked(Boolean(data.unlocked));
      toast({
        type: data.unlocked ? "success" : "info",
        title: data.unlocked
          ? "Balik-Aral & OHSP Unlocked"
          : "Balik-Aral & OHSP Locked",
        message: data.unlocked
          ? "Parents and students can now select Balik-Aral and Open High School (OHSP)."
          : "Balik-Aral and Open High School (OHSP) are now locked on all public forms.",
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to toggle Balik-Aral & OHSP lock.",
      });
    } finally {
      setTogglingSpecialLock(false);
    }
  };

  // Silent background refresh when returning to the tab (no loading spinner)
  useEffect(() => {
    if (viewMode !== "records" || editingRecord) return;

    const handleFocus = () => {
      fetchDashboard(true);
    };
    window.addEventListener("focus", handleFocus);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchDashboard(true);
      }
    }, 15000);

    return () => {
      window.removeEventListener("focus", handleFocus);
      clearInterval(interval);
    };
  }, [fetchDashboard, viewMode, editingRecord]);

  const activeSourceRecords =
    viewMode === "fb-post"
      ? records.filter(
          (r) => r.registration_source === "Official FB Post Link"
        )
      : records;

  const gradeLevels = ["Grade 7", "Grade 8", "Grade 9", "Grade 10"] as const;
  const groupedByGrade = gradeLevels
    .map((grade) => ({
      grade,
      students: activeSourceRecords.filter((r) => r.grade_level === grade),
    }))
    .filter((g) => g.students.length > 0);

  const handleStatusChange = async (id: number, status: EnrollmentStatus) => {
    // Optimistic UI update so status changes feel instantaneous
    setRecords((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r))
    );
    const res = await fetch(`/api/enrollments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast({
        type: "success",
        title: "Status Updated",
        message: `Learner marked as ${status}.`,
      });
      fetchDashboard(true);
    } else {
      fetchDashboard(true);
      toast({
        type: "error",
        title: "Update Failed",
        message: "Could not update enrollment status.",
      });
    }
  };

  const handleClearMissingDoc = async (
    record: EnrollmentRecord,
    field: "missing_psa" | "missing_sf9" | "missing_good_moral"
  ) => {
    const docLabel =
      field === "missing_psa"
        ? "PSA Birth Certificate"
        : field === "missing_sf9"
        ? "SF9 (Report Card)"
        : "Good Moral Certificate";
    const willBeComplete =
      (field === "missing_psa" ? false : record.missing_psa) === false &&
      (field === "missing_sf9" ? false : record.missing_sf9) === false &&
      (field === "missing_good_moral" ? false : record.missing_good_moral) ===
        false;

    const ok = await confirm({
      title: `Mark ${docLabel} as Submitted?`,
      message: willBeComplete
        ? `Confirm that ${record.last_name}, ${record.first_name} has submitted their ${docLabel}. All documents will be complete and status will automatically become ENROLLED.`
        : `Confirm that ${record.last_name}, ${record.first_name} has submitted their ${docLabel}.`,
      confirmLabel: "Mark Submitted",
      tone: "primary",
    });
    if (!ok) return;

    const res = await fetch(`/api/enrollments/${record.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: false }),
    });
    if (res.ok) {
      toast({
        type: "success",
        title: willBeComplete ? "Promoted to Enrolled!" : "Document Verified",
        message: willBeComplete
          ? `${docLabel} submitted — ${record.last_name}, ${record.first_name} is now ENROLLED.`
          : `${docLabel} marked as submitted.`,
      });
      fetchDashboard();
    } else {
      toast({
        type: "error",
        title: "Update Failed",
        message: `Failed to update ${docLabel}.`,
      });
    }
  };

  const handlePromoteToEnrolled = async (record: EnrollmentRecord) => {
    const hasMissing =
      record.missing_psa || record.missing_sf9 || record.missing_good_moral;
    const ok = await confirm({
      title: "Mark Student as ENROLLED?",
      message: hasMissing
        ? `${record.last_name}, ${record.first_name} still has pending PSA / SF9 / Good Moral requirements. Confirming will mark all requirements as submitted and change status from ${record.status} to ENROLLED.`
        : `Confirm changing ${record.last_name}, ${record.first_name} from ${record.status} to ENROLLED.`,
      confirmLabel: "Promote to ENROLLED",
      tone: "primary",
    });
    if (!ok) return;

    const res = await fetch(`/api/enrollments/${record.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        missing_psa: false,
        missing_sf9: false,
        missing_good_moral: false,
        status: "Enrolled",
      }),
    });
    if (res.ok) {
      toast({
        type: "success",
        title: "Student ENROLLED!",
        message: `${record.last_name}, ${record.first_name} is now officially ENROLLED and synced.`,
      });
      fetchDashboard();
    } else {
      toast({
        type: "error",
        title: "Promotion Failed",
        message: "Could not update enrollment status.",
      });
    }
  };

  const handleDelete = async (id: number, lrn: string, name: string) => {
    const ok = await confirm({
      title: "Delete Enrollment Record?",
      message: `Are you sure you want to permanently delete ${name} (LRN: ${lrn})? This will remove them from Google Drive & Sheets and automatically fill/re-sort the 60-student batch lists.`,
      confirmLabel: "Delete & Sync",
      tone: "danger",
    });
    if (!ok) return;

    const res = await fetch(
      `/api/enrollments/${id}?lrn=${encodeURIComponent(lrn)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      toast({
        type: "success",
        title: "Deleted & Synced to Drive!",
        message: `Removed ${name} from database, Drive, and Sheets, and re-balanced batch lists.`,
      });
      fetchDashboard();
    } else {
      const errData = await res.json().catch(() => ({}));
      toast({
        type: "error",
        title: "Delete Failed",
        message: errData.error || "Could not delete enrollment record.",
      });
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "TICKET CODE",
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
      "STATUS",
    ];

    const escapeCsv = (val: string | boolean) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = records.map((r) =>
      [
        r.ticket_code,
        r.last_name,
        r.first_name,
        r.middle_name,
        r.extension,
        r.sex,
        r.lrn,
        r.birthdate,
        r.house_number,
        r.street,
        r.barangay,
        r.city_address,
        r.guardian_name,
        r.guardian_contact,
        r.guardian_email,
        r.grade_level,
        r.student_type,
        r.origin_school_type,
        r.origin_school_name,
        r.pwd_sned || "None",
        r.general_average || "",
        r.missing_psa ? "YES" : "NO",
        r.missing_sf9 ? "YES" : "NO",
        r.missing_good_moral ? "YES" : "NO",
        r.promised_submission_date,
        r.status,
      ]
        .map(escapeCsv)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jhs-enrollments-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      type: "success",
      title: "CSV Exported",
      message: `Exported ${records.length} enrollment record(s).`,
    });
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      {stats && (
        <div
          data-tour="kpi-cards"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div className="rounded-xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Total Enrollees</span>
              <Users className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
              {stats.total}
            </p>
          </div>

          {(["Grade 7", "Grade 8", "Grade 9", "Grade 10"] as const).map(
            (grade) => (
              <div
                key={grade}
                className="rounded-xl border border-slate-200/90 bg-white/95 p-4 shadow-sm"
              >
                <span className="text-xs font-semibold text-slate-500">
                  {grade}
                </span>
                <p className="mt-1.5 text-2xl font-extrabold text-blue-700">
                  {stats.byGrade[grade]}
                </p>
              </div>
            )
          )}

          <div className="rounded-xl border border-amber-200 bg-amber-50/95 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
              <span>Missing Docs</span>
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-amber-900">
              {stats.withMissingDocs}
            </p>
          </div>
        </div>
      )}

      {/* Desktop / Laptop Only: Grades 7-10 Enrollees Bar Graph */}
      {stats && (
        <div className="hidden lg:block rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                Enrollees Distribution by Grade Level (Grades 7–10)
              </h3>
              <p className="text-xs text-slate-500">
                Live breakdown across all Junior High School grade levels • Total:{" "}
                <strong className="text-slate-800">{stats.total}</strong>{" "}
                learner(s)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="h-3 w-3 rounded-sm bg-emerald-500" /> Grade 7
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <span className="h-3 w-3 rounded-sm bg-amber-400" /> Grade 8
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-700">
                <span className="h-3 w-3 rounded-sm bg-rose-500" /> Grade 9
              </span>
              <span className="inline-flex items-center gap-1.5 text-blue-700">
                <span className="h-3 w-3 rounded-sm bg-blue-600" /> Grade 10
              </span>
            </div>
          </div>

          {(() => {
            const chartItems = [
              {
                grade: "Grade 7" as const,
                count: stats.byGrade["Grade 7"] || 0,
                barClass:
                  "bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-emerald-200",
                badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
              },
              {
                grade: "Grade 8" as const,
                count: stats.byGrade["Grade 8"] || 0,
                barClass:
                  "bg-gradient-to-t from-amber-500 to-yellow-300 shadow-amber-200",
                badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
              },
              {
                grade: "Grade 9" as const,
                count: stats.byGrade["Grade 9"] || 0,
                barClass:
                  "bg-gradient-to-t from-rose-600 to-red-400 shadow-rose-200",
                badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
              },
              {
                grade: "Grade 10" as const,
                count: stats.byGrade["Grade 10"] || 0,
                barClass:
                  "bg-gradient-to-t from-blue-700 to-blue-500 shadow-blue-200",
                badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
              },
            ];
            const maxVal = Math.max(1, ...chartItems.map((c) => c.count));

            return (
              <div className="relative rounded-xl border border-slate-100 bg-slate-50/70 px-6 pb-4 pt-8">
                {/* Subtle horizontal gridlines */}
                <div className="pointer-events-none absolute inset-x-6 bottom-12 top-8 flex flex-col justify-between">
                  <div className="border-b border-dashed border-slate-200/80" />
                  <div className="border-b border-dashed border-slate-200/80" />
                  <div className="border-b border-dashed border-slate-200/80" />
                  <div className="border-b border-slate-300" />
                </div>

                <div className="relative grid grid-cols-4 gap-8">
                  {chartItems.map((item) => {
                    const heightPct =
                      item.count === 0
                        ? 4
                        : Math.max(12, Math.round((item.count / maxVal) * 100));
                    const sharePct =
                      stats.total > 0
                        ? Math.round((item.count / stats.total) * 100)
                        : 0;
                    return (
                      <div
                        key={item.grade}
                        className="flex flex-col items-center"
                      >
                        <div className="flex h-44 w-full items-end justify-center">
                          <div className="flex w-20 flex-col items-center">
                            <span
                              className={`mb-2 rounded-full border px-2.5 py-0.5 text-xs font-extrabold shadow-2xs ${item.badgeClass}`}
                            >
                              {item.count} ({sharePct}%)
                            </span>
                            <div
                              className={`w-16 rounded-t-xl shadow-md transition-all duration-500 ${item.barClass}`}
                              style={{ height: `${Math.round(heightPct * 1.4)}px` }}
                            />
                          </div>
                        </div>
                        <span className="mt-2.5 text-xs font-extrabold uppercase tracking-wide text-slate-700">
                          {item.grade}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Admin Verification & Quick Actions Overview */}
      <div
        data-tour="quick-panels"
        className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {/* Panel 1: Grade 7 Priority Batches */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800">
              Grade 7 Priority Batches
            </h3>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              60/tab • M/F Balanced
            </span>
          </div>
          {tabsSummary.filter((t) => t.category === "Grade 7 Priority")
            .length === 0 ? (
            <p className="text-xs text-slate-500">No Grade 7 batches yet.</p>
          ) : (
            <div className="space-y-2">
              {tabsSummary
                .filter((t) => t.category === "Grade 7 Priority")
                .map((t) => (
                  <div
                    key={t.tabName}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">
                        {t.tabName}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {t.totalCount}/60 ({t.maleCount}M / {t.femaleCount}F)
                      </span>
                    </div>
                    <a
                      href={`/api/tabs/roster?tab=${encodeURIComponent(
                        t.tabName
                      )}`}
                      download
                      className="inline-flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                    >
                      <FileText className="h-3 w-3" /> Roster
                    </a>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Panel 2: Grades 8–10 Batches (Separated by Grade Level) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Grades 8–10 Batches
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Transferees — Public:{" "}
              {
                records.filter(
                  (r) =>
                    r.student_type === "Transferee" &&
                    r.origin_school_type === "Public School"
                ).length
              }{" "}
              • Private:{" "}
              {
                records.filter(
                  (r) =>
                    r.student_type === "Transferee" &&
                    r.origin_school_type === "Private School"
                ).length
              }
            </span>
          </div>
          {tabsSummary.filter((t) => t.category !== "Grade 7 Priority")
            .length === 0 ? (
            <p className="text-xs text-slate-500">
              No Grade 8–10 batches yet.
            </p>
          ) : (
            <div className="space-y-2">
              {tabsSummary
                .filter((t) => t.category !== "Grade 7 Priority")
                .map((t) => (
                  <div
                    key={t.tabName}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">
                        {t.tabName}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {t.totalCount}/60 ({t.maleCount}M / {t.femaleCount}F)
                      </span>
                    </div>
                    <a
                      href={`/api/tabs/roster?tab=${encodeURIComponent(
                        t.tabName
                      )}`}
                      download
                      className="inline-flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                    >
                      <FileText className="h-3 w-3" /> Roster
                    </a>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Panel 3: Missing PSA/SF10 Kasunduan & Drive Links */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900">
              Kasunduan &amp; Drive Links
            </h3>
            <div className="flex items-center gap-2">
              {lastSync?.rootFolderUrl && (
                <a
                  href={lastSync.rootFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  Drive Folder <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {lastSync?.spreadsheetUrl ? (
                <a
                  href={lastSync.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  Google Sheet <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                !lastSync?.rootFolderUrl && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <FolderOpen className="h-3 w-3" /> Local Mirror
                  </span>
                )
              )}
            </div>
          </div>
          {records.filter(
            (r) => r.missing_psa || r.missing_sf9 || r.missing_good_moral
          ).length === 0 ? (
            <p className="text-xs text-slate-500">
              All enrollees have complete PSA, SF9 &amp; Good Moral documents.
            </p>
          ) : (
            <div className="max-h-32 space-y-1.5 overflow-y-auto pr-1">
              {records
                .filter(
                  (r) => r.missing_psa || r.missing_sf9 || r.missing_good_moral
                )
                .slice(0, 5)
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 truncate pr-2">
                      <span className="font-semibold text-slate-800">
                        {r.last_name}, {r.first_name}
                      </span>
                      <span className="ml-1.5 text-[11px] text-amber-800">
                        Due:{" "}
                        {formatReadableDate(r.promised_submission_date) ||
                          "TBD"}
                      </span>
                    </div>
                    <a
                      href={`/api/enrollments/${r.id}/kasunduan`}
                      download
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-700"
                    >
                      <FileText className="h-3 w-3" /> .docx
                    </a>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Responsive Navigation Tabs + Admin Action Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-sm sm:p-4">
        <div
          data-tour="view-tabs"
          className="grid grid-cols-1 gap-1.5 rounded-xl bg-slate-100/90 p-1.5 sm:grid-cols-3"
          role="tablist"
          aria-label="Dashboard Views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "records"}
            onClick={() => setViewMode("records")}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition sm:text-sm ${
              viewMode === "records"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate">All Enrollees</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "fb-post"}
            onClick={() => setViewMode("fb-post")}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition sm:text-sm ${
              viewMode === "fb-post"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate">
              FB Post Link (
              {
                records.filter(
                  (r) => r.registration_source === "Official FB Post Link"
                ).length
              }
              )
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "tabs"}
            onClick={() => setViewMode("tabs")}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition sm:text-sm ${
              viewMode === "tabs"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
            }`}
          >
            <Table2 className="h-4 w-4 shrink-0" />
            <span className="truncate">60-Student Tabs &amp; Drive</span>
          </button>
        </div>

        <div
          data-tour="qr-fb-actions"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center lg:justify-end"
        >
          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-100 sm:text-sm"
          >
            <Compass className="h-4 w-4 shrink-0" />
            <span className="truncate">How to Use</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const fbUrl = `${window.location.origin}/social-register`;
              await navigator.clipboard.writeText(fbUrl);
              toast({
                type: "success",
                title: "Official FB Post Link Copied!",
                message: fbUrl,
              });
            }}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 shadow-xs transition hover:bg-blue-100 sm:text-sm"
          >
            <Copy className="h-4 w-4 shrink-0" />
            <span className="truncate">Copy FB Link</span>
          </button>
          {userRole === "developer" && (
            <button
              type="button"
              onClick={() => setDevPassModalOpen(true)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-purple-800 sm:text-sm"
            >
              <KeyRound className="h-4 w-4 shrink-0" />
              <span className="truncate">Admin Password</span>
            </button>
          )}
          <button
            type="button"
            disabled={togglingSpecialLock}
            onClick={handleToggleSpecialProgramsLock}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-xs transition sm:text-sm ${
              specialProgramsUnlocked
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
            }`}
            title="Lock or unlock Balik-Aral and Open High School Program (OHSP) on all enrollment forms"
          >
            {specialProgramsUnlocked ? (
              <Unlock className="h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <Lock className="h-4 w-4 shrink-0 text-amber-700" />
            )}
            <span className="truncate">
              {specialProgramsUnlocked
                ? "Balik-Aral & OHSP: Open"
                : "Unlock Balik-Aral & OHSP"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-800 sm:col-span-1 sm:text-sm"
          >
            <QrCode className="h-4 w-4 shrink-0" />
            <span className="truncate">Create Student QR</span>
          </button>
        </div>
      </div>

      {viewMode === "tabs" ? (
        <div data-tour="tabs-panel">
          <SpreadsheetTabsPanel refreshTrigger={refreshTrigger} />
        </div>
      ) : (
        <>

      {/* Search & Filters Card */}
      <div
        data-tour="search-filters"
        className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by LRN or LAST NAME (e.g. 120232562323 or DAPITAN)..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              aria-label="Filter by Grade Level"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="All">All Grades</option>
              <option value="Grade 7">Grade 7</option>
              <option value="Grade 8">Grade 8</option>
              <option value="Grade 9">Grade 9</option>
              <option value="Grade 10">Grade 10</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by Student Type"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="All">All Types</option>
              <option value="Incoming Grade 7">Incoming Grade 7</option>
              <option value="Continuing / Regular (eCD)">
                Continuing / Regular (eCD)
              </option>
              <option value="Transferee">Transferee</option>
              <option value="Balik-Aral">Balik-Aral</option>
              <option value="Open High School Program (OHSP)">
                Open High School Program (OHSP)
              </option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by Status"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="All">All Status</option>
              <option value="Enrolled">Enrolled</option>
              <option value="Temporarily Enrolled">Temporarily Enrolled</option>
              <option value="Pending">Pending</option>
            </select>

            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={missingDocsOnly}
                onChange={(e) => setMissingDocsOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-amber-600"
              />
              Missing Docs
            </label>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={records.length === 0}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:col-span-1"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* Records List Grouped by Grade Level (Collapsible Hide / Open) */}
      <div data-tour="student-roster" className="space-y-4">
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 py-14 text-sm text-slate-500 shadow-sm">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            Loading enrollment records...
          </div>
        ) : groupedByGrade.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white/95 py-14 text-center text-sm text-slate-500 shadow-sm">
            No enrollment records match the current search or filters.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-slate-600">
                {viewMode === "fb-post" ? (
                  <span className="text-sm font-extrabold text-blue-900">
                    List of Students Registered through Official FB Post Link (
                    {activeSourceRecords.length})
                  </span>
                ) : (
                  <>
                    Showing <strong>{activeSourceRecords.length}</strong>{" "}
                    enrollee(s) arranged by Grade Level
                  </>
                )}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllGradesOpen(true)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Open All Grades
                </button>
                <button
                  type="button"
                  onClick={() => setAllGradesOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hide All Grades
                </button>
              </div>
            </div>

            {groupedByGrade.map(({ grade, students }) => {
              const isOpen = search.trim() ? true : Boolean(openGrades[grade]);
              return (
                <div
                  key={grade}
                  className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => toggleGradeOpen(grade)}
                    className="flex w-full items-center justify-between bg-slate-50/90 px-5 py-3.5 text-left transition hover:bg-slate-100/80"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-base font-extrabold text-slate-900">
                        {grade}
                      </span>
                      <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-800">
                        {students.length} student
                        {students.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                      {isOpen ? (
                        <>
                          Hide <ChevronUp className="h-4 w-4" />
                        </>
                      ) : (
                        <>
                          Open <ChevronDown className="h-4 w-4" />
                        </>
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <>
                      {/* Mobile & Tablet Card View */}
                      <div className="divide-y divide-slate-200 md:hidden">
                        {students.map((r) => {
                          const thumbSrc = resolveStudentPhotoSrc(
                            r.id_photo,
                            r.drive_photo_url
                          );
                          return (
                            <div key={r.id} className="space-y-3 p-4">
                              <div className="flex items-start justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={() => setProfileRecord(r)}
                                  className="flex items-center gap-3 text-left group"
                                  title="Tap to open student profile"
                                >
                                  {thumbSrc ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={thumbSrc}
                                      alt={r.first_name}
                                      referrerPolicy="no-referrer"
                                      className="h-12 w-12 rounded-lg border border-slate-200 object-cover transition group-hover:ring-2 group-hover:ring-blue-500"
                                    />
                                  ) : (
                                    <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-600">
                                      <User className="h-5 w-5" />
                                    </div>
                                  )}
                                  <div>
                                    <p className="text-sm font-bold text-slate-900 group-hover:text-blue-700 group-hover:underline">
                                      {r.last_name}, {r.first_name}{" "}
                                      {r.middle_name}
                                    </p>
                                    <p className="font-mono text-xs text-slate-500">
                                      LRN: {r.lrn}
                                    </p>
                                    <p className="text-xs font-medium text-blue-700">
                                      {r.grade_level} • {r.student_type}
                                    </p>
                                  </div>
                                </button>
                                <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                                  {r.ticket_code}
                                </span>
                              </div>

                              {(r.missing_psa ||
                                r.missing_sf9 ||
                                r.missing_good_moral) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  {r.missing_psa && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleClearMissingDoc(r, "missing_psa")
                                      }
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800"
                                      title="Tap to mark PSA as submitted"
                                    >
                                      <FileCheck2 className="h-3 w-3" /> Missing
                                      PSA
                                    </button>
                                  )}
                                  {r.missing_sf9 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleClearMissingDoc(r, "missing_sf9")
                                      }
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800"
                                      title="Tap to mark SF9 Report Card as submitted"
                                    >
                                      <FileCheck2 className="h-3 w-3" /> Missing
                                      SF9
                                    </button>
                                  )}
                                  {r.missing_good_moral && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleClearMissingDoc(
                                          r,
                                          "missing_good_moral"
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800"
                                      title="Tap to mark Good Moral as submitted"
                                    >
                                      <FileCheck2 className="h-3 w-3" /> Missing
                                      Good Moral
                                    </button>
                                  )}
                                  <span className="text-[11px] text-slate-500">
                                    Due:{" "}
                                    {formatReadableDate(
                                      r.promised_submission_date
                                    ) || "TBD"}
                                  </span>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={r.status}
                                    onChange={(e) =>
                                      handleStatusChange(
                                        r.id,
                                        e.target.value as EnrollmentStatus
                                      )
                                    }
                                    aria-label={`Status for ${r.first_name}`}
                                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                      r.status === "Enrolled"
                                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                        : r.status === "Temporarily Enrolled"
                                        ? "border-amber-300 bg-amber-50 text-amber-800"
                                        : "border-slate-300 bg-white text-slate-700"
                                    }`}
                                  >
                                    <option value="Enrolled">Enrolled</option>
                                    <option value="Temporarily Enrolled">
                                      Temporarily Enrolled
                                    </option>
                                    <option value="Pending">Pending</option>
                                  </select>
                                  {r.registration_source ===
                                    "Official FB Post Link" && (
                                    <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800">
                                      Official FB Post Link
                                    </span>
                                  )}
                                  {(r.status === "Temporarily Enrolled" ||
                                    r.status === "Pending") && (
                                    <button
                                      type="button"
                                      onClick={() => handlePromoteToEnrolled(r)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                                    >
                                      <CheckCircle2 className="h-3 w-3" /> Make
                                      Enrolled
                                    </button>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {(r.missing_psa ||
                                    r.missing_sf9 ||
                                    r.missing_good_moral ||
                                    r.status !== "Enrolled") && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyVerifyLink(r, "parent")
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                                      title="Generate 6-Digit Desk PIN & QR Code"
                                    >
                                      <Link2 className="h-3.5 w-3.5" /> Verify
                                      QR / PIN
                                    </button>
                                  )}
                                  {(r.missing_psa ||
                                    r.missing_sf9 ||
                                    r.missing_good_moral) && (
                                    <a
                                      href={`/api/enrollments/${r.id}/kasunduan`}
                                      download
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800"
                                    >
                                      <FileText className="h-3.5 w-3.5" />{" "}
                                      Kasunduan
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setEditingRecord(r)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onViewTicket(r)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700"
                                  >
                                    <Eye className="h-3.5 w-3.5" /> Ticket
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDelete(
                                        r.id,
                                        r.lrn,
                                        `${r.last_name}, ${r.first_name}`
                                      )
                                    }
                                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                                    aria-label="Delete record"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table View */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold uppercase tracking-wider text-slate-600">
                              <th className="px-4 py-3">Learner</th>
                              <th className="px-4 py-3">LRN &amp; Ticket</th>
                              <th className="px-4 py-3">Grade / Type</th>
                              <th className="px-4 py-3">Guardian</th>
                              <th className="px-4 py-3">Documents</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {students.map((r) => {
                              const thumbSrc = resolveStudentPhotoSrc(
                                r.id_photo,
                                r.drive_photo_url
                              );
                              return (
                                <tr key={r.id} className="hover:bg-slate-50/70">
                                  <td className="px-4 py-3">
                                    <button
                                      type="button"
                                      onClick={() => setProfileRecord(r)}
                                      className="flex items-center gap-3 text-left group"
                                      title="Click to open full student profile"
                                    >
                                      {thumbSrc ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={thumbSrc}
                                          alt={r.first_name}
                                          referrerPolicy="no-referrer"
                                          className="h-11 w-11 rounded-lg border border-slate-200 object-cover transition group-hover:ring-2 group-hover:ring-blue-500"
                                        />
                                      ) : (
                                        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-600">
                                          <User className="h-4 w-4" />
                                        </div>
                                      )}
                                      <div>
                                        <div className="font-bold text-slate-900 group-hover:text-blue-700 group-hover:underline">
                                          {r.last_name}, {r.first_name}{" "}
                                          {r.middle_name} {r.extension}
                                        </div>
                                        <div className="text-xs text-slate-500">
                                          {r.sex} • {r.barangay},{" "}
                                          {r.city_address}
                                        </div>
                                      </div>
                                    </button>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-mono text-xs font-semibold text-slate-800">
                                      {r.lrn}
                                    </div>
                                    <div className="font-mono text-[11px] font-bold text-blue-700">
                                      {r.ticket_code}
                                    </div>
                                    <div className="mt-0.5">
                                      <span
                                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                          r.email_status
                                            .toLowerCase()
                                            .includes("sent")
                                            ? "bg-emerald-50 text-emerald-700"
                                            : r.email_status
                                                .toLowerCase()
                                                .includes("failed") ||
                                              r.email_status
                                                .toLowerCase()
                                                .includes("not configured")
                                            ? "bg-rose-50 text-rose-700"
                                            : "bg-slate-100 text-slate-600"
                                        }`}
                                        title={r.email_status}
                                      >
                                        {r.email_status
                                          .toLowerCase()
                                          .includes("sent")
                                          ? "✓ Ticket Emailed"
                                          : r.email_status
                                              .toLowerCase()
                                              .includes("failed")
                                          ? "✕ Email Failed"
                                          : r.email_status
                                              .toLowerCase()
                                              .includes("sending")
                                          ? "Sending Email..."
                                          : r.email_status}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-slate-800">
                                      {r.grade_level}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                      {r.student_type}
                                      {r.origin_school_type
                                        ? ` • ${r.origin_school_type}`
                                        : ""}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap gap-1">
                                      {r.origin_school_name && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                          {r.origin_school_name}
                                        </span>
                                      )}
                                      {r.pwd_sned && r.pwd_sned !== "None" && (
                                        <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                          {r.pwd_sned}
                                        </span>
                                      )}
                                      {r.general_average && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                            Number.parseFloat(
                                              r.general_average
                                            ) >= 88
                                              ? "bg-blue-100 text-blue-800"
                                              : "bg-slate-100 text-slate-700"
                                          }`}
                                        >
                                          Avg: {r.general_average}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-medium text-slate-800">
                                      {r.guardian_name}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                      {r.guardian_contact}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    {!r.missing_psa &&
                                    !r.missing_sf9 &&
                                    !r.missing_good_moral ? (
                                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                        Complete
                                      </span>
                                    ) : (
                                      <div className="space-y-1">
                                        <div className="flex flex-wrap gap-1">
                                          {r.missing_psa && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleClearMissingDoc(
                                                  r,
                                                  "missing_psa"
                                                )
                                              }
                                              className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200"
                                              title="Click to mark PSA submitted"
                                            >
                                              PSA ✓?
                                            </button>
                                          )}
                                          {r.missing_sf9 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleClearMissingDoc(
                                                  r,
                                                  "missing_sf9"
                                                )
                                              }
                                              className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200"
                                              title="Click to mark SF9 Report Card submitted"
                                            >
                                              SF9 ✓?
                                            </button>
                                          )}
                                          {r.missing_good_moral && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleClearMissingDoc(
                                                  r,
                                                  "missing_good_moral"
                                                )
                                              }
                                              className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200"
                                              title="Click to mark Good Moral submitted"
                                            >
                                              Good Moral ✓?
                                            </button>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                          Due:{" "}
                                          {formatReadableDate(
                                            r.promised_submission_date
                                          ) || "TBD"}
                                        </div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-col items-start gap-1">
                                      <select
                                        value={r.status}
                                        onChange={(e) =>
                                          handleStatusChange(
                                            r.id,
                                            e.target.value as EnrollmentStatus
                                          )
                                        }
                                        aria-label={`Status for ${r.first_name}`}
                                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                          r.status === "Enrolled"
                                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                            : r.status === "Temporarily Enrolled"
                                            ? "border-amber-300 bg-amber-50 text-amber-800"
                                            : "border-slate-300 bg-white text-slate-700"
                                        }`}
                                      >
                                        <option value="Enrolled">
                                          Enrolled
                                        </option>
                                        <option value="Temporarily Enrolled">
                                          Temporarily Enrolled
                                        </option>
                                        <option value="Pending">Pending</option>
                                      </select>
                                      {r.student_type ===
                                        "Open High School Program (OHSP)" &&
                                        r.status === "Pending" && (
                                          <span className="mt-0.5 inline-flex items-center rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                                            OHSP • For Interview
                                          </span>
                                        )}
                                      {r.registration_source ===
                                        "Official FB Post Link" && (
                                        <span className="mt-0.5 inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                                          Official FB Post Link
                                        </span>
                                      )}
                                  {(r.status === "Temporarily Enrolled" ||
                                    r.status === "Pending") && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handlePromoteToEnrolled(r)
                                          }
                                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                                          title="Mark requirements submitted and promote to ENROLLED"
                                        >
                                          <CheckCircle2 className="h-3 w-3" />{" "}
                                          Make Enrolled
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      {(r.missing_psa ||
                                        r.missing_sf9 ||
                                        r.missing_good_moral ||
                                        r.status !== "Enrolled") && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyVerifyLink(
                                              r,
                                              "parent"
                                            )
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                                          title="Generate 6-Digit Desk PIN & QR Code"
                                        >
                                          <Link2 className="h-3.5 w-3.5" />{" "}
                                          Verify QR / PIN
                                        </button>
                                      )}
                                      {(r.missing_psa ||
                                        r.missing_sf9 ||
                                        r.missing_good_moral) && (
                                          <a
                                            href={`/api/enrollments/${r.id}/kasunduan`}
                                            download
                                            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                                            title="Download A4 Kasunduan (.docx)"
                                          >
                                            <FileText className="h-3.5 w-3.5" />{" "}
                                            Kasunduan
                                          </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setEditingRecord(r)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                                        title="Admin Override / Edit Student"
                                      >
                                        <Pencil className="h-3.5 w-3.5" /> Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onViewTicket(r)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                                      >
                                        <Eye className="h-3.5 w-3.5" /> Ticket
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDelete(
                                            r.id,
                                            r.lrn,
                                            `${r.last_name}, ${r.first_name}`
                                          )
                                        }
                                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                                        title="Delete record"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
        </>
      )}
      {editingRecord && (
        <AdminEditModal
          key={editingRecord.id}
          record={editingRecord}
          onClose={() => setEditingRecord(null)}
          onSaved={fetchDashboard}
        />
      )}

      <StudentQrModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
      />

      <AdminWalkthroughTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onRequestViewMode={(m) => setViewMode(m)}
      />

      <StudentProfileModal
        record={profileRecord}
        onClose={() => setProfileRecord(null)}
        onEdit={(rec) => setEditingRecord(rec)}
        onViewTicket={(rec) => onViewTicket(rec)}
      />

      {deskPinModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-700" />
                <h3 className="text-base font-extrabold text-slate-900">
                  School Desk Verification PIN
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeskPinModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close PIN dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Learner:{" "}
              <strong className="text-slate-900">
                {deskPinModal.studentName}
              </strong>{" "}
              (LRN: <span className="font-mono">{deskPinModal.lrn}</span>)
            </p>

            <div className="my-4 flex flex-col items-center rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-center">
              {deskPinModal.qrDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={deskPinModal.qrDataUrl}
                  alt="Verification QR Code"
                  className="mb-3 h-44 w-44 rounded-xl border border-indigo-200 bg-white p-1.5 shadow-sm"
                />
              )}
              <span className="block text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                Scan QR to Auto-Fill PIN ({deskPinModal.expiresInMinutes} mins)
              </span>
              <span className="mt-1 block font-mono text-2xl font-black tracking-[0.25em] text-indigo-950">
                {deskPinModal.pin}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(deskPinModal.pin);
                  toast({
                    type: "success",
                    title: "PIN Copied",
                    message: `Copied ${deskPinModal.pin}`,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" /> Copy PIN
              </button>
              <a
                href={deskPinModal.scanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-800"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Verify Page
              </a>
            </div>
          </div>
        </div>
      )}
      {devPassModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-purple-700" />
                <h3 className="text-base font-extrabold text-slate-900">
                  Change Admin Password (Developer Only)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDevPassModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Close password modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newAdminPass.length < 6) {
                  toast({
                    type: "warning",
                    title: "Password Too Short",
                    message: "Admin password must be at least 6 characters.",
                  });
                  return;
                }
                if (newAdminPass !== confirmAdminPass) {
                  toast({
                    type: "warning",
                    title: "Passwords Do Not Match",
                    message: "Please confirm the same Admin password.",
                  });
                  return;
                }
                setSavingAdminPass(true);
                try {
                  const res = await fetch("/api/auth/change-admin-password", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ newPassword: newAdminPass }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    toast({
                      type: "error",
                      title: "Update Failed",
                      message: data.error || "Could not update password.",
                    });
                    return;
                  }
                  toast({
                    type: "success",
                    title: "Admin Password Updated!",
                    message:
                      "Regular Admins must now sign in with the new password.",
                  });
                  setNewAdminPass("");
                  setConfirmAdminPass("");
                  setDevPassModalOpen(false);
                } catch {
                  toast({
                    type: "error",
                    title: "Network Error",
                    message: "Failed to update Admin password.",
                  });
                } finally {
                  setSavingAdminPass(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                  New Admin Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                  Confirm New Admin Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmAdminPass}
                  onChange={(e) => setConfirmAdminPass(e.target.value)}
                  placeholder="Re-enter new Admin password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDevPassModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdminPass}
                  className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800 disabled:opacity-60"
                >
                  {savingAdminPass ? "Saving..." : "Update Admin Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subtle System Developer Credit Footer (All Devices) */}
      <footer className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/70 pt-4 text-center text-[11px] text-slate-500 sm:flex-row sm:text-left">
        <span>
          Las Piñas CAA National High School • JHS Enrollment System
        </span>
        <button
          type="button"
          onClick={() => setDevInfoModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/80 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/80 hover:text-blue-800"
        >
          <User className="h-3 w-3 text-slate-400" />
          System Developer Info
        </button>
      </footer>

      {devInfoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="System Developer Information"
          onClick={() => setDevInfoModalOpen(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-slate-700 via-blue-700 to-indigo-700" />
            <button
              type="button"
              onClick={() => setDevInfoModalOpen(false)}
              aria-label="Close developer info"
              className="absolute right-3.5 top-4 rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:items-center sm:text-left">
              <div className="w-28 shrink-0 overflow-hidden rounded-2xl border-2 border-slate-200 bg-slate-100 shadow-md sm:w-32">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/developer.jpg"
                  alt="Randy A. De Guzman"
                  className="h-auto w-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  System Developer
                </span>
                <h3 className="mt-1.5 text-base font-extrabold tracking-wide text-slate-900">
                  RANDY A. DE GUZMAN
                </h3>
                <p className="text-xs font-bold text-blue-700">
                  TEACHER II • English Teacher
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Las Piñas CAA National High School
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
