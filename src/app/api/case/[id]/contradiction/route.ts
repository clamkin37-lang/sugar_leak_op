import { applyContradiction } from "@/lib/engine/game";
import type { ContradictionResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { badRequest, engineFail, envelope, guarded, isShortText, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Checks whether two statements contradict each other. A wrong flag costs time. */
export const POST = guarded(
  "contradiction",
  async (request: Request, ctx: RouteContext<"/api/case/[id]/contradiction">) => {
    const run = await openRun(request, ctx.params);
    if (run instanceof Response) return run;
    const { c, state, body } = run;
    const { a, b } = body;
    if (!isShortText(a) || !isShortText(b)) return badRequest();

    const now = Date.now();
    const result = applyContradiction(c, getConfig(), state, a, b, now);
    if (!result.ok) return engineFail(result);

    const response: ContradictionResponse = {
      ...envelope(c, result.state, now),
      result: result.result,
      claims: result.claims,
      ...(result.required !== undefined ? { required: result.required } : {}),
      addedPenaltySec: result.addedPenaltySec,
    };
    return ok(response);
  },
);
