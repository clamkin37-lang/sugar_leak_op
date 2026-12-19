import "server-only";
import { limitSecFor } from "@/lib/engine/game";
import { GAME_TIME_ZONE, dayNumber, etDate, nextResetAt } from "@/lib/engine/schedule";
import type { TodayResponse } from "@/lib/engine/types";
import { casesOn, getConfig } from "@/lib/server/content";
import { hasSessionSecret, isDbConfigured } from "@/lib/server/env";

/**
 * Today's date, day number and the case on each tier, for the server-rendered
 * pages. It is built from the same functions as GET /api/today, so a page and
 * the API always agree. No evidence in here.
 */
export async function getToday(): Promise<TodayResponse> {
  const now = Date.now();
  const config = getConfig();
  const date = etDate(now);
  const picks = casesOn(date);

  return {
    date,
    dayNumber: dayNumber(date, config.launchDate),
    gameName: config.gameName,
    nextResetAt: nextResetAt(now),
    // Scores need both the database and a real signing secret.
    leaderboard: isDbConfigured() && hasSessionSecret(),
    tiers: config.tiers.map((tier) => {
      const c = picks.get(tier.id) ?? null;
      return {
        id: tier.id,
        label: tier.label,
        limitSec: c ? limitSecFor(c, config) : tier.timeLimitSec,
        case: c ? { id: c.id, title: c.title, draft: c.draft } : null,
      };
    }),
  };
}

const longDate = new Intl.DateTimeFormat("en-US", {
  timeZone: GAME_TIME_ZONE,
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** A game date (YYYY-MM-DD) in words, like "Saturday, December 19, 2026". */
export function dateInWords(date: string): string {
  // Noon UTC falls on the same calendar day in New York all year, so the zone never moves the date.
  return longDate.format(new Date(`${date}T12:00:00Z`));
}
