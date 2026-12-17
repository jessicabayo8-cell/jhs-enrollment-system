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

    // Action 1: Send Email Ticket (+ optional Kasunduan .docx attachment)
    if (data.action === "send_email") {
      var mailOpts = {
        to: data.to,
        subject: data.subject,
        htmlBody: data.htmlBody,
        name: data.senderName || "Las Piñas CAA National High School (No-Reply)",
        noReply: true,
        replyTo: data.replyTo || "noreply@deped.gov.ph",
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
      MailApp.sendEmail(mailOpts);
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, sentTo: data.to })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var schoolYear = data.schoolYear || "SY 2026-2027";
    var rootName = schoolYear + " JHS Enrollment";

    // Action 2: Delete a specific student's row(s) and Drive files (ID photo & Kasunduan)
    if (data.action === "delete_student") {
      var targetLrn = String(data.lrn || "").trim();
      var rootIt = DriveApp.getRootFolder().getFoldersByName(rootName);
      if (rootIt.hasNext() && targetLrn) {
        var rf = rootIt.next();
        trashMatchingFilesRecursively(rf, targetLrn);

        var ssName = schoolYear + " JHS Master Enrollment";
        var ssIt = rf.getFilesByName(ssName);
        if (ssIt.hasNext()) {
          var ssDel = SpreadsheetApp.openById(ssIt.next().getId());
          var allSheets = ssDel.getSheets();
          for (var si = 0; si < allSheets.length; si++) {
            var sh = allSheets[si];
            var vals = sh.getDataRange().getValues();
            if (vals.length < 2) continue;
            var hdrs = vals[0];
            var lrnCol = -1;
            for (var hi = 0; hi < hdrs.length; hi++) {
              if (String(hdrs[hi]).trim().toUpperCase() === "LRN") {
                lrnCol = hi;
                break;
              }
            }
            if (lrnCol >= 0) {
              for (var ri = vals.length - 1; ri >= 1; ri--) {
                if (String(vals[ri][lrnCol]).trim() === targetLrn) {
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
    }

    // Action 3: Full Sync (Folders, Photos, .docx, and Master Sheet Tabs)
    var rootFolder = getOrCreateFolder(DriveApp.getRootFolder(), rootName);
    var photosUploaded = 0;
    var docsUploaded = 0;
    var photoLinks = {};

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
        photosUploaded++;
        photoLinks[f.recordId] = driveFile.getUrl();
      } else {
        docsUploaded++;
      }
    }

    var sheetName = schoolYear + " JHS Master Enrollment";
    var ss = getOrCreateSpreadsheet(rootFolder, sheetName);
    var tabs = data.tabs || [];
    var activeTabNames = {};

    if (tabs.length === 0) {
      var existingSheets = ss.getSheets();
      for (var k = 0; k < existingSheets.length; k++) {
        existingSheets[k].clearContents();
      }
    } else {
      for (var t = 0; t < tabs.length; t++) {
        var tab = tabs[t];
        activeTabNames[tab.tabName] = true;
        var sheet = ss.getSheetByName(tab.tabName);
        if (!sheet) {
          sheet = ss.insertSheet(tab.tabName);
        }
        sheet.clearContents();
        if (tab.rows && tab.rows.length > 0) {
          sheet
            .getRange(1, 1, tab.rows.length, tab.rows[0].length)
            .setValues(tab.rows);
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

    var schoolYear = (e && e.parameter && e.parameter.schoolYear) || "SY 2026-2027";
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
