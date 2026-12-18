"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Laptop,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";

export interface TourStep {
  id: string;
  target: string;
  title: string;
  desktopDescription: string;
  mobileDescription: string;
  tip: string;
  requiredViewMode?: "records" | "fb-post" | "tabs";
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "kpi",
    target: "kpi-cards",
    title: "1. Live Enrollment Summary (KPIs)",
    desktopDescription:
      "Monitor total enrollees across Grades 7–10 and learners with pending documents in real time across the wide 6-column summary bar.",
    mobileDescription:
      "View quick 2-column totals for All Enrollees, Grade 7–10 counts, and Missing Docs right at the top of your phone screen.",
    tip: "Numbers update automatically whenever a new student submits online or at the desk.",
    requiredViewMode: "records",
  },
  {
    id: "panels",
    target: "quick-panels",
    title: "2. Priority Batches & Kasunduan Shortcuts",
    desktopDescription:
      "Use the 3 side-by-side overview panels to download A4 60-student Male/Female .docx rosters for Grade 7, Transferees, and pending Kasunduan agreements.",
    mobileDescription:
      "Scroll through the stacked overview cards to quickly download Grade 7 Batch Rosters, Transferee Rosters, or Kasunduan (.docx) files.",
    tip: "Grade 7 batches are automatically prioritized and balanced (30 Male / 30 Female per tab).",
    requiredViewMode: "records",
  },
  {
    id: "view-tabs",
    target: "view-tabs",
    title: "3. Switch Views: Walk-In, FB Post & Drive Tabs",
    desktopDescription:
      "Switch between All Enrollees, Official FB Post Link registrations (with Parent ID verification docs), and 60-Student Tabs & Drive Sync.",
    mobileDescription:
      "Tap these pills to switch between All Enrollees, Official FB Post Link registrants, and 60-Student Drive Tabs.",
    tip: "Official FB Post Link registrants start as Pending until the parent visits school with required documents and the team confirms them as Enrolled.",
    requiredViewMode: "records",
  },
  {
    id: "qr-fb",
    target: "qr-fb-actions",
    title: "4. Copy FB Post Link & Create Student QR",
    desktopDescription:
      "Copy the mobile-only Official FB Post Link (/social-register) for social media, or generate an expiring 20-minute QR code pre-filled with a student's LRN and name.",
    mobileDescription:
      "Tap 'Copy FB Post Link' to share on Messenger/FB, or tap 'Create Student QR' to let a parent scan directly from your phone screen.",
    tip: "Links opened from QR codes hide Admin Login so parents only see their enrollment form.",
    requiredViewMode: "records",
  },
  {
    id: "search",
    target: "search-filters",
    title: "5. Instant Search & Smart Filters",
    desktopDescription:
      "Type a 12-digit LRN or LAST NAME in the search bar, and combine Grade Level, Student Type, Status, or Missing Docs filters in one row.",
    mobileDescription:
      "Search by LRN or LAST NAME at the top, and tap the compact 2-column dropdowns below to filter by Grade, Type, or Status.",
    tip: "Clear filters anytime to return to the full master list.",
    requiredViewMode: "records",
  },
  {
    id: "roster",
    target: "student-roster",
    title: "6. Student Roster, Photo Op & Desk Verification",
    desktopDescription:
      "Click any student's photo or name in the table to open their Profile, take/retake HD School ID photos (or generate a Phone QR for photographers), generate a 6-digit Desk PIN to mark missing requirements as submitted, view/resend Ticket, or delete (auto-deletes in Drive).",
    mobileDescription:
      "Tap any stacked student card to open their Profile, take an HD School ID photo using your phone camera, generate a 6-digit Desk Verification PIN, or view their Ticket.",
    tip: "In Student Profile or Edit, you can also send a QR/Link to any photographer's cellphone for instant School ID capture.",
    requiredViewMode: "records",
  },
  {
    id: "drive-sync",
    target: "drive-sync-controls",
    title: "7. Connect Google Drive & Full Re-Sort Sync",
    desktopDescription:
      "Click 'Open Drive Folder' or 'Open Google Sheet' to jump straight to your Drive database. Click 'Re-sort & Sync Drive / Sheets' anytime to alphabetize all batches, balance 30 Male / 30 Female, scatter 88+ average & PWD/SNED learners, and update Grade 7–10 folders.",
    mobileDescription:
      "Tap 'Open Drive Folder' or 'Open Google Sheet' to view your files on mobile, or tap 'Re-sort & Sync Drive / Sheets' to re-balance all 60-student batches.",
    tip: "Grade 7, Grade 8, Grade 9, and Grade 10 each have their own dedicated folder and Enrolled Students spreadsheet in Drive.",
    requiredViewMode: "tabs",
  },
  {
    id: "grade-batch-switcher",
    target: "grade-batch-switcher",
    title: "8. Filter by Grade Level (Grades 7–10) & Spot Unassigned Batches",
    desktopDescription:
      "Use the Grade Level filter bar (All, Grade 7, Grade 8, Grade 9, Grade 10) to view batches per grade. Need more than 60 students per section? Change 'Max / Section' (60, 65, 70, 75, 80+) anytime! Green pills already have a Section; amber pills are Unassigned.",
    mobileDescription:
      "Tap Grade 7, 8, 9, or 10 to filter batches on your phone. You can also adjust 'Max / Section' above 60 (e.g. 65, 70, 80) if Grade 7 sections exceed 60 students.",
    tip: "Works for ALL grade levels (Grades 7–10), including Continuing / Regular (eCD) learners and Transferees!",
    requiredViewMode: "tabs",
  },
  {
    id: "assign-section",
    target: "assign-section-form",
    title: "9. Assign Batch, Section & Room Number (Grades 7–10)",
    desktopDescription:
      "Pick any Target Grade & Batch from the dropdown (e.g. Grade 7 - Batch 1, Grade 8 - Batch 1, Grade 9, or Grade 10), type the Section Name and Room Number, then click 'Assign Section & Sync Drive'. All 60 students update AND the Google Drive SCHOOL ID folder renames in real time!",
    mobileDescription:
      "Choose the Target Grade & Batch (Grades 7–10), enter the Section Name and Room #, and tap 'Assign Section & Sync Drive'. Both the roster and Google Drive SCHOOL ID folder update immediately.",
    tip: "Example: Assigning '8 - Rizal' Room '104' renames SCHOOL ID/Grade 8/Batch 1 (1st 60) to '8 - Rizal (Room 104) - Batch 1' with zero refresh.",
    requiredViewMode: "tabs",
  },
  {
    id: "batch-downloads",
    target: "batch-downloads",
    title: "10. Download A4 Class Roster (.docx) & CSV",
    desktopDescription:
      "After assigning a section, click 'Download Class/Batch Roster (.docx)' to get an A4 printable list (with Section, Room #, Male/Female counts, and two-column student table) ready for classroom doors, or export the tab as CSV.",
    mobileDescription:
      "Tap 'Download Class/Batch Roster (.docx)' to save the printable A4 list (with Section, Room #, and Male/Female summary) straight to your phone.",
    tip: "Every A4 .docx roster includes the school header/footer and official Male / Female / Total summary.",
    requiredViewMode: "tabs",
  },
];

