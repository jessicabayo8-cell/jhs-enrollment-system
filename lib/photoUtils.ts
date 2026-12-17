/**
 * Converts a Google Drive share URL (e.g. https://drive.google.com/file/d/ID/view)
 * into a direct image thumbnail URL so <img> tags render restored photos cleanly.
 */
export function resolveStudentPhotoSrc(
  idPhoto?: string,
  drivePhotoUrl?: string
): string {
  if (idPhoto && idPhoto.startsWith("data:image/")) {
    return idPhoto;
  }
  if (drivePhotoUrl) {
    const idParamMatch = drivePhotoUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idParamMatch && idParamMatch[1]) {
      return `https://drive.google.com/thumbnail?id=${idParamMatch[1]}&sz=w600`;
    }
    const match = drivePhotoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w600`;
    }
    if (drivePhotoUrl.startsWith("http")) {
      return drivePhotoUrl;
    }
  }
  return "";
}

export function formatReadableDate(dateStr?: string): string {
  if (!dateStr || !dateStr.trim()) return "";
  const isoMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3])
    );
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  return dateStr;
}
