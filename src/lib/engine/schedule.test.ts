import { describe, expect, it } from "vitest";
import type { GameConfig, Schedule } from "./schema";
import { GAME_TIME_ZONE, addDays, dayNumber, etDate, nextResetAt, resolveDay } from "./schedule";
import type { CaseSummary } from "./schedule";

const HOUR = 3_600_000;
const at = (iso: string) => Date.parse(iso);

describe("etDate", () => {
  it("uses New York, not UTC", () => {
    expect(GAME_TIME_ZONE).toBe("America/New_York");
    // 03:00 UTC is still the evening before in New York.
    expect(etDate(at("2026-12-20T03:00:00Z"))).toBe("2026-12-19");
    expect(etDate(at("2026-12-19T17:00:00Z"))).toBe("2026-12-19");
  });

  it("flips at midnight Eastern in winter (UTC-5)", () => {
    expect(etDate(at("2026-12-20T04:59:59.999Z"))).toBe("2026-12-19");
    expect(etDate(at("2026-12-20T05:00:00Z"))).toBe("2026-12-20");
  });

  it("flips at midnight Eastern in summer (UTC-4)", () => {
    expect(etDate(at("2026-07-04T03:59:59.999Z"))).toBe("2026-07-03");
    expect(etDate(at("2026-07-04T04:00:00Z"))).toBe("2026-07-04");
  });

  it("handles year ends and leap days", () => {
    expect(etDate(at("2027-01-01T04:59:59Z"))).toBe("2026-12-31");
    expect(etDate(at("2027-01-01T05:00:00Z"))).toBe("2027-01-01");
    expect(etDate(at("2028-02-29T12:00:00Z"))).toBe("2028-02-29");
  });

  it("pads months and days", () => {
    expect(etDate(at("2026-03-05T15:00:00Z"))).toBe("2026-03-05");
  });
});

describe("addDays", () => {
  it("moves forward and back", () => {
    expect(addDays("2026-12-19", 0)).toBe("2026-12-19");
    expect(addDays("2026-12-19", 1)).toBe("2026-12-20");
    expect(addDays("2026-12-19", -1)).toBe("2026-12-18");
    expect(addDays("2026-12-19", 30)).toBe("2027-01-18");
  });

  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-19", 365)).toBe("2027-12-19");
  });

  it("does not skip or repeat a day at clock changes", () => {
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDays("2026-03-09", -1)).toBe("2026-03-08");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
    expect(addDays("2026-11-02", -1)).toBe("2026-11-01");
  });

  it("throws a clear error for a string that is not a date", () => {
    expect(() => addDays("tomorrow", 1)).toThrow(RangeError);
    expect(() => addDays("2026-12-19T00:00:00Z", 1)).toThrow(RangeError);
    expect(() => addDays("", 1)).toThrow(RangeError);
  });
});

describe("dayNumber", () => {
  it("counts launch day as 1", () => {
    expect(dayNumber("2026-12-19", "2026-12-19")).toBe(1);
    expect(dayNumber("2026-12-20", "2026-12-19")).toBe(2);
    expect(dayNumber("2027-01-01", "2026-12-19")).toBe(14);
    expect(dayNumber("2027-12-19", "2026-12-19")).toBe(366);
  });

  it("gives 0 or negative before launch", () => {
    expect(dayNumber("2026-12-18", "2026-12-19")).toBe(0);
    expect(dayNumber("2026-12-17", "2026-12-19")).toBe(-1);
    expect(dayNumber("2026-11-19", "2026-12-19")).toBe(-29);
  });

  it("counts every day once across clock changes", () => {
    expect(dayNumber("2026-03-09", "2026-03-07")).toBe(3);
    expect(dayNumber("2026-11-02", "2026-10-31")).toBe(3);
    expect(dayNumber("2026-11-02", "2026-03-07")).toBe(241);
  });

  it("agrees with addDays", () => {
    for (const days of [-400, -1, 0, 1, 79, 317, 1000]) {
      expect(dayNumber(addDays("2026-12-19", days), "2026-12-19")).toBe(days + 1);
    }
  });
});

