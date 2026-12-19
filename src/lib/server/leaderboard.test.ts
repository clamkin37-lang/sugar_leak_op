import { describe, it, expect, vi } from "vitest";
import type { GameConfig } from "@/lib/engine/schema";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLeaderboard, memoryStore, submitScore, supabaseStore, type ScoreStore, type SubmitInput } from "./leaderboard";

// Stand-in with the agreed contract, so these tests do not depend on the score engine.
vi.mock("@/lib/engine/score", () => ({
  badgeFor: (rank: number, badges: { maxRank: number | null; label: string }[]) =>
    badges.find((b) => b.maxRank === null || rank <= b.maxRank)?.label ?? "",
}));

const badges: GameConfig["rankBadges"] = [
  { maxRank: 1, label: "Chief Investigator" },
  { maxRank: 3, label: "Master Detective" },
  { maxRank: 10, label: "Senior Detective" },
  { maxRank: null, label: "Detective" },
];

const DATE = "2026-12-19";

/** A store whose clock moves one second forward on every save. */
function tickingStore(): ScoreStore {
  let t = Date.parse("2026-12-19T15:00:00.000Z");
  return memoryStore(() => new Date((t += 1000)));
}

function score(deviceId: string, finalMs: number, over: Partial<SubmitInput> = {}): SubmitInput {
  return {
    date: DATE,
    tier: "quick",
    caseId: "mint-ledger",
    nickname: `Sleuth ${deviceId}`,
    deviceId,
    elapsedMs: finalMs,
    penaltySec: 0,
    finalMs,
    ...over,
  };
}

describe("submitScore", () => {
  it("saves a first submission and ranks it first", async () => {
    const store = tickingStore();
    const result = await submitScore(
      store,
      score("dev-a", 95_000, { nickname: "Licorice", elapsedMs: 80_000, penaltySec: 15 }),
      badges,
    );

    expect(result).toEqual({
      improved: true,
      entry: {
        rank: 1,
        nickname: "Licorice",
        finalMs: 95_000,
        elapsedMs: 80_000,
        penaltySec: 15,
        badge: "Chief Investigator",
        you: true,
      },
    });
    expect(await store.getByDevice(DATE, "quick", "dev-a")).toMatchObject({
      play_date: DATE,
      tier: "quick",
      case_id: "mint-ledger",
      device_id: "dev-a",
      final_ms: 95_000,
    });
  });

  it("replaces the row when the new time is better", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 90_000, { nickname: "Old Name" }), badges);
    const before = await store.getByDevice(DATE, "quick", "dev-a");

    const result = await submitScore(store, score("dev-a", 70_000, { nickname: "New Name" }), badges);
    const after = await store.getByDevice(DATE, "quick", "dev-a");

    expect(result.improved).toBe(true);
    expect(result.entry).toMatchObject({ nickname: "New Name", finalMs: 70_000, rank: 1 });
    expect(await store.list(DATE, "quick")).toHaveLength(1);
    expect(Date.parse(after!.created_at)).toBeGreaterThan(Date.parse(before!.created_at));
  });

  it("keeps the old row when the new time is worse or equal", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 70_000, { nickname: "Keeper" }), badges);
    const before = await store.getByDevice(DATE, "quick", "dev-a");

    const worse = await submitScore(store, score("dev-a", 90_000, { nickname: "Slower" }), badges);
    const equal = await submitScore(store, score("dev-a", 70_000, { nickname: "Same" }), badges);

    expect(worse.improved).toBe(false);
    expect(worse.entry).toMatchObject({ nickname: "Keeper", finalMs: 70_000, rank: 1, you: true });
    expect(equal.improved).toBe(false);
    expect(equal.entry.nickname).toBe("Keeper");
    expect(await store.getByDevice(DATE, "quick", "dev-a")).toEqual(before);
  });

  it("reports the rank of the stored row among other devices", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 50_000), badges);
    await submitScore(store, score("dev-b", 60_000), badges);
    const result = await submitScore(store, score("dev-c", 55_000), badges);

    expect(result.entry).toMatchObject({ rank: 2, badge: "Master Detective", you: true });
  });
});

