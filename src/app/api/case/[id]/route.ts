import { buildBriefing, buildPublicCase } from "@/lib/engine/game";
import type { CaseBriefing, CaseResponse } from "@/lib/engine/types";
import { getCase, getConfig } from "@/lib/server/content";
import { envelope, fail, guarded, loadRun, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * Without a run token: the briefing only, since evidence is sealed until a run starts.
 * With a token in the "x-run-token" header: the case as that run left it, for resuming.
 */
export const GET = guarded("case", async (request: Request, ctx: RouteContext<"/api/case/[id]">) => {
  const { id } = await ctx.params;
  const token = request.headers.get("x-run-token");

  if (token === null) {
    const c = getCase(id);
    if (!c) return fail(404, "unknown_case", "No case by that name in the archive.");
    const briefing: CaseBriefing = buildBriefing(c, getConfig());
    return ok(briefing);
  }

  // A token that is present but bad is an error, never a quiet fall back to the briefing.
  const run = loadRun(id, token);
  if (run instanceof Response) return run;
  const response: CaseResponse = {
    ...envelope(run.c, run.state, Date.now()),
    case: buildPublicCase(run.c, run.state),
  };
  return ok(response);
});
