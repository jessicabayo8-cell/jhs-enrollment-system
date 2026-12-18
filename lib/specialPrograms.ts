import {
  getAppSetting,
  getSpecialProgramsUnlocked,
  setSpecialProgramsUnlocked,
} from "./db";

let cachedState: { unlocked: boolean; fetchedAt: number } | null = null;

function getAppsScriptUrl(): string {
  return (
    process.env.GOOGLE_APPS_SCRIPT_URL || getAppSetting("apps_script_url") || ""
  ).trim();
}

export async function fetchSpecialProgramsUnlocked(
  forceRefresh = false
): Promise<boolean> {
  if (
    !forceRefresh &&
    cachedState &&
    Date.now() - cachedState.fetchedAt < 5000
  ) {
    return cachedState.unlocked;
  }

  const localVal = getSpecialProgramsUnlocked();
  const url = getAppsScriptUrl();
  if (!url) {
    cachedState = { unlocked: localVal, fetchedAt: Date.now() };
    return localVal;
  }

  try {
    const res = await fetch(`${url}?action=get_special_programs_lock`, {
      method: "GET",
      redirect: "follow",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        unlocked?: boolean;
      };
      if (data.ok && typeof data.unlocked === "boolean") {
        setSpecialProgramsUnlocked(data.unlocked);
        cachedState = { unlocked: data.unlocked, fetchedAt: Date.now() };
        return data.unlocked;
      }
    }
  } catch {
    // Fallback to local SQLite setting
  }

  cachedState = { unlocked: localVal, fetchedAt: Date.now() };
  return localVal;
}

export async function updateSpecialProgramsUnlocked(
  unlocked: boolean
): Promise<boolean> {
  setSpecialProgramsUnlocked(unlocked);
  cachedState = { unlocked, fetchedAt: Date.now() };

  const url = getAppsScriptUrl();
  if (url) {
    try {
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_special_programs_lock",
          unlocked,
        }),
        redirect: "follow",
      });
    } catch {
      // Local SQLite is already updated
    }
  }
  return unlocked;
}
