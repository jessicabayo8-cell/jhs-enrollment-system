"use client";

import React from "react";
import { Award, Quote } from "lucide-react";

export default function PrincipalWelcomeBanner() {
  return (
    <section
      aria-label="Welcome Message from the School Principal"
      className="mb-6 overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white/95 via-blue-50/90 to-amber-50/85 shadow-md backdrop-blur-md sm:mb-8"
    >
      <div className="h-1.5 w-full bg-gradient-to-r from-blue-800 via-amber-500 to-blue-700" />
      <div className="flex flex-col items-center gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-6 lg:gap-8 lg:p-7">
        {/* Principal Portrait */}
        <div className="relative shrink-0">
          <div className="h-24 w-24 overflow-hidden rounded-2xl border-4 border-white bg-slate-100 shadow-lg ring-2 ring-amber-400/70 sm:h-28 sm:w-28 lg:h-32 lg:w-32">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/principal.jpg"
              alt="Dr. Jeanette Ruga - School Principal I"
              className="h-full w-full object-cover object-top"
            />
          </div>
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-blue-800 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200 shadow">
            Principal I
          </span>
        </div>

        {/* Bilingual Welcome Message (Filipino & English) */}
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
            <Award className="h-3.5 w-3.5 text-amber-700" />
            Message from the School Principal
          </div>

          <div className="relative mt-2.5">
            <Quote className="mx-auto mb-1 h-4 w-4 text-blue-600/60 sm:mx-0" />
            <p className="text-xs leading-relaxed text-slate-700 sm:text-sm lg:text-[15px]">
              <strong className="text-blue-950">
                Isang mainit at taos-pusong pagbati mula sa Las Piñas CAA
                National High School!
              </strong>{" "}
              Welcome to our Junior High School Enrollment for{" "}
              <strong className="text-slate-900">SY 2026–2027</strong>. On
              behalf of our dedicated teachers and staff,{" "}
              <span className="italic">
                buong puso naming tinatanggap ang bawat mag-aaral at magulang sa
                isang bagong taon ng makabuluhang pagkatuto.
              </span>{" "}
              Education is our shared commitment—magtulungan po tayo para sa
              isang maayos, ligtas, at de-kalidad na kinabukasan ng ating mga
              anak.
            </p>
          </div>

          <div className="mt-3 flex flex-col items-center gap-0.5 border-t border-slate-200/80 pt-2.5 sm:flex-row sm:items-baseline sm:gap-2.5">
            <span className="text-sm font-extrabold tracking-wide text-blue-950 lg:text-base">
              DR. JEANETTE RUGA
            </span>
            <span className="text-xs font-semibold text-amber-800 lg:text-sm">
              School Principal I • Las Piñas CAA National High School
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