describe("getLeaderboard", () => {
  it("orders by final time, and earlier submissions win ties", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 80_000), badges);
    await submitScore(store, score("dev-b", 60_000), badges);
    await submitScore(store, score("dev-c", 60_000), badges);
    await submitScore(store, score("dev-d", 40_000), badges);

    const board = await getLeaderboard(store, DATE, "quick", null, badges);

    expect(board.entries.map((e) => e.nickname)).toEqual(["Sleuth dev-d", "Sleuth dev-b", "Sleuth dev-c", "Sleuth dev-a"]);
    expect(board.entries.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
    expect(board.entries.map((e) => e.badge)).toEqual([
      "Chief Investigator",
      "Master Detective",
      "Master Detective",
      "Senior Detective",
    ]);
    expect(board.total).toBe(4);
    expect(board.you).toBeNull();
    expect(board.entries.some((e) => e.you)).toBe(false);
  });

  it("moves a device behind others on a tie after it improves to the same time", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 90_000), badges);
    await submitScore(store, score("dev-b", 60_000), badges);
    // dev-a matches dev-b's time later, so its fresh created_at ranks it second.
    await submitScore(store, score("dev-a", 60_000), badges);

    const board = await getLeaderboard(store, DATE, "quick", "dev-a", badges);

    expect(board.entries.map((e) => e.nickname)).toEqual(["Sleuth dev-b", "Sleuth dev-a"]);
    expect(board.you?.rank).toBe(2);
  });

  it("marks the requesting device inside the top", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 50_000), badges);
    await submitScore(store, score("dev-b", 60_000), badges);

    const board = await getLeaderboard(store, DATE, "quick", "dev-b", badges);

    expect(board.entries[0].you).toBeUndefined();
    expect(board.entries[1].you).toBe(true);
    expect(board.you).toEqual(board.entries[1]);
  });

  it("returns your row even when it is outside the top 20", async () => {
    const store = tickingStore();
    for (let i = 1; i <= 25; i++) {
      await submitScore(store, score(`dev-${i}`, i * 1000), badges);
    }

    const board = await getLeaderboard(store, DATE, "quick", "dev-23", badges);

    expect(board.entries).toHaveLength(20);
    expect(board.total).toBe(25);
    expect(board.entries.some((e) => e.you)).toBe(false);
    expect(board.you).toMatchObject({ rank: 23, nickname: "Sleuth dev-23", badge: "Detective", you: true });
  });

  it("respects a custom limit", async () => {
    const store = tickingStore();
    for (let i = 1; i <= 5; i++) {
      await submitScore(store, score(`dev-${i}`, i * 1000), badges);
    }

    const board = await getLeaderboard(store, DATE, "quick", null, badges, 3);

    expect(board.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(board.total).toBe(5);
  });

  it("does not mix days or tiers", async () => {
    const store = tickingStore();
    await submitScore(store, score("dev-a", 50_000), badges);
    await submitScore(store, score("dev-a", 20_000, { tier: "hard" }), badges);
    await submitScore(store, score("dev-a", 10_000, { date: "2026-12-20" }), badges);
    await submitScore(store, score("dev-b", 30_000, { tier: "hard" }), badges);

    const quick = await getLeaderboard(store, DATE, "quick", "dev-a", badges);
    const hard = await getLeaderboard(store, DATE, "hard", "dev-a", badges);
    const tomorrow = await getLeaderboard(store, "2026-12-20", "quick", "dev-b", badges);
    const empty = await getLeaderboard(store, DATE, "chewy", "dev-a", badges);

    expect(quick.entries.map((e) => e.finalMs)).toEqual([50_000]);
    expect(hard.entries.map((e) => e.finalMs)).toEqual([20_000, 30_000]);
    expect(tomorrow.entries.map((e) => e.finalMs)).toEqual([10_000]);
    expect(tomorrow.you).toBeNull();
    expect(empty).toEqual({ entries: [], you: null, total: 0 });
  });

  it("never leaks device ids", async () => {
    const store = tickingStore();
    const secret = "3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b";
    const submitted = await submitScore(store, score(secret, 50_000, { nickname: "Praline" }), badges);
    await submitScore(store, score("7d6c5b4a-3f2e-4d1c-9b8a-7f6e5d4c3b2a", 60_000, { nickname: "Nougat" }), badges);

    const board = await getLeaderboard(store, DATE, "quick", secret, badges);
    const json = JSON.stringify({ submitted, board });

    expect(json).not.toContain(secret);
    expect(json).not.toContain("7d6c5b4a");
    expect(json).not.toContain("device");
    // Entries carry only the public fields, so a new column cannot slip through.
    const allowed = ["badge", "elapsedMs", "finalMs", "nickname", "penaltySec", "rank", "you"];
    for (const entry of [submitted.entry, board.you!, ...board.entries]) {
      expect(Object.keys(entry).filter((k) => !allowed.includes(k))).toEqual([]);
    }
  });

  it("matches the requesting device without caring about uuid case", async () => {
    const store = tickingStore();
    await submitScore(store, score("3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b", 50_000), badges);

    const board = await getLeaderboard(store, DATE, "quick", "3F2B8C1E-9A4D-4E6F-8B7A-0C1D2E3F4A5B", badges);

    expect(board.you?.rank).toBe(1);
  });
});

