/**
 * Google Apps Script Bridge for JHS Enrollment System
 *
 * IMPORTANT FIRST-TIME / UPDATE SETUP:
 * 1. Open https://script.google.com and paste this entire code, then Save (Ctrl+S).
 * 2. In the top toolbar, select "authorizeAllPermissions" from the function dropdown
 *    and click "Run" -> Review permissions -> Allow (this grants Drive, Sheets, AND Gmail).
 * 3. Click Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone) -> Deploy.
 * 4. Copy the Web App URL and paste it in the Admin Dashboard (or GOOGLE_APPS_SCRIPT_URL).
 */

function authorizeAllPermissions() {
  DriveApp.getRootFolder().getName();
  SpreadsheetApp.getActiveSpreadsheet();
  MailApp.getRemainingDailyQuota();
  Logger.log("All permissions (Drive, Sheets, MailApp) authorized!");
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    // Action 0: Persist Admin Auth (password hash & session version) across serverless instances
    if (data.action === "set_admin_auth") {
      var props = PropertiesService.getScriptProperties();
      props.setProperty("adminPasswordHash", String(data.adminPasswordHash || ""));
      props.setProperty("adminSessionVersion", String(data.adminSessionVersion || "v1"));
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Action 0c: Persist Balik-Aral & OHSP lock/unlock state across serverless instances
    if (data.action === "set_special_programs_lock") {
      var propsLock = PropertiesService.getScriptProperties();
      propsLock.setProperty("specialProgramsUnlocked", data.unlocked ? "1" : "0");
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, unlocked: Boolean(data.unlocked) })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Action 0b: Store temporary HD Photo Op session image (30-min chunked cache) for cross-device sync
    if (data.action === "save_photo_session") {
      var cache = CacheService.getScriptCache();
      var sid = String(data.sessionId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      var rawPhoto = String(data.id_photo || "");
      var pVer = String(data.photoVersion || Date.now());
      if (sid && rawPhoto) {
        var chunkSize = 80000;
        var chunks = Math.ceil(rawPhoto.length / chunkSize);
        var entries = {};
        entries["photo_" + sid + "_n"] = String(chunks);
        entries["photo_" + sid + "_v"] = pVer;
        for (var c = 0; c < chunks; c++) {
          entries["photo_" + sid + "_" + c] = rawPhoto.substring(c * chunkSize, (c + 1) * chunkSize);
        }
        cache.putAll(entries, 1800);
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, photoVersion: pVer })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Action 1: Send Email Ticket (+ optional Kasunduan .docx attachment)
    if (data.action === "send_email") {
      var recipient = String(data.to || "").trim();
      var mailOpts = {
        to: recipient,
        subject: data.subject,
        htmlBody: data.htmlBody,
        name: data.senderName || "Las Piñas CAA National High School (No-Reply)",
        noReply: true,
      };
      if (data.attachmentBase64 && data.attachmentFilename) {
        mailOpts.attachments = [
          Utilities.newBlob(
            Utilities.base64Decode(data.attachmentBase64),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            data.attachmentFilename
          ),
        ];
      }
      try {
        MailApp.sendEmail(mailOpts);
      } catch (mailErr) {
        // Consumer @gmail.com accounts may reject noReply: true; retry without noReply
        delete mailOpts.noReply;
        MailApp.sendEmail(mailOpts);
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, sentTo: recipient })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var schoolYear = data.schoolYear || "SY 2027-2028";
    var rootName = schoolYear + " JHS Enrollment";

    // Action 2: Delete a specific student's row(s) and Drive files (ID photo & Kasunduan)
    if (data.action === "delete_student") {
      var delLock = LockService.getScriptLock();
      delLock.waitLock(25000);
      try {
        var targetLrn = String(data.lrn || "").trim();
        var rootIt = DriveApp.getRootFolder().getFoldersByName(rootName);
        if (rootIt.hasNext() && targetLrn) {
          var rf = rootIt.next();
          trashMatchingFilesRecursively(rf, targetLrn);

          var gradeFolders = ["Grade 7", "Grade 8", "Grade 9", "Grade 10"];
          var spreadsheetsToClean = [];
          var ssName = schoolYear + " JHS Master Enrollment";
          var ssIt = rf.getFilesByName(ssName);
          if (ssIt.hasNext()) {
            spreadsheetsToClean.push(SpreadsheetApp.openById(ssIt.next().getId()));
          }
          for (var gf = 0; gf < gradeFolders.length; gf++) {
            var gName = gradeFolders[gf];
            var gFolderIt = rf.getFoldersByName(gName);
            if (gFolderIt.hasNext()) {
              var gFolder = gFolderIt.next();
              var gSsIt = gFolder.getFilesByName(gName + " - Enrolled Students");
              if (gSsIt.hasNext()) {
                spreadsheetsToClean.push(SpreadsheetApp.openById(gSsIt.next().getId()));
              }
              var gKpIt = gFolder.getFilesByName(gName + " - KeyPop ScanMo List");
              if (gKpIt.hasNext()) {
                spreadsheetsToClean.push(SpreadsheetApp.openById(gKpIt.next().getId()));
              }
            }
          }
          for (var ssi = 0; ssi < spreadsheetsToClean.length; ssi++) {
            var ssDel = spreadsheetsToClean[ssi];
            var allSheets = ssDel.getSheets();
            for (var si = 0; si < allSheets.length; si++) {
              var sh = allSheets[si];
              var vals = sh.getDataRange().getValues();
              if (vals.length < 2) continue;
              var hdrs = vals[0];
              var lrnCol = -1;
              for (var hi = 0; hi < hdrs.length; hi++) {
                var hKey = String(hdrs[hi]).trim().toUpperCase();
                if (hKey === "LRN" || hKey === "CUSTOMID") {
                  lrnCol = hi;
                  break;
                }
              }
              if (lrnCol >= 0) {
                for (var ri = vals.length - 1; ri >= 1; ri--) {
                  if (String(vals[ri][lrnCol]).replace(/\D/g, "") === targetLrn.replace(/\D/g, "")) {
                    sh.deleteRow(ri + 1);
                  }
                }
              }
            }
          }
        }
        return ContentService.createTextOutput(
          JSON.stringify({ ok: true, deletedLrn: targetLrn })
        ).setMimeType(ContentService.MimeType.JSON);
      } finally {
        delLock.releaseLock();
      }
    }

    // Action 3: Full Sync (Folders, Photos, .docx, and Master Sheet Tabs) with Concurrency Lock
    var syncLock = LockService.getScriptLock();
    syncLock.waitLock(30000);
    try {
    var rootFolder = getOrCreateFolder(DriveApp.getRootFolder(), rootName);
    var photosUploaded = 0;
    var docsUploaded = 0;
    var photoLinks = {};
    var photoLinksByLrn = {};

    var files = data.files || [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var targetFolder = rootFolder;
      var parts = (f.folderPath || "").split("/");
      for (var p = 0; p < parts.length; p++) {
        if (parts[p]) {
          targetFolder = getOrCreateFolder(targetFolder, parts[p]);
        }
      }
      var blob = Utilities.newBlob(
        Utilities.base64Decode(f.base64),
        f.mimeType,
        f.filename
      );
      var driveFile = upsertFile(targetFolder, f.filename, blob);
      if (f.kind === "photo") {
        try {
          driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (shareErr) {
          // Ignore if domain policy restricts link sharing
        }
        photosUploaded++;
        var thumbUrl = "https://drive.google.com/thumbnail?id=" + driveFile.getId() + "&sz=w600";
        photoLinks[f.recordId] = thumbUrl;
        if (f.lrn) {
          photoLinksByLrn[String(f.lrn).trim()] = thumbUrl;
        }
      } else {
        docsUploaded++;
      }
    }

    var sheetName = schoolYear + " JHS Master Enrollment";
    var ss = getOrCreateSpreadsheet(rootFolder, sheetName);
    var tabs = data.tabs || [];

    // Ensure dedicated Grade 7, Grade 8, Grade 9, and Grade 10 folders exist,
    // plus SCHOOL ID/{Grade 7, Grade 8, Grade 9, Grade 10} for HD ID photos
    var gradeLevels = ["Grade 7", "Grade 8", "Grade 9", "Grade 10"];
    var gradeFolderMap = {};
    var schoolIdRootFolder = getOrCreateFolder(rootFolder, "SCHOOL ID");
    var schoolIdGradeMap = {};
    for (var g = 0; g < gradeLevels.length; g++) {
      var gradeName = gradeLevels[g];
      gradeFolderMap[gradeName] = getOrCreateFolder(rootFolder, gradeName);
      schoolIdGradeMap[gradeName] = getOrCreateFolder(schoolIdRootFolder, gradeName);
    }

    // Real-time rename of SCHOOL ID batch folders when sections are assigned
    var renames = data.schoolIdRenames || [];
    for (var rn = 0; rn < renames.length; rn++) {
      var rItem = renames[rn];
      var gFolderForRename = schoolIdGradeMap[rItem.gradeLevel] || getOrCreateFolder(schoolIdRootFolder, rItem.gradeLevel || "Grade 7");
      if (rItem.oldName && rItem.newName && rItem.oldName !== rItem.newName) {
        var oldIt = gFolderForRename.getFoldersByName(rItem.oldName);
        if (oldIt.hasNext()) {
          var existingNewIt = gFolderForRename.getFoldersByName(rItem.newName);
          if (!existingNewIt.hasNext()) {
            oldIt.next().setName(rItem.newName);
          }
        }
      }
    }

    if (data.upsertStudent) {
      // Lossless concurrent append/upsert for a single student submission
      // (Never clears or overwrites other simultaneous enrollees)
      var up = data.upsertStudent;
      // If photo was just uploaded in this same request, inject the Drive link into row
      var rowCopy = up.row ? up.row.slice() : [];
      if (up.headers && rowCopy.length === up.headers.length && data.files && data.files.length > 0) {
        for (var fi = 0; fi < data.files.length; fi++) {
          var df = data.files[fi];
          if (df.kind === "photo" && photoLinks[df.recordId]) {
            for (var hi = 0; hi < up.headers.length; hi++) {
              if (String(up.headers[hi]).trim().toUpperCase() === "DRIVE PHOTO LINK") {
                rowCopy[hi] = photoLinks[df.recordId];
                break;
              }
            }
          }
        }
      }

      upsertStudentRowToSpreadsheet(ss, up.targetTab, up.headers, rowCopy, up.lrn, up.maxBatchSize);
      var targetGradeFolder = gradeFolderMap[up.gradeLevel] || getOrCreateFolder(rootFolder, up.gradeLevel || "Grade 7");
      var gradeSsUp = getOrCreateSpreadsheet(targetGradeFolder, (up.gradeLevel || "Grade 7") + " - Enrolled Students");
      upsertStudentRowToSpreadsheet(gradeSsUp, up.targetTab, up.headers, rowCopy, up.lrn, up.maxBatchSize);
      if (up.keypopHeaders && up.keypopRow) {
        var kpSsUp = getOrCreateSpreadsheet(targetGradeFolder, (up.gradeLevel || "Grade 7") + " - KeyPop ScanMo List");
        upsertKeyPopRowToSpreadsheet(kpSsUp, up.keypopHeaders, up.keypopRow, up.lrn);
      }
    } else {
      // Inject newly uploaded photoLinks into tabs BEFORE writing Master & Grade spreadsheets
      for (var ti = 0; ti < tabs.length; ti++) {
        var tabObj = tabs[ti];
        if (!tabObj.rows || tabObj.rows.length < 2) continue;
        var tHeaders = tabObj.rows[0];
        var tLrnCol = -1;
        var tPhotoCol = -1;
        for (var th = 0; th < tHeaders.length; th++) {
          var hUp = String(tHeaders[th]).trim().toUpperCase();
          if (hUp === "LRN") tLrnCol = th;
          if (hUp === "DRIVE PHOTO LINK") tPhotoCol = th;
        }
        if (tLrnCol >= 0 && tPhotoCol >= 0) {
          for (var tr = 1; tr < tabObj.rows.length; tr++) {
            var rowLrn = String(tabObj.rows[tr][tLrnCol] || "").trim();
            if (rowLrn && photoLinksByLrn[rowLrn]) {
              tabObj.rows[tr][tPhotoCol] = photoLinksByLrn[rowLrn];
            }
          }
        }
      }

      writeTabsToSpreadsheet(ss, tabs);

      for (var g2 = 0; g2 < gradeLevels.length; g2++) {
        var gName2 = gradeLevels[g2];
        var gFolder2 = gradeFolderMap[gName2];
        var gradeTabs = [];
        for (var gt = 0; gt < tabs.length; gt++) {
          var tName = String(tabs[gt].tabName || "");
          if (tName.indexOf(gName2) !== -1) {
            gradeTabs.push(tabs[gt]);
          }
        }
        var gradeSs = getOrCreateSpreadsheet(gFolder2, gName2 + " - Enrolled Students");
        writeTabsToSpreadsheet(gradeSs, gradeTabs);
      }

      // Sync per-grade KeyPop / ScanMo master spreadsheets (all students of each grade together in their own grade folder)
      var keypopList = data.keypopByGrade || [];
      for (var kpIdx = 0; kpIdx < keypopList.length; kpIdx++) {
        var kpItem = keypopList[kpIdx];
        var kpFolder = gradeFolderMap[kpItem.gradeLevel] || getOrCreateFolder(rootFolder, kpItem.gradeLevel);
        var kpSs = getOrCreateSpreadsheet(kpFolder, kpItem.gradeLevel + " - KeyPop ScanMo List");
        writeKeyPopSpreadsheet(kpSs, kpItem.rows);
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        rootFolderId: rootFolder.getId(),
        rootFolderUrl: rootFolder.getUrl(),
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        photosUploaded: photosUploaded,
        docsUploaded: docsUploaded,
        photoLinks: photoLinks,
      })
    ).setMimeType(ContentService.MimeType.JSON);
    } finally {
      syncLock.releaseLock();
    }
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action === "get_admin_auth") {
      var props = PropertiesService.getScriptProperties();
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          adminPasswordHash: props.getProperty("adminPasswordHash") || "",
          adminSessionVersion: props.getProperty("adminSessionVersion") || "",
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (e && e.parameter && e.parameter.action === "get_special_programs_lock") {
      var propsLockGet = PropertiesService.getScriptProperties();
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          unlocked: propsLockGet.getProperty("specialProgramsUnlocked") === "1",
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (e && e.parameter && e.parameter.action === "get_photo_session") {
      var cache = CacheService.getScriptCache();
      var sid = String(e.parameter.sessionId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      var sinceVer = String(e.parameter.since || "");
      var photo = "";
      var curVer = sid ? cache.get("photo_" + sid + "_v") || "" : "";
      if (sid && sinceVer && curVer && curVer === sinceVer) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: true, unchanged: true, photoVersion: curVer })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      if (sid) {
        var nStr = cache.get("photo_" + sid + "_n");
        if (nStr) {
          var n = Number(nStr);
          var keys = [];
          for (var c = 0; c < n; c++) {
            keys.push("photo_" + sid + "_" + c);
          }
          var map = cache.getAll(keys);
          var parts = [];
          for (var c2 = 0; c2 < n; c2++) {
            parts.push(map["photo_" + sid + "_" + c2] || "");
          }
          photo = parts.join("");
        } else {
          photo = cache.get("photo_" + sid) || "";
        }
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, id_photo: photo, photoVersion: curVer })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var schoolYear = (e && e.parameter && e.parameter.schoolYear) || "SY 2027-2028";
    var rootName = schoolYear + " JHS Enrollment";
    var rootIt = DriveApp.getRootFolder().getFoldersByName(rootName);
    if (!rootIt.hasNext()) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, records: [] })
      ).setMimeType(ContentService.MimeType.JSON);
    }
    var rootFolder = rootIt.next();
    var sheetName = schoolYear + " JHS Master Enrollment";
    var ssIt = rootFolder.getFilesByName(sheetName);
    if (!ssIt.hasNext()) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, records: [] })
      ).setMimeType(ContentService.MimeType.JSON);
    }
    var ss = SpreadsheetApp.openById(ssIt.next().getId());
    var sheets = ss.getSheets();
    var seenLrn = {};
    var records = [];

    for (var s = 0; s < sheets.length; s++) {
      var values = sheets[s].getDataRange().getDisplayValues();
      if (values.length < 2) continue;
      var headers = values[0];
      for (var r = 1; r < values.length; r++) {
        var row = values[r];
        var obj = {};
        for (var c = 0; c < headers.length; c++) {
          obj[String(headers[c])] = row[c] !== undefined ? String(row[c]) : "";
        }
        var lrn = obj["LRN"] || "";
        if (lrn && !seenLrn[lrn]) {
          seenLrn[lrn] = true;
          records.push(obj);
        }
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, records: records })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function trashMatchingFilesRecursively(folder, lrn) {
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    var name = file.getName();
    if (name.indexOf(lrn + "_") === 0 || name.indexOf("Kasunduan_" + lrn + "_") === 0) {
      file.setTrashed(true);
    }
  }
  var subFolders = folder.getFolders();
  while (subFolders.hasNext()) {
    trashMatchingFilesRecursively(subFolders.next(), lrn);
  }
}

