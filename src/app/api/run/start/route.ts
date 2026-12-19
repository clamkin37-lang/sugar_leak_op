import { buildPublicCase, newRun } from "@/lib/engine/game";
import { etDate } from "@/lib/engine/schedule";
import type { StartResponse } from "@/lib/engine/types";
import { casesOn } from "@/lib/server/content";
import { badRequest, envelope, fail, guarded, ok, readBody } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Starts the clock on today's case for a tier and opens the evidence. */
export const POST = guarded("run/start", async (request: Request) => {
  const body = await readBody(request);
  if (!body || typeof body.tier !== "string") return badRequest();

  const now = Date.now();
  const date = etDate(now);
  const c = casesOn(date).get(body.tier) ?? null;
  if (!c) return fail(404, "no_case", "No case on the board for that tier today.");

  const state = newRun(c, date, now);
  const response: StartResponse = { ...envelope(c, state, now), case: buildPublicCase(c, state) };
  return ok(response);
});
