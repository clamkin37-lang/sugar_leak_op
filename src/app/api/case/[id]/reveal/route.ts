import { buildSolution, canReveal } from "@/lib/engine/game";
import type { RevealResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { envelope, fail, guarded, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** The answer key. Only for a run that is solved or has melted. */
export const POST = guarded("reveal", async (request: Request, ctx: RouteContext<"/api/case/[id]/reveal">) => {
  const run = await openRun(request, ctx.params);
  if (run instanceof Response) return run;
  const { c, state } = run;

  const now = Date.now();
  if (!canReveal(c, getConfig(), state, now)) {
    return fail(409, "not_yet", "Not yet. Crack the case or let the clock melt first.");
  }
  // Looking at the answers changes nothing, so the same run state is signed again.
  const response: RevealResponse = { ...envelope(c, state, now), solution: buildSolution(c) };
  return ok(response);
});
