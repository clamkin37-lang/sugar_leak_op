import { isUuid } from "@/lib/engine/nickname";
import { addDays, etDate } from "@/lib/engine/schedule";
import type { LeaderboardResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { getDb } from "@/lib/server/db";
import { badRequest, fail, guarded, logError, ok } from "@/lib/server/http";
import { getLeaderboard, supabaseStore } from "@/lib/server/leaderboard";

export const dynamic = "force-dynamic";

/** A real calendar date in YYYY-MM-DD form. "2026-02-31" has the shape but rolls over, so it fails. */
function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

/** One day's board for one tier: the top 20, plus the asking device's own row. */
export const GET = guarded("leaderboard", async (request: Request) => {
  const query = new URL(request.url).searchParams;
  const config = getConfig();

  const date = query.get("date") || etDate(Date.now());
  if (!isDate(date)) return badRequest("Dates look like 2026-12-19.");
  const tier = query.get("tier") ?? "";
  if (!config.tiers.some((entry) => entry.id === tier)) return badRequest("No tier by that name.");
  // The device id only marks the player's own row. It is optional, and a bad one is ignored.
  const given = query.get("deviceId");
  const deviceId = isUuid(given) ? given : null;

  const empty: LeaderboardResponse = { date, tier, configured: false, entries: [], you: null, total: 0 };
  try {
    const db = getDb();
    // No database is not an error. The UI hides the board.
    if (!db) return ok(empty);
    const board = await getLeaderboard(supabaseStore(db), date, tier, deviceId, config.rankBadges);
    const response: LeaderboardResponse = { ...empty, configured: true, ...board };
    return ok(response);
  } catch (error) {
    logError("leaderboard", error);
    return fail(503, "leaderboard_down", "The leaderboard is not answering. Try again in a moment.");
  }
});