function getOrCreateFolder(parent, name) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function upsertFile(folder, name, blob) {
  var it = folder.getFilesByName(name);
  while (it.hasNext()) {
    it.next().setTrashed(true);
  }
  return folder.createFile(blob);
}

function getOrCreateSpreadsheet(folder, name) {
  var it = folder.getFilesByName(name);
  if (it.hasNext()) {
    return SpreadsheetApp.openById(it.next().getId());
  }
  var ss = SpreadsheetApp.create(name);
  var file = DriveApp.getFileById(ss.getId());
  file.moveTo(folder);
  return ss;
}

function writeTabsToSpreadsheet(ss, tabs) {
  var activeTabNames = {};
  if (!tabs || tabs.length === 0) {
    var existingSheets = ss.getSheets();
    for (var k = 0; k < existingSheets.length; k++) {
      existingSheets[k].clearContents();
    }
    return;
  }

  for (var t = 0; t < tabs.length; t++) {
    var tab = tabs[t];
    activeTabNames[tab.tabName] = true;
    var sheet = ss.getSheetByName(tab.tabName);
    var isNewSheet = false;
    if (!sheet) {
      sheet = ss.insertSheet(tab.tabName);
      isNewSheet = true;
    }
    sheet.clearContents();
    if (tab.rows && tab.rows.length > 0) {
      var numRows = tab.rows.length;
      var numCols = tab.rows[0].length;
      var fullRange = sheet.getRange(1, 1, numRows, numCols);
      fullRange.setValues(tab.rows);
      fullRange.setFontFamily("Arial");
      fullRange.setFontSize(10);
      fullRange.setVerticalAlignment("middle");
      fullRange.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);

      // Professional Header Row
      sheet.setFrozenRows(1);
      var headerRange = sheet.getRange(1, 1, 1, numCols);
      headerRange.setBackground("#1E3A8A");
      headerRange.setFontColor("#FFFFFF");
      headerRange.setFontWeight("bold");
      headerRange.setHorizontalAlignment("center");
      headerRange.setWrap(true);
      sheet.setRowHeight(1, 32);

      // Batch zebra shading & status color-coding
      if (numRows > 1) {
        var statusColIdx = -1;
        for (var hc = 0; hc < numCols; hc++) {
          if (String(tab.rows[0][hc]).trim().toUpperCase() === "STATUS") {
            statusColIdx = hc;
            break;
          }
        }
        var dataRowsCount = numRows - 1;
        var bgMatrix = [];
        var fcMatrix = [];
        var fwMatrix = [];
        for (var rIdx = 1; rIdx < numRows; rIdx++) {
          var rowBg = (rIdx + 1) % 2 === 0 ? "#FFFFFF" : "#F8FAFC";
          var bgRow = [];
          var fcRow = [];
          var fwRow = [];
          for (var cIdx = 0; cIdx < numCols; cIdx++) {
            var cellBg = rowBg;
            var cellFc = "#0F172A";
            var cellFw = "normal";
            if (cIdx === statusColIdx) {
              var stVal = String(tab.rows[rIdx][cIdx] || "");
              cellFw = "bold";
              if (stVal === "Enrolled") {
                cellBg = "#DCFCE7";
                cellFc = "#166534";
              } else if (stVal === "Temporarily Enrolled") {
                cellBg = "#FEF3C7";
                cellFc = "#92400E";
              }
            }
            bgRow.push(cellBg);
            fcRow.push(cellFc);
            fwRow.push(cellFw);
          }
          bgMatrix.push(bgRow);
          fcMatrix.push(fcRow);
          fwMatrix.push(fwRow);
        }
        var dataRange = sheet.getRange(2, 1, dataRowsCount, numCols);
        dataRange.setBackgrounds(bgMatrix);
        dataRange.setFontColors(fcMatrix);
        dataRange.setFontWeights(fwMatrix);
      }

      if (isNewSheet) {
        sheet.autoResizeColumns(1, numCols);
      }
    }
  }

  var currentSheets = ss.getSheets();
  for (var cs = currentSheets.length - 1; cs >= 0; cs--) {
    var sName = currentSheets[cs].getName();
    if (!activeTabNames[sName] && ss.getSheets().length > 1) {
      ss.deleteSheet(currentSheets[cs]);
    }
  }
}

