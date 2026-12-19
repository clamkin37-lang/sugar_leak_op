import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DbStatus } from "./db";
import { isSecretKey } from "./env";

/**
 * The database helper against a stand-in for Supabase's REST API. Only
 * `fetch` is faked, so the real Supabase client runs: its URL check, its
 * request, its reading of the reply, its timeout and its retries.
 */

const DB_URL = "https://db-test.supabase.co";
const SECRET = "sb_secret_db_test_value";
const HEALTHY: DbStatus = { configured: true, reachable: true, secretKey: true };
const UNREACHABLE: DbStatus = { configured: true, reachable: false, secretKey: true };

/** An unsigned stand-in for one of the older JWT-style keys. */
function jwtKey(payload: unknown): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}.c2lnbmF0dXJl`;
}

function reply(body: unknown, status = 200): Response {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(text, { status, headers: { "content-type": "application/json" } });
}

/** Makes every database request get the same answer. A new Response each time, since a body is read once. */
function answer(make: () => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => make());
}

/** A fresh copy of the module, so each test builds its own client from its own settings. */
async function load() {
  vi.resetModules();
  return import("./db");
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", DB_URL);
  vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
  vi.stubEnv("SESSION_SECRET", "db-test-session-secret");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("dbStatus", () => {
  it("says not configured, and asks nothing, when either setting is missing", async () => {
    const fetched = answer(() => reply([]));
    for (const name of ["SUPABASE_URL", "SUPABASE_SECRET_KEY"]) {
      vi.stubEnv("SUPABASE_URL", DB_URL);
      vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
      vi.stubEnv(name, "  ");
      const { dbStatus, getDb } = await load();
      expect(await dbStatus()).toEqual({ configured: false, reachable: null, secretKey: null });
      expect(getDb()).toBeNull();
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("is reachable when a real read of the scores table works, rows or no rows", async () => {
    for (const rows of [[], [{ id: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b" }]]) {
      const fetched = answer(() => reply(rows));
      const { dbStatus } = await load();
      expect(await dbStatus()).toEqual(HEALTHY);

      // One GET for one row. A HEAD would hide a missing table (see the next test).
      expect(fetched).toHaveBeenCalledTimes(1);
      const [address, init] = fetched.mock.calls[0];
      expect(String(address)).toBe(`${DB_URL}/rest/v1/scores?select=id&limit=1`);
      expect(init?.method).toBe("GET");
      fetched.mockRestore();
    }
  });

  it("is not reachable when the scores table is missing", async () => {
    // What PostgREST answers for a table it does not know.
    const missing = { code: "PGRST205", message: "Could not find the table 'public.scores' in the schema cache" };
    answer(() => reply(missing, 404));
    const { dbStatus } = await load();
    expect(await dbStatus()).toEqual(UNREACHABLE);
  });

  it("is not reachable when the address answers but is not the database", async () => {
    // The Supabase client reads an empty 404 as success, and so would a HEAD request.
    const replies = [
      () => new Response(null, { status: 404 }),
      () => reply("", 200),
      () => reply({ status: "ok" }, 200),
      () => reply("<html>Not found</html>", 404),
    ];
    for (const make of replies) {
      const fetched = answer(make);
      const { dbStatus } = await load();
      expect(await dbStatus()).toEqual(UNREACHABLE);
      fetched.mockRestore();
    }
  });

  it("is not reachable when the key is refused or the database is failing", async () => {
    for (const status of [401, 403, 500, 503]) {
      const fetched = answer(() => reply({ code: "42501", message: "permission denied for table scores" }, status));
      const { dbStatus } = await load();
      expect(await dbStatus()).toEqual(UNREACHABLE);
      // One request and no second try, even for a 503.
      expect(fetched).toHaveBeenCalledTimes(1);
      fetched.mockRestore();
    }
  });

  it("is not reachable, after one try, when the network fails", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const { dbStatus } = await load();
    expect(await dbStatus()).toEqual(UNREACHABLE);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("gives up after 4 seconds on a database that never answers", async () => {
    vi.useFakeTimers();
    // Accepts the request and then stays silent until it is told to stop.
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
        }),
    );
    const { dbStatus } = await load();
    let result: DbStatus | null = null;
    void dbStatus().then((value) => {
      result = value;
    });

    await vi.advanceTimersByTimeAsync(3999);
    expect(result).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toEqual(UNREACHABLE);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("is not reachable, and does not throw, when the address is not a full https:// one", async () => {
    const fetched = answer(() => reply([]));
    for (const address of ["db-test.supabase.co", '"https://db-test.supabase.co"', "https://db test.supabase.co"]) {
      vi.stubEnv("SUPABASE_URL", address);
      const { dbStatus } = await load();
      expect(await dbStatus()).toEqual(UNREACHABLE);
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("flags a key that is not a secret key, even though it can read an empty table", async () => {
    // With row level security on and no policies, the publishable key reads zero rows and saves nothing.
    answer(() => reply([]));
    for (const key of ["sb_publishable_db_test_value", jwtKey({ role: "anon" })]) {
      vi.stubEnv("SUPABASE_SECRET_KEY", key);
      const { dbStatus } = await load();
      expect(await dbStatus()).toEqual({ configured: true, reachable: true, secretKey: false });
    }
  });
});

describe("GET /api/health", () => {
  async function health(): Promise<{ status: number; text: string }> {
    vi.resetModules();
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    return { status: response.status, text: await response.text() };
  }

  it("reports a healthy database", async () => {
    answer(() => reply([]));
    const { status, text } = await health();
    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ ok: true, db: HEALTHY, sessionSecret: true });
  });

  it("answers 200 with reachable false, not a 500, when the address is malformed", async () => {
    const fetched = answer(() => reply([]));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SUPABASE_URL", "db-test.supabase.co");

    const { status, text } = await health();
    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ ok: true, db: UNREACHABLE });
    expect(logged).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("never shows the address or the key, whatever goes wrong", async () => {
    const outcomes = [
      () => reply([]),
      () => reply({ code: "PGRST205", message: `no table at ${DB_URL} for ${SECRET}` }, 404),
      () => reply({ message: `bad key ${SECRET}` }, 401),
    ];
    for (const make of outcomes) {
      const fetched = answer(make);
      const { text } = await health();
      expect(text).not.toContain("db-test");
      expect(text).not.toContain(SECRET);
      fetched.mockRestore();
    }
  });
});

describe("getDb", () => {
  it("builds one client and reuses it", async () => {
    const { getDb } = await load();
    const first = getDb();
    expect(first).not.toBeNull();
    expect(getDb()).toBe(first);
  });

  it("does not retry a read that fails, so a dead database answers at once", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const { getDb } = await load();
    const started = Date.now();
    const { data, error } = await getDb()!.from("scores").select("id").limit(1);

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
    // The client's own retries would have waited 1, 2 and 4 seconds here.
    expect(Date.now() - started).toBeLessThan(900);
  });

  it("sends a write once and stops waiting for it after 4 seconds", async () => {
    vi.useFakeTimers();
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
        }),
    );
    const { getDb } = await load();
    let failed: boolean | null = null;
    void getDb()!
      .from("scores")
      .upsert({ nickname: "Gumshoe" })
      .then(({ error }) => {
        failed = error !== null;
      });

    await vi.advanceTimersByTimeAsync(3999);
    expect(failed).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});

describe("isSecretKey", () => {
  it("accepts the two kinds of secret key", () => {
    expect(isSecretKey("sb_secret_db_test_value")).toBe(true);
    expect(isSecretKey(jwtKey({ role: "service_role", iss: "supabase" }))).toBe(true);
  });

  it("rejects publishable and anon keys, and anything it cannot read", () => {
    const notSecret = [
      "sb_publishable_db_test_value",
      jwtKey({ role: "anon", iss: "supabase" }),
      jwtKey({ iss: "supabase" }),
      jwtKey("service_role"),
      jwtKey(null),
      "service_role",
      "a.b.c",
      "a.b",
      "",
      "SB_SECRET_shouting",
    ];
    for (const key of notSecret) expect(isSecretKey(key)).toBe(false);
  });
});
