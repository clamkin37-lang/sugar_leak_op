import { applySearch, openFiles, revealedRedactions } from "@/lib/engine/game";
import { toPublicFile } from "@/lib/engine/public";
import type { SearchResponse } from "@/lib/engine/types";
import { badRequest, envelope, guarded, ok, openRun } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const MAX_QUERY_CHARS = 100;

/** Tries a keyword against the locked files. Only files it unlocks are sent back. */
export const POST = guarded("search", async (request: Request, ctx: RouteContext<"/api/case/[id]/search">) => {
  const run = await openRun(request, ctx.params);
  if (run instanceof Response) return run;
  const { c, body } = run;
  if (typeof body.query !== "string") return badRequest();
  if (body.query.length > MAX_QUERY_CHARS) return badRequest("Keep the search to 100 characters or fewer.");

  const { state, unlockedIds } = applySearch(c, run.state, body.query);
  const revealed = revealedRedactions(c, state);
  const response: SearchResponse = {
    ...envelope(c, state, Date.now()),
    unlocked: c.files.filter((file) => unlockedIds.includes(file.id)).map((file) => toPublicFile(file, revealed)),
    lockedCount: c.files.length - openFiles(c, state).length,
  };
  return ok(response);
});
