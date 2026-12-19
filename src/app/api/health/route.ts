import { getCases } from "@/lib/server/content";
import { dbStatus } from "@/lib/server/db";
import { hasSessionSecret } from "@/lib/server/env";
import { guarded, ok } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Says what is set up. Never shows a value. */
export const GET = guarded("health", async () => {
  const db = await dbStatus();
  return ok({
    ok: true,
    db: {
      configured: db.configured,
      reachable: db.reachable,
      secretKey: db.secretKey,
    },
    sessionSecret: hasSessionSecret(),
    cases: getCases().length,
  });
});
