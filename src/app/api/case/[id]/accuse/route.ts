import { applyAccusation } from "@/lib/engine/game";
import { dayNumber } from "@/lib/engine/schedule";
import { buildSummary } from "@/lib/engine/score";
import type { AccuseResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { badRequest, engineFail, envelope, guarded, isRecord, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Question id to the chosen option. The engine checks the ids and options themselves. */
function isAnswers(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((answer) => typeof answer === "string");
}

/** Checks the final accusation. The reply never says which answer was wrong. */
export const POST = guarded("accuse", async (request: Request, ctx: RouteContext<"/api/case/[id]/accuse">) => {
  const run = await openRun(request, ctx.params);
  if (run instanceof Response) return run;
  const { c, state, body } = run;
  const { answers } = body;
  if (!isAnswers(answers)) return badRequest();

  const now = Date.now();
  const config = getConfig();
  const result = applyAccusation(c, config, state, answers, now);
  if (!result.ok) return engineFail(result);

  const response: AccuseResponse = {
    ...envelope(c, result.state, now),
    result: result.result,
    addedPenaltySec: result.addedPenaltySec,
    // The share text shows the day the run started, even when it ends after midnight.
    ...(result.result === "correct"
      ? { summary: buildSummary(c, config, result.state, dayNumber(result.state.date, config.launchDate)) }
      : {}),
  };
  return ok(response);
});
