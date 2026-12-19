import type { SolvedSummary } from "@/lib/engine/types";

/**
 * Everything the game keeps in the browser. Nothing personal: a random device
 * id, a nickname, the mute switch, and the signed run ticket for today's cases.
 * Every read and write is guarded, because storage can be blocked or full.
 */

const PREFIX = "osl.";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, value);
  } catch {
    // Storage is unavailable. The game still works for this page view.
  }
}

function readJson<T>(key: string): T | null {
  const raw = read(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const runKey = (date: string, tier: string) => `run.${date}.${tier}`;

export const storage = {
  getRunToken: (date: string, tier: string) => read(runKey(date, tier)),
  setRunToken: (date: string, tier: string, token: string | null) => write(runKey(date, tier), token),

  /** Clue tokens the player has collected for a run. */
  getTray: (date: string, tier: string): string[] => {
    const value = readJson<unknown>(`tray.${date}.${tier}`);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  },
  setTray: (date: string, tier: string, tray: string[]) => write(`tray.${date}.${tier}`, JSON.stringify(tray)),

  /** The result card, kept so a reload after solving still shows it. */
  getSummary: (date: string, tier: string) => readJson<SolvedSummary>(`summary.${date}.${tier}`),
  setSummary: (date: string, tier: string, summary: SolvedSummary) =>
    write(`summary.${date}.${tier}`, JSON.stringify(summary)),

  /** True once this device has posted a score for that day and tier. */
  getSubmitted: (date: string, tier: string) => read(`submitted.${date}.${tier}`) === "1",
  setSubmitted: (date: string, tier: string) => write(`submitted.${date}.${tier}`, "1"),

  /** A random id for this browser. It is what keeps one row per device on the board. */
  getDeviceId: (): string => {
    const existing = read("device");
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
            (Number(c) ^ ((Math.random() * 16) >> (Number(c) / 4))).toString(16),
          );
    write("device", fresh);
    return fresh;
  },

  getNickname: () => read("nickname") ?? "",
  setNickname: (nickname: string) => write("nickname", nickname),

  getMuted: () => read("muted") === "1",
  setMuted: (muted: boolean) => write("muted", muted ? "1" : null),
};
