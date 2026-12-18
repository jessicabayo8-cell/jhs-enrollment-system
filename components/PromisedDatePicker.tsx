"use client";

import React, { useEffect, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

interface PromisedDatePickerProps {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (nextDate: string) => void;
  minDate?: string; // YYYY-MM-DD
  required?: boolean;
  className?: string;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function formatDisplayDate(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  return `${MONTH_NAMES[m] ?? ""} ${d}, ${y}`;
}

export default function PromisedDatePicker({
  id,
  value,
  onChange,
  minDate,
  required = false,
  className = "",
}: PromisedDatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveMin = minDate ?? todayIso;

  const initialDate = (() => {
    const src = value || effectiveMin || todayIso;
    const match = src.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return { year: Number(match[1]), month: Number(match[2]) - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  })();

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!value) return;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      setViewYear(Number(match[1]));
      setViewMonth(Number(match[2]) - 1);
    }
  }, [value]);

  const computePosition = () => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(320, vw - 24);
    const popH = 370;
    const margin = 10;

    // Prefer opening upward if not enough room below (prevents bottom-of-laptop-screen clipping)
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top: number;
    if (spaceBelow >= popH) {
      top = rect.bottom + 6;
    } else if (spaceAbove >= popH) {
      top = rect.top - popH - 6;
    } else {
      // Clamp cleanly inside viewport so every single row/date is always visible
      top = Math.max(margin, Math.min(vh - popH - margin, rect.top - popH / 2));
    }

    const left = Math.max(margin, Math.min(vw - popW - margin, rect.left));
    setCoords({ top, left, width: popW });
  };

  useEffect(() => {
    if (!open) return;
    computePosition();

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onReposition = () => computePosition();

    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);

    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const addDays = (days: number) => {
    const base = new Date();
    base.setDate(base.getDate() + days);
    const iso = toIsoDate(
      base.getFullYear(),
      base.getMonth(),
      base.getDate()
    );
    onChange(iso);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-left text-sm font-semibold text-slate-900 shadow-2xs transition hover:border-amber-500 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20 ${className}`}
      >
        <span className={value ? "text-slate-900" : "text-slate-400 font-normal"}>
          {value ? formatDisplayDate(value) : "Select Promised Submission Date"}
        </span>
        <Calendar className="h-4 w-4 shrink-0 text-amber-700" />
      </button>

      {/* Hidden input preserves native HTML form required validation */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-0 h-0 w-0 opacity-0"
        />
      )}

      {open && coords && (
        <div
          ref={popoverRef}
          style={{
            top: coords.top,
            left: coords.left,
            width: coords.width,
            maxHeight: "calc(100vh - 20px)",
          }}
          className="fixed z-[95] flex flex-col overflow-hidden rounded-2xl border border-amber-300 bg-white p-3.5 shadow-2xl"
        >
          {/* Month / Year Header */}
          <div className="mb-2.5 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Month"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Year"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800"
              >
                {[2026, 2027, 2028, 2029].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold uppercase text-slate-400">
            {WEEKDAYS.map((wd) => (
              <span key={wd} className="py-1">
                {wd}
              </span>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <span key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = toIsoDate(viewYear, viewMonth, day);
              const disabled = Boolean(effectiveMin && iso < effectiveMin);
              const isSelected = value === iso;
              const isToday = todayIso === iso;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                  className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-bold transition ${
                    isSelected
                      ? "bg-amber-600 text-white shadow-xs"
                      : disabled
                      ? "cursor-not-allowed text-slate-300"
                      : isToday
                      ? "border border-blue-400 bg-blue-50 text-blue-800 hover:bg-blue-100"
                      : "text-slate-700 hover:bg-amber-50 hover:text-amber-900"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Quick Shortcuts */}
          <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={() => addDays(7)}
              className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-amber-100 hover:text-amber-900"
            >
              +1 Week
            </button>
            <button
              type="button"
              onClick={() => addDays(14)}
              className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-amber-100 hover:text-amber-900"
            >
              +2 Weeks
            </button>
            <button
              type="button"
              onClick={() => addDays(30)}
              className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-amber-100 hover:text-amber-900"
            >
              +1 Month
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
