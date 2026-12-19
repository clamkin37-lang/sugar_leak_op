import "server-only";
import { rawCases } from "../../../content/cases/index";
import rawConfig from "../../../content/config.json";
import rawSchedule from "../../../content/schedule.json";
import { resolveDay } from "@/lib/engine/schedule";
import {
  caseSchema,
  configSchema,
  scheduleSchema,
  type CaseData,
  type GameConfig,
  type Schedule,
} from "@/lib/engine/schema";

/**
 * Loads everything in `content/` once, when the server starts. The files are
 * imported, not read from disk, so they are bundled into the deploy.
 * Cases hold the answers: never import this from a client component.
 */

function loadConfig(raw: unknown): GameConfig {
  const parsed = configSchema.safeParse(raw);
  // There is no game without a config, and check-cases stops a deploy with a broken one.
  if (!parsed.success) throw new Error("content/config.json is not valid. Run npm run check-cases.");
  return parsed.data;
}

function loadSchedule(raw: unknown): Schedule {
  const parsed = scheduleSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  // Cases still take turns by day number without a schedule.
  console.error("[content] content/schedule.json is not valid, so cases rotate by day number.");
  return {};
}

function caseName(raw: unknown, index: number): string {
  const id = typeof raw === "object" && raw !== null && "id" in raw ? raw.id : null;
  return typeof id === "string" ? `case "${id}"` : `case number ${index + 1}`;
}

/**
 * Keeps the cases that are safe to serve. A bad case is skipped with one log
 * line, so a typo in one file cannot take the whole game down.
 */
export function loadCases(raw: unknown[], config: GameConfig): CaseData[] {
  const cases: CaseData[] = [];
  raw.forEach((item, index) => {
    const name = caseName(item, index);
    const parsed = caseSchema.safeParse(item);
    if (!parsed.success) {
      console.error(`[content] Skipped ${name}: not a valid case file. Run npm run check-cases.`);
      return;
    }
    const c = parsed.data;
    // A case in an unknown tier has no time limit, so it could never be played.
    if (!config.tiers.some((tier) => tier.id === c.tier)) {
      console.error(`[content] Skipped ${name}: its tier "${c.tier}" is not in the config.`);
      return;
    }
    if (cases.some((other) => other.id === c.id)) {
      console.error(`[content] Skipped ${name}: an earlier case already uses that id.`);
      return;
    }
    cases.push(c);
  });
  return cases;
}

const config = loadConfig(rawConfig);
const schedule = loadSchedule(rawSchedule);
const cases = loadCases(rawCases, config);
const casesById = new Map(cases.map((c) => [c.id, c]));

export function getConfig(): GameConfig {
  return config;
}

export function getSchedule(): Schedule {
  return schedule;
}

export function getCases(): CaseData[] {
  return cases;
}

export function getCase(id: string): CaseData | null {
  return casesById.get(id) ?? null;
}

/**
 * The case each tier plays on a date (YYYY-MM-DD). null means the tier has no
 * case yet. A Map, so a tier id from a request can never hit an inherited key.
 */
export function casesOn(date: string): Map<string, CaseData | null> {
  const picks = resolveDay(date, config, schedule, cases);
  const result = new Map<string, CaseData | null>();
  for (const tier of config.tiers) {
    const pick = Object.hasOwn(picks, tier.id) ? picks[tier.id] : null;
    result.set(tier.id, pick ? getCase(pick.id) : null);
  }
  return result;
}
