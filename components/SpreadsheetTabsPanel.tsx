"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  RefreshCw,
  Table2,
} from "lucide-react";
import {
  enrollmentToSpreadsheetRow,
  EXACT_SPREADSHEET_HEADERS,
} from "@/lib/grouping";
import { useFeedback } from "./FeedbackProvider";
import type { DriveSyncSummary, SpreadsheetTabGroup } from "@/lib/types";

interface SpreadsheetTabsPanelProps {
  refreshTrigger: number;
}

export default function SpreadsheetTabsPanel({
  refreshTrigger,
}: SpreadsheetTabsPanelProps) {
  const { toast } = useFeedback();
  const [tabs, setTabs] = useState<SpreadsheetTabGroup[]>([]);
  const [lastSync, setLastSync] = useState<DriveSyncSummary | null>(null);
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<
    "All" | "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10"
  >("All");
  const [selectedTabName, setSelectedTabName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [appsScriptUrl, setAppsScriptUrl] = useState("");
  const [savingUrl, setSavingUrl] = useState(false);
  const [showEasySetup, setShowEasySetup] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sectionInput, setSectionInput] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const [assigningSection, setAssigningSection] = useState(false);
  const [batchSize, setBatchSize] = useState<number>(60);
  const [gradeBatchSizes, setGradeBatchSizes] = useState<
    Record<"Grade 7" | "Grade 8" | "Grade 9" | "Grade 10", number>
  >({
    "Grade 7": 60,
    "Grade 8": 60,
    "Grade 9": 60,
    "Grade 10": 60,
  });
  const [customCapInput, setCustomCapInput] = useState<string>("60");
  const [savingBatchSize, setSavingBatchSize] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [testingEmail, setTestingEmail] = useState(false);

  const loadTabs = useCallback(async () => {
    setLoading(true);
    try {
      const [res, settingsRes] = await Promise.all([
        fetch("/api/tabs"),
        fetch("/api/settings/drive"),
      ]);
      if (settingsRes.ok) {
        const s = await settingsRes.json();
        setAppsScriptUrl(s.appsScriptUrl ?? "");
      }
      if (res.ok) {
        const data = await res.json();
        const loadedTabs: SpreadsheetTabGroup[] = data.tabs ?? [];
        setTabs(loadedTabs);
        setLastSync(data.lastSync ?? null);
        if (typeof data.batchSize === "number") {
          setBatchSize(data.batchSize);
        }
        if (data.gradeBatchSizes) {
          setGradeBatchSizes(data.gradeBatchSizes);
        }
        if (
          loadedTabs.length > 0 &&
          !loadedTabs.some((t) => t.tabName === selectedTabName)
        ) {
          setSelectedTabName(loadedTabs[0].tabName);
        }
      }
    } catch (err) {
      console.error("Failed to load tabs:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedTabName]);

  useEffect(() => {
    loadTabs();
  }, [loadTabs, refreshTrigger]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch("/api/tabs", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const err = data.error || "Sync failed.";
        setSyncError(err);
        toast({ type: "error", title: "Sync Failed", message: err });
        return;
      }
      const loadedTabs: SpreadsheetTabGroup[] = data.tabs ?? [];
      setTabs(loadedTabs);
      setLastSync(data.syncSummary ?? null);
      if (
        loadedTabs.length > 0 &&
        !loadedTabs.some((t) => t.tabName === selectedTabName)
      ) {
        setSelectedTabName(loadedTabs[0].tabName);
      }
      toast({
        type: "success",
        title: "Drive & Tabs Synced!",
        message:
          data.syncSummary?.message ||
          "60-student tabs and Drive files updated.",
      });
    } catch {
      const err = "Network error while syncing Drive and Spreadsheet tabs.";
      setSyncError(err);
      toast({ type: "error", title: "Sync Error", message: err });
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveAppsScriptUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUrl(true);
    setSyncError(null);
    try {
      const res = await fetch("/api/settings/drive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appsScriptUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncError(data.error || "Failed to save URL.");
        return;
      }
      setShowEasySetup(false);
      await handleSyncNow();
    } catch {
      setSyncError("Network error while saving Google Drive connection.");
    } finally {
      setSavingUrl(false);
    }
  };

  const handleCopyScript = async () => {
    const code = `function authorizeAllPermissions(){DriveApp.getRootFolder().getName();SpreadsheetApp.getActiveSpreadsheet();MailApp.getRemainingDailyQuota();Logger.log("All permissions authorized!")}function doPost(e){try{var d=JSON.parse(e.postData.contents);if(d.action==="set_admin_auth"){var pr=PropertiesService.getScriptProperties();pr.setProperty("adminPasswordHash",String(d.adminPasswordHash||""));pr.setProperty("adminSessionVersion",String(d.adminSessionVersion||"v1"));return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON)}if(d.action==="send_email"){var mo={to:d.to,subject:d.subject,htmlBody:d.htmlBody,name:d.senderName||"Las Piñas CAA National High School (No-Reply)",noReply:true,replyTo:d.replyTo||"noreply@deped.gov.ph"};if(d.attachmentBase64&&d.attachmentFilename){mo.attachments=[Utilities.newBlob(Utilities.base64Decode(d.attachmentBase64),"application/vnd.openxmlformats-officedocument.wordprocessingml.document",d.attachmentFilename)]}MailApp.sendEmail(mo);return ContentService.createTextOutput(JSON.stringify({ok:true,sentTo:d.to})).setMimeType(ContentService.MimeType.JSON)}var sy=d.schoolYear||"SY 2026-2027",rn=sy+" JHS Enrollment";if(d.action==="delete_student"){var tl=String(d.lrn||"").trim(),ri=DriveApp.getRootFolder().getFoldersByName(rn);if(ri.hasNext()&&tl){var rfd=ri.next();trashMatchingFiles(rfd,tl);var si=rfd.getFilesByName(sy+" JHS Master Enrollment");if(si.hasNext()){var ssd=SpreadsheetApp.openById(si.next().getId()),as=ssd.getSheets();for(var s=0;s<as.length;s++){var sh=as[s],v=sh.getDataRange().getValues();if(v.length<2)continue;var lc=-1;for(var h=0;h<v[0].length;h++){if(String(v[0][h]).trim().toUpperCase()==="LRN"){lc=h;break}}if(lc>=0){for(var r=v.length-1;r>=1;r--){if(String(v[r][lc]).trim()===tl)sh.deleteRow(r+1)}}}}}return ContentService.createTextOutput(JSON.stringify({ok:true,deletedLrn:tl})).setMimeType(ContentService.MimeType.JSON)}var rf=getOrCreateFolder(DriveApp.getRootFolder(),rn),pu=0,du=0,pl={};(d.files||[]).forEach(function(f){var tf=rf;(f.folderPath||"").split("/").forEach(function(p){if(p)tf=getOrCreateFolder(tf,p)});var b=Utilities.newBlob(Utilities.base64Decode(f.base64),f.mimeType,f.filename),df=upsertFile(tf,f.filename,b);if(f.kind==="photo"){try{df.setSharing(DriveApp.Access.ANYONE_WITH_LINK,DriveApp.Permission.VIEW)}catch(se){}pu++;pl[f.recordId]="https://drive.google.com/thumbnail?id="+df.getId()+"&sz=w600"}else{du++}});var ss=getOrCreateSpreadsheet(rf,sy+" JHS Master Enrollment"),tabs=d.tabs||[],at={};if(tabs.length===0){ss.getSheets().forEach(function(sh){sh.clearContents()})}else{tabs.forEach(function(t){at[t.tabName]=true;var s=ss.getSheetByName(t.tabName)||ss.insertSheet(t.tabName);s.clearContents();s.clearFormats();if(t.rows&&t.rows.length>0){var nr=t.rows.length,nc=t.rows[0].length,fr=s.getRange(1,1,nr,nc);fr.setValues(t.rows);fr.setFontFamily("Arial");fr.setFontSize(10);fr.setVerticalAlignment("middle");fr.setBorder(true,true,true,true,true,true,"#CBD5E1",SpreadsheetApp.BorderStyle.SOLID);s.setFrozenRows(1);var hr=s.getRange(1,1,1,nc);hr.setBackground("#1E3A8A");hr.setFontColor("#FFFFFF");hr.setFontWeight("bold");hr.setHorizontalAlignment("center");hr.setWrap(true);s.setRowHeight(1,32);if(nr>1){var sc=-1;for(var hc=0;hc<nc;hc++){if(String(t.rows[0][hc]).trim().toUpperCase()==="STATUS"){sc=hc+1;break}}for(var ri=2;ri<=nr;ri++){s.getRange(ri,1,1,nc).setBackground(ri%2===0?"#FFFFFF":"#F8FAFC");if(sc>0){var sv=String(t.rows[ri-1][sc-1]||""),st=s.getRange(ri,sc);st.setFontWeight("bold");st.setHorizontalAlignment("center");if(sv==="Enrolled"){st.setBackground("#DCFCE7");st.setFontColor("#166534")}else if(sv==="Temporarily Enrolled"){st.setBackground("#FEF3C7");st.setFontColor("#92400E")}}}}s.autoResizeColumns(1,nc)}});var cs=ss.getSheets();for(var i=cs.length-1;i>=0;i--){if(!at[cs[i].getName()]&&ss.getSheets().length>1)ss.deleteSheet(cs[i])}}return ContentService.createTextOutput(JSON.stringify({ok:true,rootFolderId:rf.getId(),rootFolderUrl:rf.getUrl(),spreadsheetId:ss.getId(),spreadsheetUrl:ss.getUrl(),photosUploaded:pu,docsUploaded:du,photoLinks:pl})).setMimeType(ContentService.MimeType.JSON)}catch(err){return ContentService.createTextOutput(JSON.stringify({ok:false,error:String(err)})).setMimeType(ContentService.MimeType.JSON)}}function doGet(e){try{if(e&&e.parameter&&e.parameter.action==="get_admin_auth"){var pr=PropertiesService.getScriptProperties();return ContentService.createTextOutput(JSON.stringify({ok:true,adminPasswordHash:pr.getProperty("adminPasswordHash")||"",adminSessionVersion:pr.getProperty("adminSessionVersion")||""})).setMimeType(ContentService.MimeType.JSON)}var sy=(e&&e.parameter&&e.parameter.schoolYear)||"SY 2026-2027",rn=sy+" JHS Enrollment",ri=DriveApp.getRootFolder().getFoldersByName(rn);if(!ri.hasNext())return ContentService.createTextOutput(JSON.stringify({ok:true,records:[]})).setMimeType(ContentService.MimeType.JSON);var rf=ri.next(),si=rf.getFilesByName(sy+" JHS Master Enrollment");if(!si.hasNext())return ContentService.createTextOutput(JSON.stringify({ok:true,records:[]})).setMimeType(ContentService.MimeType.JSON);var ss=SpreadsheetApp.openById(si.next().getId()),sh=ss.getSheets(),seen={},rec=[];for(var s=0;s<sh.length;s++){var v=sh[s].getDataRange().getDisplayValues();if(v.length<2)continue;var h=v[0];for(var r=1;r<v.length;r++){var o={};for(var c=0;c<h.length;c++)o[String(h[c])]=v[r][c]!==undefined?String(v[r][c]):"";var lrn=o["LRN"]||"";if(lrn&&!seen[lrn]){seen[lrn]=true;rec.push(o)}}}return ContentService.createTextOutput(JSON.stringify({ok:true,records:rec})).setMimeType(ContentService.MimeType.JSON)}catch(err){return ContentService.createTextOutput(JSON.stringify({ok:false,error:String(err)})).setMimeType(ContentService.MimeType.JSON)}}function trashMatchingFiles(f,lrn){var fl=f.getFiles();while(fl.hasNext()){var x=fl.next(),n=x.getName();if(n.indexOf(lrn+"_")===0||n.indexOf("Kasunduan_"+lrn+"_")===0)x.setTrashed(true)}var sf=f.getFolders();while(sf.hasNext())trashMatchingFiles(sf.next(),lrn)}function getOrCreateFolder(p,n){var i=p.getFoldersByName(n);return i.hasNext()?i.next():p.createFolder(n)}function upsertFile(f,n,b){var i=f.getFilesByName(n);while(i.hasNext())i.next().setTrashed(true);return f.createFile(b)}function getOrCreateSpreadsheet(f,n){var i=f.getFilesByName(n);if(i.hasNext())return SpreadsheetApp.openById(i.next().getId());var ss=SpreadsheetApp.create(n);DriveApp.getFileById(ss.getId()).moveTo(f);return ss}`;
    await navigator.clipboard.writeText(code);
    setCopiedCode(true);
    toast({
      type: "info",
      title: "Script Code Copied",
      message:
        "Paste in script.google.com, Run authorizeAllPermissions, then Deploy.",
    });
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingEmail(true);
    try {
      const res = await fetch("/api/settings/drive/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Email Permission / Config Error",
          message: data.error || "Test email failed.",
        });
        return;
      }
      toast({
        type: "success",
        title: "Test Email Sent!",
        message: `Check ${data.sentTo} inbox. Automatic parent emails are working!`,
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to run email test.",
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const filteredTabs =
    selectedGradeFilter === "All"
      ? tabs
      : tabs.filter((t) => t.tabName.includes(selectedGradeFilter));

  const activeTargetCap =
    selectedGradeFilter === "All"
      ? batchSize
      : gradeBatchSizes[selectedGradeFilter];

  useEffect(() => {
    setCustomCapInput(String(activeTargetCap));
  }, [activeTargetCap]);

  const handleUpdateBatchSize = async (
    nextSize: number,
    targetGrade: "All" | "Grade 7" | "Grade 8" | "Grade 9" | "Grade 10" = selectedGradeFilter
  ) => {
    const clamped = Math.max(20, Math.min(250, Math.round(Number(nextSize) || 60)));
    setSavingBatchSize(true);
    try {
      const res = await fetch("/api/tabs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchSize: clamped, grade: targetGrade }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Batch Size Error",
          message: data.error || "Could not update batch size.",
        });
        return;
      }
      if (typeof data.batchSize === "number") setBatchSize(data.batchSize);
      if (data.gradeBatchSizes) setGradeBatchSizes(data.gradeBatchSizes);
      setTabs(data.tabs ?? []);
      toast({
        type: "success",
        title: `${targetGrade === "All" ? "All Grades" : targetGrade} Capacity Set to ${clamped}`,
        message: `Balanced up to ${clamped} students per section (supports <60 or >60). Click 'Re-sort & Sync Drive / Sheets' to update Google Drive.`,
      });
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to update section capacity.",
      });
    } finally {
      setSavingBatchSize(false);
    }
  };

  const activeTab =
    filteredTabs.find((t) => t.tabName === selectedTabName) ??
    filteredTabs[0] ??
    tabs[0];

  useEffect(() => {
    if (!activeTab) return;
    const first = activeTab.students[0];
    const currentSec =
      first?.section && first.section !== "To Be Assigned" ? first.section : "";
    const currentRoom =
      first?.room_number && first.room_number !== "To Be Assigned"
        ? first.room_number
        : "";
    setSectionInput(currentSec);
    setRoomInput(currentRoom);
  }, [activeTab?.tabName]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAssignSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    setAssigningSection(true);
    try {
      const res = await fetch("/api/tabs/assign-section", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tabName: activeTab.tabName,
          sectionName: sectionInput.trim() || "To Be Assigned",
          roomNumber: roomInput.trim() || "To Be Assigned",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: "error",
          title: "Section Assignment Failed",
          message: data.error || "Could not assign section.",
        });
        return;
      }
      toast({
        type: "success",
        title: "Section & Room Assigned!",
        message: `Assigned "${data.sectionName}" (Room: ${data.roomNumber}) to ${data.updatedCount} student(s) in ${activeTab.tabName}.`,
      });
      setSectionInput("");
      setRoomInput("");
      await loadTabs();
    } catch {
      toast({
        type: "error",
        title: "Network Error",
        message: "Failed to assign section.",
      });
    } finally {
      setAssigningSection(false);
    }
  };

  const handleDownloadTabCsv = (tab: SpreadsheetTabGroup) => {
    const escapeCsv = (val: string) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headerLine = EXACT_SPREADSHEET_HEADERS.map(escapeCsv).join(",");
    const rowLines = tab.students.map((s) =>
      enrollmentToSpreadsheetRow(s, tab.tabName).map(escapeCsv).join(",")
    );

    const csv = [headerLine, ...rowLines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tab.tabName.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Drive & Sheets Sync Control Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div
            data-tour="drive-sync-controls"
            className="flex flex-wrap items-center gap-2"
          >
              <Cloud className="h-5 w-5 text-blue-700" />
              <h3 className="text-base font-bold text-slate-900">
                Google Drive Folders &amp; 60-Student Spreadsheet Tabs
              </h3>
              {lastSync && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    lastSync.mode === "google-api"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-blue-100 text-blue-800"
                  }`}
                >
                  {lastSync.mode === "google-api"
                    ? "Google Drive & Sheets Live"
                    : "Local Drive Mirror Mode"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              Grade 7 enrollees are prioritized, alphabetized by LAST NAME,
              balanced (30 Male / 30 Female) per 60-student tab, and learners
              with 88+ average or PWD/SNED are evenly scattered across all
              batches. Transferees (Grades 7–10) are grouped into 60-student
              tabs with grade level and Public/Private origin.
            </p>
            {lastSync && (
              <p className="text-[11px] text-slate-500">
                Last synced: {new Date(lastSync.syncedAt).toLocaleString()} •{" "}
                {lastSync.foldersCreated.length} folder(s) •{" "}
                {lastSync.photosUploaded} photo(s) uploaded
              </p>
            )}
          </div>

          <div
            data-tour="drive-sync-controls"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center"
          >
            <button
              type="button"
              onClick={() => setShowEasySetup((v) => !v)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Link2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
              <span>{appsScriptUrl ? "Drive Connected" : "Connect Google Drive (Easy)"}</span>
            </button>
            {lastSync?.rootFolderUrl && (
              <a
                href={lastSync.rootFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Open Drive Folder</span>
              </a>
            )}
            {lastSync?.spreadsheetUrl && (
              <a
                href={lastSync.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span>Open Google Sheet</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-800 disabled:opacity-60"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{syncing ? "Syncing..." : "Re-sort & Sync Drive / Sheets"}</span>
            </button>
          </div>
        </div>

        {syncError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
            {syncError}
          </div>
        )}

        {showEasySetup && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-800">
            <h4 className="mb-1.5 font-bold text-blue-900">
              Easy Google Drive Connection (Just Click Allow — No Cloud Console!)
            </h4>
            <ol className="mb-3 list-inside list-decimal space-y-1 text-slate-700">
              <li>
                Open{" "}
                <a
                  href="https://script.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-blue-700 underline"
                >
                  script.google.com
                </a>{" "}
                and click <strong>New Project</strong>.
              </li>
              <li>
                Click{" "}
                <button
                  type="button"
                  onClick={handleCopyScript}
                  className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-semibold text-blue-700 shadow-xs ring-1 ring-blue-200 hover:bg-blue-50"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Script Code
                    </>
                  )}
                </button>{" "}
                and paste it into the editor (replace everything), then Save.
              </li>
              <li>
                <strong>Important for Email:</strong> In the top toolbar of{" "}
                <code className="rounded bg-white px-1">script.google.com</code>
                , select{" "}
                <code className="rounded bg-white px-1">
                  authorizeAllPermissions
                </code>{" "}
                and click <strong>Run → Review permissions → Allow</strong>.
                (This grants Gmail <code className="rounded bg-white px-1">MailApp.sendEmail</code> permission!)
              </li>
              <li>
                Click <strong>Deploy → New deployment → Web app</strong>, set{" "}
                <strong>Who has access: Anyone</strong>, click{" "}
                <strong>Deploy</strong>, and click <strong>Allow</strong>.
              </li>
              <li>Paste the Web App URL below and click Save &amp; Sync:</li>
            </ol>
            <form
              onSubmit={handleSaveAppsScriptUrl}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="url"
                value={appsScriptUrl}
                onChange={(e) => setAppsScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingUrl}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingUrl ? "Saving..." : "Save & Sync to Drive"}
              </button>
            </form>

            <form
              onSubmit={handleTestEmail}
              className="mt-3 flex flex-col gap-2 border-t border-blue-200 pt-3 sm:flex-row"
            >
              <input
                type="email"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="Test email address (e.g. your-email@gmail.com)"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={testingEmail}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {testingEmail ? "Testing..." : "Send Test Email"}
              </button>
            </form>
          </div>
        )}

        {lastSync?.foldersCreated && lastSync.foldersCreated.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-[11px] font-semibold text-slate-500">
              Folders:
            </span>
            {lastSync.foldersCreated.map((f) => (
              <span
                key={f}
                className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {f}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Tabs Selector + Active Tab Sheet Preview */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white/95 py-12 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          Computing 60-student tabs...
        </div>
      ) : tabs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white/95 py-12 text-center text-sm text-slate-500">
          No enrollees yet. Submit an enrollment to generate spreadsheet tabs.
        </div>
      ) : (
        <div className="space-y-4">
          {/* ScanMo / KeyPop Per-Grade Export Card */}
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-950 sm:text-sm">
                  ScanMo / KeyPop Student Masterlist (Per Grade Level)
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-600 sm:text-xs">
                  Format:{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-emerald-900 ring-1 ring-emerald-200">
                    StudentID, CustomID, FirstName, LastName, GradeLevel, Section
                  </code>{" "}
                  (StudentID is blank; all students per grade are grouped together and synced to{" "}
                  <strong>Grade 7 / 8 / 9 / 10</strong> folders in Google Drive).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
                {(
                  ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "All"] as const
                ).map((g) => (
                  <a
                    key={g}
                    href={`/api/tabs/keypop?grade=${encodeURIComponent(g)}`}
                    download
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-2xs transition ${
                      g === "All"
                        ? "col-span-2 bg-emerald-700 text-white hover:bg-emerald-800 sm:col-span-1"
                        : "border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>{g === "All" ? "All Grades CSV" : `${g} KeyPop`}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Grade Level Switcher + Batch Cards (Grades 7–10) */}
          <div
            data-tour="grade-batch-switcher"
            className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:p-5"
          >
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  1. Choose Grade Level &amp; Batch (Grades 7–10)
                </span>
                <p className="text-[11px] text-slate-500">
                  Flexible capacity (<strong className="text-slate-700">&lt;60 or &gt;60</strong>) per grade level — learners are evenly balanced across sections.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-1.5">
                <span className="text-[11px] font-bold text-indigo-900">
                  Max / Section ({selectedGradeFilter === "All" ? "All Grades" : selectedGradeFilter}):
                </span>
                <select
                  value={
                    [35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 120].includes(
                      activeTargetCap
                    )
                      ? activeTargetCap
                      : "custom"
                  }
                  onChange={(e) => {
                    if (e.target.value === "custom") return;
                    const val = Number(e.target.value);
                    setCustomCapInput(String(val));
                    handleUpdateBatchSize(val, selectedGradeFilter);
                  }}
                  disabled={savingBatchSize}
                  aria-label="Max students per section"
                  className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-950"
                >
                  <optgroup label="Lower than 60">
                    <option value={35}>35 students</option>
                    <option value={40}>40 students</option>
                    <option value={45}>45 students</option>
                    <option value={50}>50 students</option>
                    <option value={55}>55 students</option>
                  </optgroup>
                  <optgroup label="Standard">
                    <option value={60}>60 (Default)</option>
                  </optgroup>
                  <optgroup label="Higher than 60">
                    <option value={65}>65 students</option>
                    <option value={70}>70 students</option>
                    <option value={75}>75 students</option>
                    <option value={80}>80 students</option>
                    <option value={90}>90 students</option>
                    <option value={100}>100 students</option>
                    <option value={120}>120 students</option>
                  </optgroup>
                  {![35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 120].includes(
                    activeTargetCap
                  ) && (
                    <option value="custom">Custom ({activeTargetCap})</option>
                  )}
                </select>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={20}
                    max={250}
                    value={customCapInput}
                    onChange={(e) => setCustomCapInput(e.target.value)}
                    aria-label="Custom max students per section"
                    className="w-16 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-center text-xs font-bold text-indigo-950"
                  />
                  <button
                    type="button"
                    disabled={savingBatchSize}
                    onClick={() =>
                      handleUpdateBatchSize(
                        Number(customCapInput),
                        selectedGradeFilter
                      )
                    }
                    className="rounded-lg bg-indigo-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:flex lg:flex-wrap lg:gap-2">
              {(
                ["All", "Grade 7", "Grade 8", "Grade 9", "Grade 10"] as const
              ).map((grade) => {
                const count =
                  grade === "All"
                    ? tabs.length
                    : tabs.filter((t) => t.tabName.includes(grade)).length;
                const active = selectedGradeFilter === grade;
                return (
                  <button
                    key={grade}
                    type="button"
                    onClick={() => {
                      setSelectedGradeFilter(grade);
                      const nextList =
                        grade === "All"
                          ? tabs
                          : tabs.filter((t) => t.tabName.includes(grade));
                      if (
                        nextList.length > 0 &&
                        !nextList.some((t) => t.tabName === selectedTabName)
                      ) {
                        setSelectedTabName(nextList[0].tabName);
                      }
                    }}
                    className={`min-h-[38px] rounded-xl px-2.5 py-1.5 text-center text-xs font-bold transition lg:px-4 ${
                      active
                        ? "bg-blue-700 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {grade} ({count})
                  </button>
                );
              })}
            </div>

            {/* Responsive Batch Cards */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTabs.map((tab) => {
                const isSelected = activeTab?.tabName === tab.tabName;
                const first = tab.students[0];
                const hasSec =
                  Boolean(first?.section) &&
                  first.section !== "To Be Assigned";
                const hasRoom =
                  Boolean(first?.room_number) &&
                  first.room_number !== "To Be Assigned";
                return (
                  <button
                    key={tab.tabName}
                    type="button"
                    onClick={() => setSelectedTabName(tab.tabName)}
                    className={`flex flex-col gap-1.5 rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? "border-blue-600 bg-blue-700 text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold sm:text-sm">
                        <Table2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{tab.tabName}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          hasSec
                            ? isSelected
                              ? "bg-emerald-500 text-white"
                              : "bg-emerald-100 text-emerald-800"
                            : isSelected
                            ? "bg-amber-400 text-amber-950"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {hasSec
                          ? `✓ ${first.section}${hasRoom ? ` • ${first.room_number}` : ""}`
                          : "Unassigned"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={
                          isSelected ? "text-blue-100" : "text-slate-500"
                        }
                      >
                        {tab.totalCount}/{tab.batchCapacity ?? batchSize} slots filled
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-semibold ${
                          isSelected
                            ? "bg-blue-800 text-blue-100"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {tab.maleCount}M / {tab.femaleCount}F
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prominent Assign Batch, Section & Room Number Card (All Grades 7–10) */}
          {activeTab && (
            <form
              data-tour="assign-section-form"
              onSubmit={handleAssignSection}
              className="rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/70 p-4 shadow-sm sm:p-5"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-indigo-950 sm:text-base">
                    2. Assign Batch, Section &amp; Room Number (Grades 7–10)
                  </h4>
                  <p className="text-xs text-slate-600">
                    Pick any batch from Grade 7, 8, 9, or 10 — saving updates
                    all students in that batch and renames the Google Drive{" "}
                    <strong>SCHOOL ID</strong> folder in real time.
                  </p>
                </div>
                <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
                  {activeTab.totalCount} Student(s) in Batch
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Target Grade &amp; Batch
                  </label>
                  <select
                    value={activeTab.tabName}
                    onChange={(e) => setSelectedTabName(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  >
                    {tabs.map((t) => (
                      <option key={t.tabName} value={t.tabName}>
                        {t.tabName} ({t.totalCount}/{t.batchCapacity ?? batchSize})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Section Name
                  </label>
                  <input
                    type="text"
                    value={sectionInput}
                    onChange={(e) => setSectionInput(e.target.value)}
                    placeholder="e.g. 7 - Appreciation / 8 - Rizal"
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Room Number
                  </label>
                  <input
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="e.g. L-206 / Rm 104"
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={assigningSection}
                    className="min-h-[42px] w-full rounded-xl bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-indigo-800 disabled:opacity-60"
                  >
                    {assigningSection
                      ? "Saving & Renaming Drive..."
                      : "Assign Section & Sync Drive"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Active Tab Table */}
          {activeTab && (
            <div className="rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm">
              <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {activeTab.tabName}{" "}
                    <span className="font-normal text-slate-500">
                      ({activeTab.category})
                    </span>
                  </h4>
                  <p className="text-xs text-slate-500">
                    {activeTab.totalCount} of {activeTab.batchCapacity ?? batchSize} slots filled •{" "}
                    {activeTab.maleCount} Male, {activeTab.femaleCount} Female
                  </p>
                </div>

                <div className="w-full sm:w-auto">
                  <div
                    data-tour="batch-downloads"
                    className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center"
                  >
                  <a
                    href={`/api/tabs/roster?tab=${encodeURIComponent(
                      activeTab.tabName
                    )}&section=${encodeURIComponent(
                      activeTab.students.find(
                        (s) => s.section && s.section !== "To Be Assigned"
                      )?.section || ""
                    )}&room=${encodeURIComponent(
                      activeTab.students.find(
                        (s) =>
                          s.room_number && s.room_number !== "To Be Assigned"
                      )?.room_number || ""
                    )}&v=${refreshTrigger}`}
                    download
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    Download Class/Batch Roster (.docx)
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDownloadTabCsv(activeTab)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    Download Tab CSV
                  </button>
                  </div>
                </div>
              </div>

              {/* Mobile Card View (< md) */}
              <div className="grid grid-cols-1 gap-2.5 p-3 md:hidden">
                {activeTab.students.map((s, idx) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-extrabold text-slate-900">
                          {idx + 1}. {s.last_name}, {s.first_name} {s.middle_name}{" "}
                          {s.extension}
                        </p>
                        <p className="font-mono text-[11px] text-slate-600">
                          LRN: {s.lrn}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          s.sex === "Male"
                            ? "bg-sky-100 text-sky-800"
                            : "bg-pink-100 text-pink-800"
                        }`}
                      >
                        {s.sex}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                        {s.grade_level}
                      </span>
                      {s.general_average && (
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            Number.parseFloat(s.general_average) >= 88
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          Avg: {s.general_average}
                        </span>
                      )}
                      {s.pwd_sned && s.pwd_sned !== "None" && (
                        <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                          {s.pwd_sned}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          s.section && s.section !== "To Be Assigned"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {s.section || "To Be Assigned"} • Rm{" "}
                        {s.room_number || "TBA"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-200/80 pt-1.5 text-[11px] text-slate-600">
                      <span className="truncate pr-2">
                        Guardian: {s.guardian_name} ({s.guardian_contact})
                      </span>
                      {s.drive_photo_url && s.drive_photo_url.startsWith("http") && (
                        <a
                          href={s.drive_photo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-700 hover:underline"
                        >
                          Photo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet / Laptop / Desktop Table (>= md) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100/80 font-bold uppercase tracking-wider text-slate-600">
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">LAST NAME</th>
                      <th className="px-3 py-2.5">FIRST NAME</th>
                      <th className="px-3 py-2.5">MIDDLE NAME</th>
                      <th className="px-3 py-2.5">EXT</th>
                      <th className="px-3 py-2.5">SEX</th>
                      <th className="px-3 py-2.5">LRN</th>
                      <th className="px-3 py-2.5">BIRTHDATE</th>
                      <th className="px-3 py-2.5">ADDRESS</th>
                      <th className="px-3 py-2.5">GUARDIAN&apos;S NAME</th>
                      <th className="px-3 py-2.5">CONTACT #</th>
                      <th className="px-3 py-2.5">GRADE / ORIGIN</th>
                      <th className="px-3 py-2.5">AVG / PWD-SNED</th>
                      <th className="px-3 py-2.5">SECTION &amp; ROOM</th>
                      <th className="px-3 py-2.5">DRIVE PHOTO</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeTab.students.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 font-mono text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {s.last_name}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {s.first_name}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.middle_name}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {s.extension}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              s.sex === "Male"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-pink-100 text-pink-800"
                            }`}
                          >
                            {s.sex}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          {s.lrn}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.birthdate}
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-slate-600">
                          {[s.house_number, s.street, s.barangay, s.city_address]
                            .filter(Boolean)
                            .join(", ")}
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {s.guardian_name}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.guardian_contact}
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-semibold text-blue-800">
                            {s.grade_level}
                          </span>
                          {s.origin_school_type && (
                            <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {s.origin_school_type}
                            </span>
                          )}
                          {s.origin_school_name && (
                            <div className="text-[10px] text-slate-500">
                              {s.origin_school_name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {s.general_average && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  Number.parseFloat(s.general_average) >= 88
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {s.general_average}
                              </span>
                            )}
                            {s.pwd_sned && s.pwd_sned !== "None" && (
                              <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                {s.pwd_sned}
                              </span>
                            )}
                            {!s.general_average &&
                              (!s.pwd_sned || s.pwd_sned === "None") && (
                                <span className="text-slate-400">—</span>
                              )}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`inline-block w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                s.section && s.section !== "To Be Assigned"
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {s.section || "To Be Assigned"}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              Room: {s.room_number || "To Be Assigned"}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {s.drive_photo_url ? (
                            s.drive_photo_url.startsWith("http") ? (
                              <a
                                href={s.drive_photo_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                              >
                                Drive Link <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="font-mono text-[10px] text-emerald-700">
                                {s.drive_photo_id || "Synced"}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
