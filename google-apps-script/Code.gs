/**
 * Google Apps Script Bridge for JHS Enrollment System
 * 1. Open https://script.google.com -> New Project
 * 2. Paste this entire code and Save
 * 3. Click Deploy -> New deployment -> Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Click Deploy -> Authorize access -> Allow
 * 5. Copy the Web App URL and paste it in the Admin Dashboard!
 */

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    if (data.action === "send_email") {
      var mailOpts = {
        to: data.to,
        subject: data.subject,
        htmlBody: data.htmlBody,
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

    var rootFolder = getOrCreateFolder(DriveApp.getRootFolder(), rootName);
    var foldersCreated = [rootName];
    var photosUploaded = 0;
    var docsUploaded = 0;
    var photoLinks = {};

    // 1. Upload ID Photos & Kasunduan .docx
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

    // 2. Create or update Master Google Sheet
    var sheetName = schoolYear + " JHS Master Enrollment";
    var ss = getOrCreateSpreadsheet(rootFolder, sheetName);
    var tabs = data.tabs || [];

    for (var t = 0; t < tabs.length; t++) {
      var tab = tabs[t];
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

    // Remove default empty "Sheet1" if other tabs exist
    var defaultSheet = ss.getSheetByName("Sheet1");
    if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
      ss.deleteSheet(defaultSheet);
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
      var values = sheets[s].getDataRange().getValues();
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
