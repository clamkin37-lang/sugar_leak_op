import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GameConfig } from "@/lib/engine/schema";
import { badgeFor } from "@/lib/engine/score";
import type { LeaderboardEntry } from "@/lib/engine/types";

/** One row of the `scores` table, minus its database id. */
export type ScoreRow = {
  play_date: string;
  tier: string;
  case_id: string;
  nickname: string;
  device_id: string;
  elapsed_ms: number;
  penalty_sec: number;
  final_ms: number;
  created_at: string;
};

export interface ScoreStore {
  getByDevice(date: string, tier: string, deviceId: string): Promise<ScoreRow | null>;
  /** Inserts, or replaces the row with the same (play_date, tier, device_id) and refreshes created_at. */
  save(row: Omit<ScoreRow, "created_at">): Promise<void>;
  /** Every row for that day and tier, best first: final_ms ascending, then created_at ascending. */
  list(date: string, tier: string): Promise<ScoreRow[]>;
}

type Badges = GameConfig["rankBadges"];

/** A board never loads more than this many rows. Past it, ranks and totals stop counting. */
const MAX_ROWS = 1000;

const COLUMNS = "play_date,tier,case_id,nickname,device_id,elapsed_ms,penalty_sec,final_ms,created_at";

/** Postgres stores uuids in lowercase, so compare device ids without case. */
function sameDevice(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Short error with the Postgres code only. Supabase messages can carry details we do not want in logs. */
function storeError(action: string, error: { code?: string }): Error {
  return new Error(error.code ? `Leaderboard ${action} failed (${error.code}).` : `Leaderboard ${action} failed.`);
}

export function supabaseStore(db: SupabaseClient): ScoreStore {
  return {
    async getByDevice(date, tier, deviceId) {
      const { data, error } = await db
        .from("scores")
        .select(COLUMNS)
        .eq("play_date", date)
        .eq("tier", tier)
        .eq("device_id", deviceId)
        .maybeSingle<ScoreRow>();
      if (error) throw storeError("lookup", error);
      return data;
    },

    async save(row) {
      // created_at is set here because an upsert that replaces a row would keep the old default.
      const { error } = await db
        .from("scores")
        .upsert({ ...row, created_at: new Date().toISOString() }, { onConflict: "play_date,tier,device_id" });
      if (error) throw storeError("save", error);
    },

    async list(date, tier) {
      const { data, error } = await db
        .from("scores")
        .select(COLUMNS)
        .eq("play_date", date)
        .eq("tier", tier)
        .order("final_ms", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(MAX_ROWS)
        .overrideTypes<ScoreRow[], { merge: false }>();
      if (error) throw storeError("read", error);
      return data ?? [];
    },
  };
}

/** In-memory store for tests. `now` lets a test control created_at. */
export function memoryStore(now: () => Date = () => new Date()): ScoreStore {
  // Map order is insertion order. A replaced row is deleted first so it moves to the back,
  // which breaks exact created_at ties the way a fresh timestamp would.
  const rows = new Map<string, ScoreRow>();
  const key = (date: string, tier: string, deviceId: string) => `${date}|${tier}|${deviceId.toLowerCase()}`;

  return {
    async getByDevice(date, tier, deviceId) {
      const row = rows.get(key(date, tier, deviceId));
      return row ? { ...row } : null;
    },

    async save(row) {
      const k = key(row.play_date, row.tier, row.device_id);
      rows.delete(k);
      rows.set(k, { ...row, created_at: now().toISOString() });
    },

    async list(date, tier) {
      return [...rows.values()]
        .filter((row) => row.play_date === date && row.tier === tier)
        .sort((a, b) => a.final_ms - b.final_ms || Date.parse(a.created_at) - Date.parse(b.created_at))
        .slice(0, MAX_ROWS)
        .map((row) => ({ ...row }));
    },
  };
}

/** Builds the public entry. device_id is left out on purpose and must never be added. */
function toEntry(row: ScoreRow, rank: number, badges: Badges, you: boolean): LeaderboardEntry {
  const entry: LeaderboardEntry = {
    rank,
    nickname: row.nickname,
    finalMs: row.final_ms,
    elapsedMs: row.elapsed_ms,
    penaltySec: row.penalty_sec,
    badge: badgeFor(rank, badges),
  };
  if (you) entry.you = true;
  return entry;
}

export type SubmitInput = {
  date: string;
  tier: string;
  caseId: string;
  nickname: string;
  deviceId: string;
  elapsedMs: number;
  penaltySec: number;
  finalMs: number;
};

/**
 * Each device keeps its best time per day and tier. A strictly lower final time
 * replaces the stored row. Anything else leaves it alone, nickname included.
 */
export async function submitScore(
  store: ScoreStore,
  input: SubmitInput,
  badges: Badges,
): Promise<{ improved: boolean; entry: LeaderboardEntry }> {
  const existing = await store.getByDevice(input.date, input.tier, input.deviceId);
  const improved = !existing || input.finalMs < existing.final_ms;

  if (improved) {
    await store.save({
      play_date: input.date,
      tier: input.tier,
      case_id: input.caseId,
      nickname: input.nickname,
      device_id: input.deviceId,
      elapsed_ms: input.elapsedMs,
      penalty_sec: input.penaltySec,
      final_ms: input.finalMs,
    });
  }

  const rows = await store.list(input.date, input.tier);
  const index = rows.findIndex((row) => sameDevice(row.device_id, input.deviceId));
  if (index >= 0) return { improved, entry: toEntry(rows[index], index + 1, badges, true) };

  // Only reachable when the row sits past the row cap. Describe it anyway, ranked just below the cap.
  const stored: ScoreRow = existing && !improved
    ? existing
    : {
        play_date: input.date,
        tier: input.tier,
        case_id: input.caseId,
        nickname: input.nickname,
        device_id: input.deviceId,
        elapsed_ms: input.elapsedMs,
        penalty_sec: input.penaltySec,
        final_ms: input.finalMs,
        created_at: new Date().toISOString(),
      };
  return { improved, entry: toEntry(stored, rows.length + 1, badges, true) };
}

/** The top of one day's board for one tier, plus the requesting device's own row wherever it ranks. */
export async function getLeaderboard(
  store: ScoreStore,
  date: string,
  tier: string,
  deviceId: string | null,
  badges: Badges,
  limit = 20,
): Promise<{ entries: LeaderboardEntry[]; you: LeaderboardEntry | null; total: number }> {
  const rows = await store.list(date, tier);
  const mine = deviceId === null ? -1 : rows.findIndex((row) => sameDevice(row.device_id, deviceId));

  const entries = rows.slice(0, Math.max(0, limit)).map((row, i) => toEntry(row, i + 1, badges, i === mine));
  const you = mine >= 0 ? toEntry(rows[mine], mine + 1, badges, true) : null;

  return { entries, you, total: rows.length };
}