describe("nextResetAt", () => {
  it("is the next midnight Eastern on a normal winter day", () => {
    expect(nextResetAt(at("2026-12-19T17:00:00Z"))).toBe(at("2026-12-20T05:00:00Z"));
    // Late evening in New York is already tomorrow in UTC.
    expect(nextResetAt(at("2026-12-20T03:00:00Z"))).toBe(at("2026-12-20T05:00:00Z"));
  });

  it("is the next midnight Eastern on a normal summer day", () => {
    expect(nextResetAt(at("2026-07-04T16:00:00Z"))).toBe(at("2026-07-05T04:00:00Z"));
  });

  it("is always after now, even exactly at midnight", () => {
    const midnight = at("2026-12-20T05:00:00Z");
    expect(nextResetAt(midnight - 1)).toBe(midnight);
    expect(nextResetAt(midnight)).toBe(midnight + 24 * HOUR);
    expect(nextResetAt(midnight + 1)).toBe(midnight + 24 * HOUR);
  });

  it("handles spring forward, Mar 8 2026, a 23 hour day", () => {
    const startOfMar8 = at("2026-03-08T05:00:00Z"); // midnight EST
    const startOfMar9 = at("2026-03-09T04:00:00Z"); // midnight EDT
    // The day before: clocks have not moved yet.
    expect(nextResetAt(at("2026-03-07T17:00:00Z"))).toBe(startOfMar8);
    expect(nextResetAt(startOfMar8 - 1)).toBe(startOfMar8);
    // 01:30 EST, before the jump at 2 AM.
    expect(nextResetAt(at("2026-03-08T06:30:00Z"))).toBe(startOfMar9);
    // 03:30 EDT, just after the jump.
    expect(nextResetAt(at("2026-03-08T07:30:00Z"))).toBe(startOfMar9);
    expect(nextResetAt(at("2026-03-08T16:00:00Z"))).toBe(startOfMar9);
    expect(nextResetAt(startOfMar8)).toBe(startOfMar9);
    expect(startOfMar9 - startOfMar8).toBe(23 * HOUR);
    // The day after is back to 24 hours.
    expect(nextResetAt(startOfMar9)).toBe(startOfMar9 + 24 * HOUR);
  });

  it("handles fall back, Nov 1 2026, a 25 hour day", () => {
    const startOfNov1 = at("2026-11-01T04:00:00Z"); // midnight EDT
    const startOfNov2 = at("2026-11-02T05:00:00Z"); // midnight EST
    expect(nextResetAt(at("2026-10-31T16:00:00Z"))).toBe(startOfNov1);
    expect(nextResetAt(startOfNov1 - 1)).toBe(startOfNov1);
    // 00:30 EDT.
    expect(nextResetAt(at("2026-11-01T04:30:00Z"))).toBe(startOfNov2);
    // 01:30 happens twice: first in EDT, then in EST.
    expect(nextResetAt(at("2026-11-01T05:30:00Z"))).toBe(startOfNov2);
    expect(nextResetAt(at("2026-11-01T06:30:00Z"))).toBe(startOfNov2);
    expect(nextResetAt(at("2026-11-01T17:00:00Z"))).toBe(startOfNov2);
    expect(nextResetAt(startOfNov2 - 1)).toBe(startOfNov2);
    expect(nextResetAt(startOfNov1)).toBe(startOfNov2);
    expect(startOfNov2 - startOfNov1).toBe(25 * HOUR);
    expect(nextResetAt(startOfNov2)).toBe(startOfNov2 + 24 * HOUR);
  });

  it("always lands on a date flip, every hour for two years", () => {
    const start = at("2026-01-01T00:00:00Z");
    for (let hour = 0; hour < 2 * 365 * 24; hour += 1) {
      const now = start + hour * HOUR + 17 * 60_000;
      const reset = nextResetAt(now);
      expect(reset).toBeGreaterThan(now);
      expect(reset - now).toBeLessThanOrEqual(25 * HOUR);
      expect(etDate(reset - 1)).toBe(etDate(now));
      expect(etDate(reset)).toBe(addDays(etDate(now), 1));
    }
  });
});

