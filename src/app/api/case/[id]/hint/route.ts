import { applyHint } from "@/lib/engine/game";
import type { HintResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { engineFail, envelope, guarded, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Reveals the next hint. Each one costs time. */
export const POST = guarded("hint", async (request: Request, ctx: RouteContext<"/api/case/[id]/hint">) => {
  const run = await openRun(request, ctx.params);
  if (run instanceof Response) return run;
  const { c, state } = run;

  const now = Date.now();
  const result = applyHint(c, getConfig(), state, now);
  if (!result.ok) return engineFail(result);

  const response: HintResponse = {
    ...envelope(c, result.state, now),
    hints: result.hints,
    addedPenaltySec: result.addedPenaltySec,
  };
  return ok(response);
});
