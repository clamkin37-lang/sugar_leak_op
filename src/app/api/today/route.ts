import { limitSecFor } from "@/lib/engine/game";
import { dayNumber, etDate, nextResetAt } from "@/lib/engine/schedule";
import type { TodayResponse } from "@/lib/engine/types";
import { casesOn, getConfig } from "@/lib/server/content";
import { hasSessionSecret, isDbConfigured } from "@/lib/server/env";
import { guarded, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Today's date, day number and the case on each tier. No evidence. */
export const GET = guarded("today", () => {
  const now = Date.now();
  const config = getConfig();
  const date = etDate(now);
  const picks = casesOn(date);

  const body: TodayResponse = {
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
  return ok(body);
});
