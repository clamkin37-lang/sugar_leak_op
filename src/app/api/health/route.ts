import { dbStatus } from "@/lib/server/db";
import { hasSessionSecret } from "@/lib/server/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await dbStatus();
  return Response.json(
    {
      ok: true,
      db: {
        configured: db.configured,
        reachable: db.reachable,
      },
      sessionSecret: hasSessionSecret(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
