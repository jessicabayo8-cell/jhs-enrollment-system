const IMAGE_KEYS = [
  "id_photo",
  "parent_id_front",
  "parent_id_back",
  "psa_page1",
  "psa_page2",
];

export function loadFormDraft<T>(key: string): Partial<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Partial<T>;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveFormDraft<T extends object>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // If localStorage quota is exceeded due to large base64 photos,
    // preserve all typed text, dates, dropdowns, and checkboxes without images.
    try {
      const stripped: Record<string, unknown> = { ...(data as Record<string, unknown>) };
      for (const imgKey of IMAGE_KEYS) {
        if (
          typeof stripped[imgKey] === "string" &&
          String(stripped[imgKey]).length > 50_000
        ) {
          stripped[imgKey] = "";
        }
      }
      window.localStorage.setItem(key, JSON.stringify(stripped));
    } catch {
      // Ignore if storage is disabled
    }
  }
}

export function clearFormDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}
