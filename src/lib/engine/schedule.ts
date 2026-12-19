import type { GameConfig, Schedule } from "./schema";

/**
 * The daily clock. Everyone plays the same cases on the same calendar day,
 * and the day flips at midnight in New York, wherever the player is.
 *
 * Dates are "YYYY-MM-DD" strings. Callers check the format first: a string in
 * any other shape throws a RangeError.
 */

export const GAME_TIME_ZONE = "America/New_York";

const DAY_MS = 86_400_000;

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: GAME_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The New York wall clock at `now`, written as if it were a UTC time. */
function wallClock(now: number): number {
  const part: Record<string, number> = {};
  for (const { type, value } of clock.formatToParts(now)) part[type] = Number(value);
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/** UTC midnight of a date string. Days are counted in UTC so they are always 24 hours long. */
function toUtc(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`Dates look like 2026-12-19, got "${date}"`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function fromUtc(utc: number): string {
  return new Date(utc).toISOString().slice(0, 10);
}

/** The first instant of a calendar day in New York, ms since epoch. */
function startOfDay(date: string): number {
  const utc = toUtc(date);
  const offsetAt = (at: number) => wallClock(at) - Math.floor(at / 1000) * 1000;
  // The first guess can land on the far side of a clock change, so correct it once.
  const guess = utc - offsetAt(utc);
  return utc - offsetAt(guess);
}

/** Today's date in New York, as YYYY-MM-DD. */
export function etDate(now: number): string {
  return fromUtc(wallClock(now));
}

/** Calendar math on a date string. `days` may be negative. */
export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Launch day is 1, the day after is 2. Days before launch give 0 or less. */
export function dayNumber(date: string, launchDate: string): number {
  return Math.round((toUtc(date) - toUtc(launchDate)) / DAY_MS) + 1;
}

/** The next midnight in New York after `now`, ms since epoch. */
export function nextResetAt(now: number): number {
  return startOfDay(addDays(etDate(now), 1));
}

export type CaseSummary = { id: string; tier: string; title: string; draft: boolean };

/** Reads a key only if the object really has it, so "constructor" is not a date. */
function own<T>(map: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

/**
 * Picks the case for each tier on a date. The schedule wins when it names a
 * real case of that tier. Otherwise the tier's cases take turns by day number.
 * A tier with no cases gets null, which the UI shows as "Coming soon".
 */
export function resolveDay(
  date: string,
  config: GameConfig,
  schedule: Schedule,
  cases: CaseSummary[],
): Record<string, CaseSummary | null> {
  const planned = own(schedule, date) ?? {};
  const turn = dayNumber(date, config.launchDate) - 1;
  const result: Record<string, CaseSummary | null> = {};
  for (const tier of config.tiers) {
    const pool = cases.filter((item) => item.tier === tier.id);
    const plannedId = own(planned, tier.id);
    const pick = pool.find((item) => item.id === plannedId);
    // The double mod keeps days before launch inside the list.
    const index = ((turn % pool.length) + pool.length) % pool.length;
    result[tier.id] = pick ?? pool[index] ?? null;
  }
  return result;
}