interface AdminWalkthroughTourProps {
  open: boolean;
  onClose: () => void;
  onRequestViewMode: (mode: "records" | "fb-post" | "tabs") => void;
}

export default function AdminWalkthroughTour({
  open,
  onClose,
  onRequestViewMode,
}: AdminWalkthroughTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [rect, setRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const step = TOUR_STEPS[stepIndex];

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const measureTarget = useCallback(() => {
    if (!open || !step) return;
    const el = document.querySelector(
      `[data-tour="${step.target}"]`
    ) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
  }, [open, step]);

  useEffect(() => {
    if (!open || !step) return;

    if (step.requiredViewMode) {
      onRequestViewMode(step.requiredViewMode);
    }

    const scrollTimer = setTimeout(() => {
      const el = document.querySelector(
        `[data-tour="${step.target}"]`
      ) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      setTimeout(measureTarget, 320);
    }, 120);

    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);

    return () => {
      clearTimeout(scrollTimer);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [open, step, onRequestViewMode, measureTarget]);

  // Keyboard navigation on desktop
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") {
        setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      }
      if (e.key === "ArrowLeft") {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Desktop smart popover coordinates
  const computeDesktopPopoverStyle = (): React.CSSProperties => {
    if (!rect || typeof window === "undefined") {
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
      };
    }
    const cardW = Math.min(420, window.innerWidth - 24);
    const estimatedCardH = 350;
    const margin = 14;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let top = rect.top + rect.height + margin;
    if (top + estimatedCardH > vh - margin) {
      top = rect.top - estimatedCardH - margin;
    }
    // Always clamp inside the visible viewport so the bottom Finish Tour button is never cut off
    top = Math.max(margin, Math.min(vh - estimatedCardH - margin, top));

    let left = Math.max(
      margin,
      Math.min(vw - cardW - margin, rect.left + rect.width / 2 - cardW / 2)
    );
    if (left < margin) left = margin;

    return { top, left, width: cardW, maxHeight: vh - margin * 2 };
  };

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Dashboard Walkthrough"
    >
      {/* Clickable dark backdrop when no target rect */}
      {!rect && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-[1px]"
          onClick={onClose}
        />
      )}

      {/* Spotlight + Zoom-In Highlight Frame around Target */}
      {rect && (
        <div
          className="pointer-events-none fixed rounded-2xl border-4 border-blue-400 transition-all duration-300 ease-out"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: Math.min(
              typeof window !== "undefined" ? window.innerWidth - 8 : rect.width + 12,
              rect.width + 12
            ),
            height: rect.height + 12,
            boxShadow:
              "0 0 0 9999px rgba(2, 6, 23, 0.72), 0 0 32px rgba(59, 130, 246, 0.65)",
            transform: "scale(1.015)",
          }}
        />
      )}

      {/* Desktop / Laptop Floating Popover Card */}
      {!isMobile ? (
        <div
          style={computeDesktopPopoverStyle()}
          className="fixed z-[75] flex flex-col overflow-hidden rounded-2xl border border-blue-200 bg-white p-5 shadow-2xl transition-all duration-300"
        >
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              <Laptop className="h-3.5 w-3.5" />
              Laptop / Desktop Guide • Step {stepIndex + 1}/{TOUR_STEPS.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close walkthrough"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <h3 className="text-base font-extrabold text-slate-900">
            {step.title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {step.desktopDescription}
          </p>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-2.5 text-xs text-amber-900">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>{step.tip}</span>
          </div>
          </div>

          <div className="mt-4 flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex gap-1">
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIndex
                      ? "w-5 bg-blue-700"
                      : "w-2 bg-slate-300 hover:bg-slate-400"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
              )}
              {isLast ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Compass className="h-3.5 w-3.5" /> Finish Tour
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Mobile Phone Docked Bottom Sheet Walkthrough Card */
        <div className="fixed inset-x-0 bottom-0 z-[75] flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-blue-200 bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(2,6,23,0.35)]">
          <div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-slate-300" />
          <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <Smartphone className="h-3.5 w-3.5" />
              Mobile Guide • Step {stepIndex + 1}/{TOUR_STEPS.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close walkthrough"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <h3 className="text-base font-extrabold text-slate-900">
            {step.title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {step.mobileDescription}
          </p>

          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-2.5 text-[11px] text-amber-900">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>{step.tip}</span>
          </div>
          </div>

          <div className="mt-3 flex shrink-0 items-center gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="flex min-h-[44px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow"
              >
                <Compass className="h-4 w-4" /> Finish Tour
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))
                }
                className="flex min-h-[44px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-extrabold text-white shadow"
              >
                Next Step <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
