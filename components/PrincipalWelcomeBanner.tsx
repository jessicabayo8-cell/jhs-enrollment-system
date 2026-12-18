"use client";

import React, { useEffect, useState } from "react";
import { Award, ArrowRight, Quote, X } from "lucide-react";

const WELCOME_SEEN_KEY = "jhs_principal_welcome_seen_sy2027_2028";

export default function PrincipalWelcomeBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const seen = window.localStorage.getItem(WELCOME_SEEN_KEY);
      if (!seen) {
        setOpen(true);
      }
    } catch {
      setOpen(true);
    }
  }, []);

  const handleDismiss = () => {
    setOpen(false);
    try {
      window.localStorage.setItem(WELCOME_SEEN_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome Message from the School Principal"
      onClick={handleDismiss}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-200 bg-gradient-to-br from-white via-blue-50/70 to-amber-50/80 shadow-2xl"
      >
        <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-blue-800 via-amber-500 to-blue-700" />

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close welcome message"
          className="absolute right-3.5 top-4 z-10 rounded-full bg-white/90 p-1.5 text-slate-500 shadow-xs transition hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-7">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-7">
            {/* Uncropped Principal Portrait (shows head, neck, and shoulders cleanly) */}
            <div className="shrink-0">
              <div className="w-36 overflow-hidden rounded-2xl border-4 border-white bg-slate-100 shadow-lg ring-2 ring-amber-400/70 sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/principal.jpg"
                  alt="Dr. Jeanette Ruga"
                  className="h-auto w-full object-contain"
                />
              </div>
            </div>

            {/* Bilingual Welcome Message (Filipino & English) */}
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                <Award className="h-3.5 w-3.5 text-amber-700" />
                Welcome Message • SY 2027–2028
              </div>

              <div className="mt-3">
                <Quote className="mx-auto mb-1 h-4 w-4 text-blue-600/60 sm:mx-0" />
                <p className="text-xs leading-relaxed text-slate-700 sm:text-sm lg:text-[15px]">
                  <strong className="text-blue-950">
                    Isang mainit at taos-pusong pagbati mula sa Las Piñas CAA
                    National High School!
                  </strong>{" "}
                  Welcome to our Junior High School Enrollment for{" "}
                  <strong className="text-slate-900">SY 2027–2028</strong>. On
                  behalf of our dedicated teachers and staff,{" "}
                  <span className="italic">
                    buong puso naming tinatanggap ang bawat mag-aaral at
                    magulang sa isang bagong taon ng makabuluhang pagkatuto.
                  </span>{" "}
                  Education is our shared commitment—magtulungan po tayo para
                  sa isang maayos, ligtas, at de-kalidad na kinabukasan ng ating
                  mga anak.
                </p>
              </div>

              <div className="mt-4 border-t border-slate-200/80 pt-3">
                <p className="text-base font-extrabold tracking-wide text-blue-950">
                  DR. JEANETTE RUGA
                </p>
                <p className="text-xs font-semibold text-amber-800 sm:text-sm">
                  School Principal I • Las Piñas CAA National High School
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end border-t border-slate-200/70 bg-white/80 px-5 py-3.5 sm:px-7">
          <button
            type="button"
            onClick={handleDismiss}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 px-6 py-2.5 text-sm font-extrabold text-white shadow-md transition hover:from-blue-800 hover:to-indigo-800 sm:w-auto"
          >
            Continue to Enrollment <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