function upsertStudentRowToSpreadsheet(ss, preferredTabName, headers, row, lrn, maxBatchSize) {
  var cleanLrn = String(lrn || "").replace(/\D/g, "");
  var sheets = ss.getSheets();
  var lrnCol = -1;
  var statusCol = -1;
  for (var hi = 0; hi < headers.length; hi++) {
    var hUpper = String(headers[hi]).trim().toUpperCase();
    if (hUpper === "LRN") lrnCol = hi;
    if (hUpper === "STATUS") statusCol = hi;
  }

  // 1. If student LRN already exists in any tab of this spreadsheet, update it in place
  if (cleanLrn && lrnCol >= 0) {
    for (var si = 0; si < sheets.length; si++) {
      var sh = sheets[si];
      var vals = sh.getDataRange().getValues();
      if (vals.length < 2) continue;
      for (var ri = 1; ri < vals.length; ri++) {
        if (String(vals[ri][lrnCol]).replace(/\D/g, "") === cleanLrn) {
          var existingRange = sh.getRange(ri + 1, 1, 1, row.length);
          existingRange.setValues([row]);
          if (statusCol >= 0 && statusCol < row.length) {
            var stCell = sh.getRange(ri + 1, statusCol + 1);
            var stVal = String(row[statusCol] || "");
            stCell.setFontWeight("bold");
            if (stVal === "Enrolled") {
              stCell.setBackground("#DCFCE7").setFontColor("#166534");
            } else if (stVal === "Temporarily Enrolled") {
              stCell.setBackground("#FEF3C7").setFontColor("#92400E");
            } else {
              stCell.setBackground("#F1F5F9").setFontColor("#334155");
            }
          }
          return;
        }
      }
    }
  }

  // 2. Find an open batch tab (< maxBatchSize students), auto-incrementing Batch N if full
  var baseTab = String(preferredTabName || "Grade 7 - Batch 1").replace(/\s*-\s*Batch\s*\d+$/i, "");
  var targetSheet = null;
  var assignedTabName = preferredTabName;
  var maxRows = Number(maxBatchSize || 60) + 1;

  for (var batchNum = 1; batchNum <= 50; batchNum++) {
    var candidateName = baseTab + " - Batch " + batchNum;
    var candidate = ss.getSheetByName(candidateName);
    if (!candidate) {
      candidate = ss.insertSheet(candidateName);
      targetSheet = candidate;
      assignedTabName = candidateName;
      break;
    }
    var lastRow = candidate.getLastRow();
    // 1 header row + up to maxBatchSize student rows
    if (lastRow < maxRows) {
      targetSheet = candidate;
      assignedTabName = candidateName;
      break;
    }
  }

  if (!targetSheet) {
    targetSheet = ss.getSheets()[0];
  }

  // Ensure header row exists on new/empty sheet
  if (targetSheet.getLastRow() === 0) {
    var headerRange = targetSheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setBackground("#1E3A8A");
    headerRange.setFontColor("#FFFFFF");
    headerRange.setFontWeight("bold");
    headerRange.setHorizontalAlignment("center");
    headerRange.setWrap(true);
    targetSheet.setFrozenRows(1);
    targetSheet.setRowHeight(1, 32);
  }

  // Update ASSIGNED TAB column in row to match the chosen batch tab
  var rowToWrite = row.slice();
  for (var ai = 0; ai < headers.length; ai++) {
    if (String(headers[ai]).trim().toUpperCase() === "ASSIGNED TAB") {
      rowToWrite[ai] = assignedTabName;
      break;
    }
  }

  var nextRow = targetSheet.getLastRow() + 1;
  var rowRange = targetSheet.getRange(nextRow, 1, 1, rowToWrite.length);
  rowRange.setValues([rowToWrite]);
  rowRange.setFontFamily("Arial");
  rowRange.setFontSize(10);
  rowRange.setVerticalAlignment("middle");
  rowRange.setBackground(nextRow % 2 === 0 ? "#FFFFFF" : "#F8FAFC");
  rowRange.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);
}