describe("resolveDay", () => {
  const config: GameConfig = {
    gameName: "Operation Sugar Leak",
    launchDate: "2026-12-19",
    tiers: [
      { id: "quick", label: "Quick to Melt", timeLimitSec: 300 },
      { id: "chewy", label: "Chewy", timeLimitSec: 600 },
      { id: "hard", label: "Hard to Crack", timeLimitSec: 900 },
    ],
    penalties: { redaction: 15, contradiction: 30, accusation: 60, hint: 30 },
    rankBadges: [{ maxRank: null, label: "Detective" }],
    hintTraces: ["Sticky fingerprint"],
    share: { right: "R", wrong: "W" },
  };

  const mk = (id: string, tier: string): CaseSummary => ({ id, tier, title: `Case ${id}`, draft: false });
  const q1 = mk("q1", "quick");
  const q2 = mk("q2", "quick");
  const q3 = mk("q3", "quick");
  const c1 = mk("c1", "chewy");
  const cases = [q1, c1, q2, q3];

  it("returns one entry per tier, in config order", () => {
    const day = resolveDay("2026-12-19", config, {}, cases);
    expect(Object.keys(day)).toEqual(["quick", "chewy", "hard"]);
  });

  it("gives null for a tier with no cases", () => {
    expect(resolveDay("2026-12-19", config, {}, cases).hard).toBeNull();
    expect(resolveDay("2026-12-19", config, {}, [])).toEqual({ quick: null, chewy: null, hard: null });
  });

  it("uses the schedule when it names a case of that tier", () => {
    const schedule: Schedule = { "2026-12-19": { quick: "q3", chewy: "c1" } };
    const day = resolveDay("2026-12-19", config, schedule, cases);
    expect(day.quick).toBe(q3);
    expect(day.chewy).toBe(c1);
    expect(day.hard).toBeNull();
  });

  it("rotates by day number when the date is not scheduled", () => {
    expect(resolveDay("2026-12-19", config, {}, cases).quick).toBe(q1);
    expect(resolveDay("2026-12-20", config, {}, cases).quick).toBe(q2);
    expect(resolveDay("2026-12-21", config, {}, cases).quick).toBe(q3);
    expect(resolveDay("2026-12-22", config, {}, cases).quick).toBe(q1);
    // A tier with one case shows it every day.
    expect(resolveDay("2026-12-22", config, {}, cases).chewy).toBe(c1);
    expect(resolveDay("2027-06-01", config, {}, cases).chewy).toBe(c1);
  });

  it("rotates in the order the cases are given", () => {
    const day = resolveDay("2026-12-19", config, {}, [q3, q2, q1]);
    expect(day.quick).toBe(q3);
  });

  it("keeps rotating before launch day", () => {
    // Day 0 is index -1, which wraps to the last case.
    expect(resolveDay("2026-12-18", config, {}, cases).quick).toBe(q3);
    expect(resolveDay("2026-12-17", config, {}, cases).quick).toBe(q2);
    expect(resolveDay("2026-12-16", config, {}, cases).quick).toBe(q1);
    expect(resolveDay("2026-12-15", config, {}, cases).quick).toBe(q3);
    expect(resolveDay("2025-01-01", config, {}, cases).chewy).toBe(c1);
  });

  it("rotates a tier the schedule leaves out", () => {
    const schedule: Schedule = { "2026-12-20": { chewy: "c1" } };
    const day = resolveDay("2026-12-20", config, schedule, cases);
    expect(day.quick).toBe(q2);
    expect(day.chewy).toBe(c1);
  });

  it("ignores a scheduled case that does not exist", () => {
    const schedule: Schedule = { "2026-12-20": { quick: "no-such-case" } };
    expect(resolveDay("2026-12-20", config, schedule, cases).quick).toBe(q2);
  });

  it("ignores a scheduled case from another tier", () => {
    const schedule: Schedule = { "2026-12-20": { quick: "c1", hard: "q1" } };
    const day = resolveDay("2026-12-20", config, schedule, cases);
    expect(day.quick).toBe(q2);
    expect(day.hard).toBeNull();
  });

  it("ignores schedule entries for other dates and unknown tiers", () => {
    const schedule: Schedule = { "2026-12-19": { quick: "q3" }, "2026-12-20": { bonus: "q3" } };
    const day = resolveDay("2026-12-20", config, schedule, cases);
    expect(day.quick).toBe(q2);
    expect(Object.keys(day)).toEqual(["quick", "chewy", "hard"]);
  });

  it("matches the real content files", async () => {
    const realConfig = (await import("../../../content/config.json")).default as GameConfig;
    const realSchedule = (await import("../../../content/schedule.json")).default as Schedule;
    const real = [mk("mint-ledger", "quick"), mk("vault-cover-up", "chewy")];
    for (const date of ["2026-12-19", "2026-12-20", "2026-12-25"]) {
      const day = resolveDay(date, realConfig, realSchedule, real);
      expect(day.quick?.id).toBe("mint-ledger");
      expect(day.chewy?.id).toBe("vault-cover-up");
      expect(day.hard).toBeNull();
    }
  });
});
