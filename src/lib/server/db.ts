import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSecretKey, supabaseEnv } from "./env";

/** How long one database request may take. Past this the player gets "try again" instead of a hung page. */
const DB_TIMEOUT_MS = 4000;

let cached: SupabaseClient | null = null;

/**
 * Server-side Supabase client using the secret key, or null when not configured.
 * Throws when SUPABASE_URL is not a full http(s) address, so call it inside a try.
 */
export function getDb(): SupabaseClient | null {
  const env = supabaseEnv();
  if (!env) return null;
  if (!cached) {
    cached = createClient(env.url, env.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      // The client's own retries wait 1, 2 and 4 seconds, which holds a dead database's
      // answer back for 7 seconds. Fail fast instead: the board polls and the form can resend.
      db: { timeout: DB_TIMEOUT_MS, retry: false },
    });
  }
  return cached;
}

export type DbStatus = {
  configured: boolean;
  /** True when a real read of the scores table worked. null when not configured. */
  reachable: boolean | null;
  /**
   * False when the key is not a secret key (for example the publishable or anon
   * key). Such a key still reads an empty table, so `reachable` stays true, but
   * it can never save a score. null when not configured.
   */
  secretKey: boolean | null;
};

/** Whether the database is configured and answering. Never exposes values. */
export async function dbStatus(): Promise<DbStatus> {
  const env = supabaseEnv();
  if (!env) return { configured: false, reachable: null, secretKey: null };
  const secretKey = isSecretKey(env.secretKey);
  try {
    // Inside the try, because a malformed SUPABASE_URL makes createClient throw.
    const db = getDb();
    if (!db) return { configured: false, reachable: null, secretKey: null };
    // A real read, not a HEAD count. A HEAD reply has no body, and the client reads an
    // empty 404 as success, so a missing table or a wrong address would look healthy.
    const { data, error } = await db.from("scores").select("id").limit(1);
    return { configured: true, reachable: !error && Array.isArray(data), secretKey };
  } catch {
    return { configured: true, reachable: false, secretKey };
  }
}
