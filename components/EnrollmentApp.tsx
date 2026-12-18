"use client";

import React, { useEffect, useState } from "react";
import {
  ClipboardList,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import EnrollmentForm from "./EnrollmentForm";
import PrincipalWelcomeBanner from "./PrincipalWelcomeBanner";
import RegistrarDashboard from "./RegistrarDashboard";
import EnrollmentTicketModal from "./EnrollmentTicketModal";
import AdminLoginScreen from "./AdminLoginScreen";
import { FeedbackProvider, useFeedback } from "./FeedbackProvider";
import type { EnrollmentRecord } from "@/lib/types";

function EnrollmentAppShell({
  initialMode = "form",
}: {
  initialMode?: "form" | "admin";
}) {
  const { toast } = useFeedback();
  const [activeTab, setActiveTab] = useState<"form" | "admin">(initialMode);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [ticketRecord, setTicketRecord] = useState<EnrollmentRecord | null>(
    null
  );
  const [ticketEmailDetail, setTicketEmailDetail] = useState<
    string | undefined
  >(undefined);

  const [adminUser, setAdminUser] = useState<{
    username: string;
    role: string;
  } | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((data) => {
        if (data.authenticated && data.user) {
          setAdminUser(data.user);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAdminUser(null);
    setActiveTab("form");
    toast({
      type: "info",
      title: "Signed Out",
      message: "You have logged out of the Admin Dashboard.",
    });
  };

  const handleSubmitted = (
    record: EnrollmentRecord,
    emailInfo?: { sent: boolean; statusLabel: string; detail: string }
  ) => {
    setTicketRecord(record);
    setTicketEmailDetail(emailInfo?.detail);
    setRefreshTrigger((n) => n + 1);
  };

  return (
    <div className="relative min-h-screen text-slate-900">
      {/* Balanced School Background Image + Soft Frosted Overlay */}
      <div
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-65 print:hidden"
        style={{ backgroundImage: "url('/assets/school-bg.jpg')" }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 -z-10 bg-slate-50/55 backdrop-blur-[1.5px] print:hidden"
        aria-hidden="true"
      />

      {/* Responsive Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/school-logo.png"
              alt="School Logo"
              className="h-12 w-12 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5 shadow-xs lg:h-14 lg:w-14"
            />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700 lg:text-sm">
                Junior High School • Grades 7–10
              </p>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl lg:text-2xl">
                Student Enrollment System
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            {(initialMode === "admin" || adminUser) && (
              <nav
                className="grid flex-1 grid-cols-2 gap-1.5 rounded-xl bg-slate-100/90 p-1 sm:flex sm:flex-none sm:items-center"
                aria-label="Primary Navigation"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab("form")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                    activeTab === "form"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ClipboardList className="h-4 w-4" />
                  Enrollment Form
                </button>

                {adminUser ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab("admin")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                      activeTab === "admin"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    Admin Dashboard
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab("admin")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                      activeTab === "admin"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Admin Login
                  </button>
                )}
              </nav>
            )}

            {adminUser && (
              <div className="flex items-center gap-2">
                <span
                  className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold md:inline-flex ${
                    adminUser.role === "developer"
                      ? "bg-purple-100 text-purple-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {adminUser.role === "developer"
                    ? `Super Admin (${adminUser.username})`
                    : adminUser.username}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  title="Log out of Admin session"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        {activeTab === "form" ? (
          <>
            <PrincipalWelcomeBanner />
            <EnrollmentForm onSubmitted={handleSubmitted} />
          </>
        ) : checkingAuth ? (
          <div className="rounded-2xl bg-white/90 py-16 text-center text-sm font-medium text-slate-600 shadow-lg backdrop-blur-md">
            Checking administrator session...
          </div>
        ) : !adminUser ? (
          <AdminLoginScreen
            onSuccess={(user) => {
              setAdminUser(user);
              setActiveTab("admin");
              setRefreshTrigger((n) => n + 1);
              toast({
                type: "success",
                title: "Welcome, Administrator",
                message: `Signed in as ${user.username}.`,
              });
            }}
            onBackToForm={() => setActiveTab("form")}
          />
        ) : (
          <RegistrarDashboard
            refreshTrigger={refreshTrigger}
            userRole={adminUser.role}
            onViewTicket={(record) => {
              setTicketEmailDetail(undefined);
              setTicketRecord(record);
            }}
            onSessionExpired={() => {
              setAdminUser(null);
              setActiveTab("admin");
              toast({
                type: "warning",
                title: "Session Signed Out",
                message:
                  "Admin password was changed or session expired. Please sign in again.",
              });
            }}
          />
        )}
      </main>

      {/* Ticket Modal */}
      <EnrollmentTicketModal
        record={ticketRecord}
        emailDetail={ticketEmailDetail}
        onClose={() => setTicketRecord(null)}
        onRecordUpdated={(updated) => {
          setTicketRecord(updated);
          setRefreshTrigger((n) => n + 1);
        }}
      />
    </div>
  );
}

export default function EnrollmentApp({
  initialMode = "form",
}: {
  initialMode?: "form" | "admin";
}) {
  return (
    <FeedbackProvider>
      <EnrollmentAppShell initialMode={initialMode} />
    </FeedbackProvider>
  );
}
