import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

let cached: SupabaseClient | null = null;

/** Server-side Supabase client using the secret key, or null when not configured. */
export function getDb(): SupabaseClient | null {
  const env = supabaseEnv();
  if (!env) return null;
  if (!cached) {
    cached = createClient(env.url, env.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

export type DbStatus = { configured: boolean; reachable: boolean | null };

/** Whether the database is configured and answering. Never exposes values. */
export async function dbStatus(): Promise<DbStatus> {
  const db = getDb();
  if (!db) return { configured: false, reachable: null };
  try {
    const { error } = await db.from("scores").select("id", { head: true, count: "exact" }).limit(1);
    return { configured: true, reachable: !error };
  } catch {
    return { configured: true, reachable: false };
  }
}