function writeKeyPopSpreadsheet(ss, rows) {
  var sheets = ss.getSheets();
  var sheet = sheets[0];
  if (sheet.getName() !== "Students") {
    sheet.setName("Students");
  }
  for (var s = sheets.length - 1; s >= 1; s--) {
    ss.deleteSheet(sheets[s]);
  }
  sheet.clearContents();
  if (!rows || rows.length === 0) return;

  var numRows = rows.length;
  var numCols = rows[0].length;
  // Format CustomID (Col B) as plain text so 12-digit LRNs never become scientific notation
  sheet.getRange(1, 2, Math.max(numRows, 2), 1).setNumberFormat("@");
  var range = sheet.getRange(1, 1, numRows, numCols);
  range.setValues(rows);
  range.setFontFamily("Arial");
  range.setFontSize(10);
  range.setVerticalAlignment("middle");

  sheet.setFrozenRows(1);
  var headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange.setBackground("#1E3A8A");
  headerRange.setFontColor("#FFFFFF");
  headerRange.setFontWeight("bold");
  headerRange.setHorizontalAlignment("center");
  sheet.autoResizeColumns(1, numCols);
}

function upsertKeyPopRowToSpreadsheet(ss, headers, row, lrn) {
  var cleanLrn = String(lrn || "").replace(/\D/g, "");
  var sheet = ss.getSheets()[0];
  if (sheet.getName() !== "Students") {
    sheet.setName("Students");
  }
  if (sheet.getLastRow() === 0) {
    var hdrRange = sheet.getRange(1, 1, 1, headers.length);
    hdrRange.setValues([headers]);
    hdrRange.setBackground("#1E3A8A");
    hdrRange.setFontColor("#FFFFFF");
    hdrRange.setFontWeight("bold");
    hdrRange.setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  }
  var vals = sheet.getDataRange().getValues();
  for (var ri = 1; ri < vals.length; ri++) {
    if (String(vals[ri][1] || "").replace(/\D/g, "") === cleanLrn && cleanLrn) {
      sheet.getRange(ri + 1, 2).setNumberFormat("@");
      sheet.getRange(ri + 1, 1, 1, row.length).setValues([row]);
      return;
    }
  }
  var nextRow = sheet.getLastRow() + 1;
  sheet.getRange(nextRow, 2).setNumberFormat("@");
  sheet.getRange(nextRow, 1, 1, row.length).setValues([row]);
}
