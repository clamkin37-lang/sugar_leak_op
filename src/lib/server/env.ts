import "server-only";

/** Server environment access. Values are never logged or returned to clients. */

const DEV_FALLBACK_SECRET = "dev-only-insecure-session-secret-do-not-use-in-production";

function read(name: string): string | null {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : null;
}

export function supabaseEnv(): { url: string; secretKey: string } | null {
  const url = read("SUPABASE_URL");
  const secretKey = read("SUPABASE_SECRET_KEY");
  if (!url || !secretKey) return null;
  return { url, secretKey };
}

export function isDbConfigured(): boolean {
  return supabaseEnv() !== null;
}

/**
 * True when a Supabase key is a secret key: the "sb_secret_" kind, or an older
 * JWT key whose role is service_role. The publishable and anon keys read as
 * false. Only the kind of key is worked out here. The key itself goes nowhere.
 */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof payload === "object" && payload !== null && "role" in payload && payload.role === "service_role";
  } catch {
    return false;
  }
}

/** True when a real SESSION_SECRET is set. Without one, scores are not accepted. */
export function hasSessionSecret(): boolean {
  return read("SESSION_SECRET") !== null;
}

/**
 * Secret used to sign run tokens. Falls back to a fixed insecure value so the
 * game still plays without setup, but the leaderboard refuses scores then.
 */
export function sessionSecret(): string {
  return read("SESSION_SECRET") ?? DEV_FALLBACK_SECRET;
}
