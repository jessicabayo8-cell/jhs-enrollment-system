"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Smartphone, ShieldAlert } from "lucide-react";
import { FeedbackProvider } from "@/components/FeedbackProvider";
import SocialEnrollmentForm from "@/components/SocialEnrollmentForm";
import PrincipalWelcomeBanner from "@/components/PrincipalWelcomeBanner";
import EnrollmentTicketModal from "@/components/EnrollmentTicketModal";
import type { EnrollmentRecord } from "@/lib/types";

function SocialRegisterShell() {
  const [ticketRecord, setTicketRecord] = useState<EnrollmentRecord | null>(
    null
  );
  const [ticketEmailDetail, setTicketEmailDetail] = useState<
    string | undefined
  >(undefined);
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [pageUrl, setPageUrl] = useState<string>("");

  useEffect(() => {
    const checkDevice = () => {
      const ua = navigator.userAgent || "";
      const mobileUa =
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          ua
        );
      const touchTabletOrPhone =
        navigator.maxTouchPoints > 1 && window.innerWidth <= 1024;
      const smallViewport = window.innerWidth < 768;
      setIsMobile(mobileUa || touchTabletOrPhone || smallViewport);
    };

    checkDevice();
    window.addEventListener("resize", checkDevice);

    const url = window.location.href;
    setPageUrl(url);
    QRCode.toDataURL(url, { width: 240, margin: 2 })
      .then((data) => setQrDataUrl(data))
      .catch(() => {});

    return () => window.removeEventListener("resize", checkDevice);
  }, []);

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
        <div className="h-1 w-full bg-gradient-to-r from-blue-700 via-indigo-600 to-blue-500" />
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3.5 py-3 sm:px-6 lg:px-10">
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/school-logo.png"
              alt="Las Piñas CAA National High School Logo"
              className="h-11 w-11 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5 shadow-xs sm:h-12 sm:w-12 lg:h-14 lg:w-14"
            />
            <div className="min-w-0">
              <p className="truncate text-[10px] font-extrabold uppercase tracking-wider text-blue-700 sm:text-xs lg:text-sm">
                Las Piñas CAA National High School • SY 2027–2028
              </p>
              <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900 sm:text-xl lg:text-2xl">
                Official FB Post Enrollment Link
              </h1>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <PrincipalWelcomeBanner />
        {isMobile === null ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white/95 p-8 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-600">
              Checking device compatibility...
            </p>
          </div>
        ) : !isMobile ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-amber-200 bg-white/95 p-6 text-center shadow-lg sm:p-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
              <Smartphone className="h-7 w-7" />
            </div>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5" /> Mobile Phone Only
            </div>
            <h2 className="mt-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
              Open This Link on Your Mobile Phone
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              For security and accurate live camera auto-capture of your{" "}
              <strong>Valid Government ID (Front &amp; Back)</strong> and{" "}
              <strong>PSA Birth Certificate</strong>, this Official FB Post
              registration link is only accessible on a mobile phone.
            </p>

            {qrDataUrl && (
              <div className="my-6 flex flex-col items-center">
                <div className="rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt="QR Code to open Official FB Post Link on Mobile"
                    className="h-48 w-48"
                  />
                </div>
                <p className="mt-2 text-xs font-semibold text-slate-500">
                  Scan this QR code with your phone camera to register
                </p>
              </div>
            )}

            {pageUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 break-all">
                {pageUrl}
              </div>
            )}
          </div>
        ) : (
          <SocialEnrollmentForm
            onSubmitted={(record, emailInfo) => {
              setTicketRecord(record);
              setTicketEmailDetail(emailInfo?.detail);
            }}
          />
        )}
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
