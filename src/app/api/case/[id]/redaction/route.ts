import { applyRedaction } from "@/lib/engine/game";
import type { RedactionResponse } from "@/lib/engine/types";
import { getConfig } from "@/lib/server/content";
import { badRequest, engineFail, envelope, guarded, isShortText, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Guesses are clue tokens: names, times and codenames. */
const MAX_GUESS_CHARS = 200;

/** Checks a guess for a black bar. A wrong guess costs time. */
export const POST = guarded("redaction", async (request: Request, ctx: RouteContext<"/api/case/[id]/redaction">) => {
  const run = await openRun(request, ctx.params);
  if (run instanceof Response) return run;
  const { c, state, body } = run;
  const { redactionId, guess } = body;
  if (!isShortText(redactionId) || typeof guess !== "string" || guess.length > MAX_GUESS_CHARS) {
    return badRequest();
  }
  // The engine would score a blank guess as wrong. An empty tap should not cost time.
  if (guess.trim() === "") return badRequest("Pick a clue for the black bar first.");

  const now = Date.now();
  const result = applyRedaction(c, getConfig(), state, redactionId, guess, now);
  if (!result.ok) return engineFail(result);

  const response: RedactionResponse = {
    ...envelope(c, result.state, now),
    result: result.result,
    redactionId,
    ...(result.reveal !== undefined ? { reveal: result.reveal } : {}),
    addedPenaltySec: result.addedPenaltySec,
  };
  return ok(response);
});
