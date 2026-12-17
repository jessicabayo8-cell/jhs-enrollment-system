"use client";

import React, { useState } from "react";
import { FeedbackProvider } from "@/components/FeedbackProvider";
import SocialEnrollmentForm from "@/components/SocialEnrollmentForm";
import EnrollmentTicketModal from "@/components/EnrollmentTicketModal";
import type { EnrollmentRecord } from "@/lib/types";

function SocialRegisterShell() {
  const [ticketRecord, setTicketRecord] = useState<EnrollmentRecord | null>(
    null
  );
  const [ticketEmailDetail, setTicketEmailDetail] = useState<
    string | undefined
  >(undefined);

  return (
    <div className="relative min-h-screen text-slate-900">
      <div
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-65 print:hidden"
        style={{ backgroundImage: "url('/assets/school-bg.jpg')" }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 -z-10 bg-slate-50/55 backdrop-blur-[1.5px] print:hidden"
        aria-hidden="true"
      />

      {/* Public Header (Zero Admin Login links) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/school-logo.png"
              alt="Las Piñas CAA National High School Logo"
              className="h-12 w-12 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5 shadow-xs lg:h-14 lg:w-14"
            />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700 lg:text-sm">
                Las Piñas CAA National High School • Grades 7–10
              </p>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl lg:text-2xl">
                Official FB Post Enrollment Link
              </h1>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <SocialEnrollmentForm
          onSubmitted={(record, emailInfo) => {
            setTicketRecord(record);
            setTicketEmailDetail(emailInfo?.detail);
          }}
        />
      </main>

      <EnrollmentTicketModal
        record={ticketRecord}
        emailDetail={ticketEmailDetail}
        onClose={() => setTicketRecord(null)}
        onRecordUpdated={(updated) => setTicketRecord(updated)}
      />
    </div>
  );
}

export default function SocialRegisterPage() {
  return (
    <FeedbackProvider>
      <SocialRegisterShell />
    </FeedbackProvider>
  );
}