describe("supabaseStore", () => {
  type Call = [method: string, ...args: unknown[]];
  type Result = { data: unknown; error: { code?: string; message: string } | null };

  /** A stand-in client that records the query chain and resolves to a fixed result. */
  function fakeDb(result: Result) {
    const calls: Call[] = [];
    const builder: Record<string, unknown> = {
      then: (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve),
    };
    for (const method of ["select", "eq", "order", "limit", "upsert", "maybeSingle", "overrideTypes"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return builder;
      };
    }
    const db = {
      from: (table: string) => {
        calls.push(["from", table]);
        return builder;
      },
    };
    return { db: db as unknown as SupabaseClient, calls };
  }

  const row = {
    play_date: DATE,
    tier: "quick",
    case_id: "mint-ledger",
    nickname: "Praline",
    device_id: "3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b",
    elapsed_ms: 80_000,
    penalty_sec: 15,
    final_ms: 95_000,
  };

  it("upserts on the device key with a fresh created_at", async () => {
    const { db, calls } = fakeDb({ data: null, error: null });
    const before = Date.now();
    await supabaseStore(db).save(row);

    expect(calls[0]).toEqual(["from", "scores"]);
    const [, payload, options] = calls[1] as [string, typeof row & { created_at: string }, unknown];
    expect(payload).toMatchObject(row);
    expect(Date.parse(payload.created_at)).toBeGreaterThanOrEqual(before);
    expect(options).toEqual({ onConflict: "play_date,tier,device_id" });
  });

  it("lists one day and tier, best first, capped at 1000", async () => {
    const stored = [{ ...row, created_at: "2026-12-19T15:00:00.000Z" }];
    const { db, calls } = fakeDb({ data: stored, error: null });

    expect(await supabaseStore(db).list(DATE, "quick")).toEqual(stored);
    expect(calls).toContainEqual(["eq", "play_date", DATE]);
    expect(calls).toContainEqual(["eq", "tier", "quick"]);
    expect(calls).toContainEqual(["limit", 1000]);
    expect(calls.filter(([method]) => method === "order")).toEqual([
      ["order", "final_ms", { ascending: true }],
      ["order", "created_at", { ascending: true }],
    ]);
  });

  it("looks up one device and returns null when it has no row", async () => {
    const { db, calls } = fakeDb({ data: null, error: null });

    expect(await supabaseStore(db).getByDevice(DATE, "quick", row.device_id)).toBeNull();
    expect(calls).toContainEqual(["eq", "device_id", row.device_id]);
  });

  it("throws a short error that does not repeat the database message", async () => {
    const { db } = fakeDb({ data: null, error: { code: "42501", message: "secret detail at https://example.supabase.co" } });
    const store = supabaseStore(db);

    await expect(store.list(DATE, "quick")).rejects.toThrow("Leaderboard read failed (42501).");
    await expect(store.save(row)).rejects.toThrow("Leaderboard save failed (42501).");
    await expect(store.getByDevice(DATE, "quick", row.device_id)).rejects.toThrow("Leaderboard lookup failed (42501).");
  });
});
