import { viewRun } from "@/lib/engine/game";
import { cleanNickname, isUuid } from "@/lib/engine/nickname";
import { addDays, etDate } from "@/lib/engine/schedule";
import type { ScoreResponse } from "@/lib/engine/types";
import { getCase, getConfig } from "@/lib/server/content";
import { getDb } from "@/lib/server/db";
import { hasSessionSecret, isDbConfigured } from "@/lib/server/env";
import { badRequest, fail, guarded, logError, ok, readBody } from "@/lib/server/http";
import { submitScore, supabaseStore } from "@/lib/server/leaderboard";
import { verifyRun } from "@/lib/server/token";

export const dynamic = "force-dynamic";

/** Puts a solved, ranked run on the leaderboard. Times come from the signed run, never from the browser. */
export const POST = guarded("score", async (request: Request) => {
  // Without a real secret anyone could sign their own run, so no scores are taken.
  if (!isDbConfigured() || !hasSessionSecret()) {
    return fail(503, "leaderboard_off", "The leaderboard is closed right now.");
  }
  const body = await readBody(request);
  if (!body) return badRequest();

  const state = verifyRun(body.token);
  if (!state) return fail(401, "bad_token", "That run ticket is no good. Start the case again.");
  const c = getCase(state.caseId);
  if (!c) return fail(404, "unknown_case", "No case by that name in the archive.");

  const now = Date.now();
  const config = getConfig();
  const view = viewRun(c, config, state, now);
  if (!view.solved || view.elapsedMs === null || view.finalMs === null) {
    return fail(409, "not_ranked", "Crack the case before you sign the board.");
  }
  if (!view.ranked) return fail(409, "not_ranked", "This run melted, so it stays off the board.");

  // Yesterday still counts, so a run that ends just after midnight can be posted.
  const today = etDate(now);
  if (state.date !== today && state.date !== addDays(today, -1)) {
    return fail(409, "too_old", "That case is off the board. Only today's runs count.");
  }

  const cleaned = cleanNickname(body.nickname);
  if (!cleaned.ok) return fail(400, "bad_nickname", cleaned.message);
  const { deviceId } = body;
  if (!isUuid(deviceId)) return fail(400, "bad_device", "This device has no ID yet. Reload the page and try again.");

  try {
    const db = getDb();
    if (!db) return fail(503, "leaderboard_off", "The leaderboard is closed right now.");
    const saved = await submitScore(
      supabaseStore(db),
      {
        date: state.date,
        tier: state.tier,
        caseId: c.id,
        nickname: cleaned.nickname,
        deviceId,
        elapsedMs: view.elapsedMs,
        penaltySec: view.penaltySec,
        finalMs: view.finalMs,
      },
      config.rankBadges,
    );
    const response: ScoreResponse = { ok: true, improved: saved.improved, entry: saved.entry };
    return ok(response);
  } catch (error) {
    // The player gets a generic line. Database details stay on the server.
    logError("score", error);
    return fail(503, "leaderboard_down", "The leaderboard is not answering. Try again in a moment.");
  }
});
