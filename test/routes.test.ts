import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mintLedgerJson from "../content/cases/mint-ledger.json";
import vaultCoverUpJson from "../content/cases/vault-cover-up.json";
import { POST as accuseRoute } from "@/app/api/case/[id]/accuse/route";
import { POST as flagRoute } from "@/app/api/case/[id]/contradiction/route";
import { POST as hintRoute } from "@/app/api/case/[id]/hint/route";
import { POST as redactionRoute } from "@/app/api/case/[id]/redaction/route";
import { POST as revealRoute } from "@/app/api/case/[id]/reveal/route";
import { GET as caseRoute } from "@/app/api/case/[id]/route";
import { POST as searchRoute } from "@/app/api/case/[id]/search/route";
import { GET as healthRoute } from "@/app/api/health/route";
import { GET as leaderboardRoute } from "@/app/api/leaderboard/route";
import { POST as startRoute } from "@/app/api/run/start/route";
import { POST as scoreRoute } from "@/app/api/score/route";
import { GET as todayRoute } from "@/app/api/today/route";
import { buildSolution, limitSecFor, MAX_GUESSES, toPublicHint } from "@/lib/engine/game";
import { parseMarkup, summarizeMarkup } from "@/lib/engine/markup";
import { pairKey } from "@/lib/engine/normalize";
import { richTextsOf } from "@/lib/engine/public";
import { caseSchema, type CaseData } from "@/lib/engine/schema";
import type {
  AccuseResponse,
  ApiError,
  CaseBriefing,
  CaseResponse,
  ContradictionResponse,
  HintResponse,
  LeaderboardResponse,
  RedactionResponse,
  RevealResponse,
  ScoreResponse,
  SearchResponse,
  StartResponse,
  TodayResponse,
} from "@/lib/engine/types";
import { getCases, getConfig, loadCases } from "@/lib/server/content";
import { guarded } from "@/lib/server/http";

/**
 * The whole API, driven the way the browser drives it: real Request objects
 * into the route handlers, with answers read from the case files.
 */

// The real store talks to Supabase. The routes get the in-memory one, with a switch to break it.
const board = vi.hoisted(() => ({ down: false }));
vi.mock("@/lib/server/leaderboard", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/leaderboard")>();
  const memory = real.memoryStore();
  return {
    ...real,
    supabaseStore: () => {
      if (board.down) throw new Error("connection refused by db.internal.example");
      return memory;
    },
  };
});

const mint = caseSchema.parse(mintLedgerJson);
const vault = caseSchema.parse(vaultCoverUpJson);
const config = getConfig();
/** The quick case's time limit, read from the content so a config change does not break the tests. */
const MINT_LIMIT_SEC = limitSecFor(mint, config);
const MINT_LIMIT_MS = MINT_LIMIT_SEC * 1000;

/** 10:00 AM in New York on launch day. */
const T0 = Date.parse("2026-12-19T15:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DEVICE = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

beforeEach(() => {
  // Only the clock is faked, so reading request bodies still works normally.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  vi.stubEnv("SESSION_SECRET", "route-test-session-secret");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  board.down = false;
  // Nothing in these tests may reach the network.
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("The route tests are offline."));
});

afterEach(() => {
  const fetches = vi.mocked(globalThis.fetch).mock.calls.length;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  expect(fetches).toBe(0);
});

/** Pretends the database env vars are set. No request ever leaves the test. */
function configureDb(): void {
  vi.stubEnv("SUPABASE_URL", "https://route-test.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_route_test_value");
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function post(body: unknown): Request {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${path}`, { headers });
}

/** Checks the status, then returns the JSON body. */
async function read<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status);
  return (await response.json()) as T;
}

async function readError(response: Response, status: number): Promise<ApiError["error"]> {
  return (await read<ApiError>(response, status)).error;
}

async function start(tier: string): Promise<StartResponse> {
  return read<StartResponse>(await startRoute(post({ tier })));
}

/** Opens every locked file by searching its first keyword. Returns the new token. */
async function unlockAll(c: CaseData, token: string): Promise<string> {
  let current = token;
  for (const file of c.files.filter((item) => item.locked)) {
    const found = await read<SearchResponse>(
      await searchRoute(post({ token: current, query: file.unlockKeywords[0] }), ctx(c.id)),
    );
    current = found.token;
  }
  return current;
}

/** Flags every required contradiction. Returns the new token. */
async function flagRequired(c: CaseData, token: string): Promise<string> {
  let current = token;
  for (const entry of c.solution.contradictions.filter((item) => item.required)) {
    const [a, b] = entry.claims;
    const flagged = await read<ContradictionResponse>(await flagRoute(post({ token: current, a, b }), ctx(c.id)));
    expect(flagged.result).toBe("correct");
    current = flagged.token;
  }
  return current;
}

/** Plays a case to the end with no mistakes. */
async function solve(c: CaseData, token: string): Promise<AccuseResponse> {
  const ready = await flagRequired(c, await unlockAll(c, token));
  return read<AccuseResponse>(await accuseRoute(post({ token: ready, answers: c.solution.accusation }), ctx(c.id)));
}

/** Every claim id in the case, in order. */
function claimIds(c: CaseData): string[] {
  const ids = new Set<string>();
  for (const file of c.files) {
    for (const { text } of richTextsOf(file)) {
      for (const claim of summarizeMarkup(parseMarkup(text).segments).claims) ids.add(claim.id);
    }
  }
  return [...ids];
}

/** Two claims that do not contradict each other. */
function decoyPair(c: CaseData): [string, string] {
  const real = new Set(c.solution.contradictions.map((entry) => pairKey(entry.claims[0], entry.claims[1])));
  const ids = claimIds(c);
  for (const a of ids) {
    for (const b of ids) {
      if (a < b && !real.has(pairKey(a, b))) return [a, b];
    }
  }
  throw new Error(`Case "${c.id}" has no decoy pair to test with.`);
}

/** The right answers with the first one swapped for a wrong option. */
function wrongAnswers(c: CaseData): Record<string, string> {
  const first = c.accusation.questions[0];
  const wrong = first.options.find((option) => option !== c.solution.accusation[first.id]);
  if (!wrong) throw new Error(`Case "${c.id}" has no wrong option to test with.`);
  return { ...c.solution.accusation, [first.id]: wrong };
}

/** Changes one character in the middle of the signed part. */
function tamper(token: string): string {
  const at = Math.floor(token.indexOf(".") / 2);
  return token.slice(0, at) + (token[at] === "A" ? "B" : "A") + token.slice(at + 1);
}

describe("GET /api/today", () => {
  it("lists the date, the day number and one card per tier", async () => {
    const response = await todayRoute();
    const body = await read<TodayResponse>(response);

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.date).toBe("2026-12-19");
    expect(body.dayNumber).toBe(1);
    expect(body.gameName).toBe(config.gameName);
    // Midnight in New York is 05:00 UTC in winter.
    expect(body.nextResetAt).toBe(Date.parse("2026-12-20T05:00:00.000Z"));
    expect(body.leaderboard).toBe(false);
    expect(body.tiers).toEqual(
      config.tiers.map((tier) => {
        const c = [mint, vault].find((item) => item.tier === tier.id);
        return {
          id: tier.id,
          label: tier.label,
          limitSec: c ? limitSecFor(c, config) : tier.timeLimitSec,
          case: c ? { id: c.id, title: c.title, draft: c.draft } : null,
        };
      }),
    );
  });

  it("says the leaderboard is on only with a database and a real secret", async () => {
    configureDb();
    expect((await read<TodayResponse>(await todayRoute())).leaderboard).toBe(true);
    vi.stubEnv("SESSION_SECRET", "");
    expect((await read<TodayResponse>(await todayRoute())).leaderboard).toBe(false);
  });

  it("flips to the next day at midnight in New York", async () => {
    vi.setSystemTime(Date.parse("2026-12-20T05:00:00.000Z"));
    const body = await read<TodayResponse>(await todayRoute());
    expect(body.date).toBe("2026-12-20");
    expect(body.dayNumber).toBe(2);
  });
});

describe("POST /api/run/start", () => {
  it("starts a run for the quick tier and opens the unlocked files", async () => {
    const body = await start("quick");
    const open = mint.files.filter((file) => !file.locked);

    expect(body.now).toBe(T0);
    expect(body.token).toMatch(/^[\w-]+\.[\w-]+$/);
    expect(body.run).toMatchObject({
      caseId: mint.id,
      tier: "quick",
      date: "2026-12-19",
      startedAt: T0,
      limitSec: MINT_LIMIT_SEC,
      remainingSec: MINT_LIMIT_SEC,
      penaltySec: 0,
      melted: false,
      solved: false,
      canAccuse: false,
    });
    expect(body.case.id).toBe(mint.id);
    expect(body.case.files.map((file) => file.id)).toEqual(open.map((file) => file.id));
    expect(body.case.lockedCount).toBe(mint.files.length - open.length);
    expect(body.case.hints).toEqual([]);
  });

  it("never sends answers, keywords, hints or locked files", async () => {
    for (const c of [mint, vault]) {
      const text = JSON.stringify(await start(c.tier));
      expect(text).not.toContain("unlockKeywords");
      expect(text).not.toContain("solution");
      for (const file of c.files.filter((item) => item.locked)) expect(text).not.toContain(file.id);
      for (const hint of c.hints) expect(text).not.toContain(toPublicHint(hint).text);
      for (const entry of c.solution.contradictions) if (entry.note) expect(text).not.toContain(entry.note);
      if (c.solution.explanation) expect(text).not.toContain(c.solution.explanation);
    }
  });

  it("answers 404 for a tier with no case or an unknown tier", async () => {
    const empty = config.tiers.find((tier) => !getCases().some((c) => c.tier === tier.id));
    if (empty) expect((await readError(await startRoute(post({ tier: empty.id })), 404)).code).toBe("no_case");
    expect((await readError(await startRoute(post({ tier: "nope" })), 404)).code).toBe("no_case");
    // Names that every JavaScript object inherits are not tiers either.
    expect((await readError(await startRoute(post({ tier: "constructor" })), 404)).code).toBe("no_case");
  });

  it("answers 400 for a body that is not what it expects", async () => {
    expect((await readError(await startRoute(post("not json")), 400)).code).toBe("bad_request");
    expect((await readError(await startRoute(post(["quick"])), 400)).code).toBe("bad_request");
    expect((await readError(await startRoute(post({ tier: 5 })), 400)).code).toBe("bad_request");
    expect((await readError(await startRoute(post({ tier: "quick", pad: "x".repeat(20_000) })), 400)).code).toBe(
      "bad_request",
    );
  });
});

describe("GET /api/case/[id]", () => {
  it("gives only the briefing when there is no token", async () => {
    const response = await caseRoute(get(`/api/case/${mint.id}`), ctx(mint.id));
    const body = await read<CaseBriefing>(response);

    expect(body).toEqual({
      id: mint.id,
      title: mint.title,
      tier: mint.tier,
      draft: mint.draft,
      briefing: mint.briefing,
      limitSec: MINT_LIMIT_SEC,
      fileCount: mint.files.length,
    });
    // No evidence before the clock starts: not one file id or title.
    const text = JSON.stringify(body);
    for (const file of mint.files) {
      expect(text).not.toContain(file.id);
      expect(text).not.toContain(file.title);
    }
  });

  it("answers 404 for a case that does not exist", async () => {
    const response = await caseRoute(get("/api/case/no-such-case"), ctx("no-such-case"));
    expect((await readError(response, 404)).code).toBe("unknown_case");
  });

  it("resumes a run from the token header", async () => {
    const started = await start("quick");
    const unlocked = await unlockAll(mint, started.token);
    vi.setSystemTime(T0 + MINUTE);

    const response = await caseRoute(get(`/api/case/${mint.id}`, { "x-run-token": unlocked }), ctx(mint.id));
    const body = await read<CaseResponse>(response);

    expect(body.now).toBe(T0 + MINUTE);
    expect(body.run.startedAt).toBe(T0);
    expect(body.run.remainingSec).toBe(MINT_LIMIT_SEC - 60);
    expect(body.case.files.map((file) => file.id)).toEqual(mint.files.map((file) => file.id));
    expect(body.case.lockedCount).toBe(0);
  });

  it("answers 401 for a token that is present but bad", async () => {
    const started = await start("quick");
    for (const token of [tamper(started.token), "", "garbage"]) {
      const response = await caseRoute(get(`/api/case/${mint.id}`, { "x-run-token": token }), ctx(mint.id));
      expect((await readError(response, 401)).code).toBe("bad_token");
    }
  });
});

describe("POST /api/case/[id]/search", () => {
  it("opens the sealed ledger for PB07, PB-07, pb 07 and pb_07, and not for PB-06", async () => {
    for (const query of ["PB07", "PB-07", "pb07", "pb 07", "pb_07"]) {
      const started = await start("quick");
      const hit = await read<SearchResponse>(await searchRoute(post({ token: started.token, query }), ctx(mint.id)));
      expect(hit.unlocked.map((file) => file.id)).toEqual(["LOG_LEDGER_05"]);
      expect(hit.run.penaltySec).toBe(0);
    }
    for (const query of ["PB-06", "pb06", "PB-08", "PB7", "leger"]) {
      const started = await start("quick");
      const miss = await read<SearchResponse>(await searchRoute(post({ token: started.token, query }), ctx(mint.id)));
      expect(miss.unlocked).toEqual([]);
      expect(miss.run.penaltySec).toBe(0);
    }
  });

  it("unlocks a file on an exact keyword and sends it back", async () => {
    const started = await start("quick");
    const locked = mint.files.filter((file) => file.locked);
    const target = locked[0];

    const miss = await read<SearchResponse>(
      await searchRoute(post({ token: started.token, query: "gumdrop heist" }), ctx(mint.id)),
    );
    expect(miss.unlocked).toEqual([]);
    expect(miss.lockedCount).toBe(locked.length);

    // Case, spaces and underscores do not matter.
    const query = `  ${target.unlockKeywords[0].toLowerCase().replace(/ /g, "_")} `;
    const hit = await read<SearchResponse>(await searchRoute(post({ token: miss.token, query }), ctx(mint.id)));
    expect(hit.unlocked.map((file) => file.id)).toContain(target.id);
    expect(hit.lockedCount).toBe(locked.length - hit.unlocked.length);
    expect(hit.run.progress.files.open).toBe(mint.files.length - hit.lockedCount);
    expect(JSON.stringify(hit)).not.toContain("unlockKeywords");

    const again = await read<SearchResponse>(await searchRoute(post({ token: hit.token, query }), ctx(mint.id)));
    expect(again.unlocked).toEqual([]);
  });

  it("answers 400 for a query over 100 characters or of the wrong type", async () => {
    const { token } = await start("quick");
    const long = await searchRoute(post({ token, query: "x".repeat(101) }), ctx(mint.id));
    expect((await readError(long, 400)).code).toBe("bad_request");
    const missing = await searchRoute(post({ token }), ctx(mint.id));
    expect((await readError(missing, 400)).code).toBe("bad_request");
    const edge = await searchRoute(post({ token, query: "x".repeat(100) }), ctx(mint.id));
    expect(edge.status).toBe(200);
  });
});

describe("POST /api/case/[id]/redaction", () => {
  const redactionId = Object.keys(mint.solution.redactions)[0];
  const answer = mint.solution.redactions[redactionId][0];

  it("charges a wrong guess, then reveals the text on a right one", async () => {
    const token = await unlockAll(mint, (await start("quick")).token);

    const wrong = await read<RedactionResponse>(
      await redactionRoute(post({ token, redactionId, guess: "Nobody At All" }), ctx(mint.id)),
    );
    expect(wrong.result).toBe("wrong");
    expect(wrong.reveal).toBeUndefined();
    expect(wrong.addedPenaltySec).toBe(config.penalties.redaction);
    expect(wrong.run.penaltySec).toBe(config.penalties.redaction);
    expect(wrong.run.guesses).toBe("W");
    expect(JSON.stringify(wrong)).not.toContain(answer);

    // Case and stray spaces do not matter.
    const guess = `  ${answer.toUpperCase()} `;
    const right = await read<RedactionResponse>(
      await redactionRoute(post({ token: wrong.token, redactionId, guess }), ctx(mint.id)),
    );
    expect(right.result).toBe("correct");
    expect(right.redactionId).toBe(redactionId);
    expect(right.reveal).toBe(answer);
    expect(right.addedPenaltySec).toBe(0);
    expect(right.run.redactions).toEqual([redactionId]);
    expect(right.run.guesses).toBe("WR");

    const again = await read<RedactionResponse>(
      await redactionRoute(post({ token: right.token, redactionId, guess: "anything" }), ctx(mint.id)),
    );
    expect(again.result).toBe("already");
    expect(again.reveal).toBe(answer);
    expect(again.run.penaltySec).toBe(config.penalties.redaction);
  });

  it("does not score a blank guess, a bad type or an unknown bar", async () => {
    const token = await unlockAll(mint, (await start("quick")).token);
    const blank = await redactionRoute(post({ token, redactionId, guess: "   " }), ctx(mint.id));
    expect((await readError(blank, 400)).code).toBe("bad_request");
    const typed = await redactionRoute(post({ token, redactionId: 7, guess: answer }), ctx(mint.id));
    expect((await readError(typed, 400)).code).toBe("bad_request");
    const unknown = await redactionRoute(post({ token, redactionId: "r999", guess: answer }), ctx(mint.id));
    expect((await readError(unknown, 400)).code).toBe("unknown_redaction");
  });
});

describe("POST /api/case/[id]/contradiction", () => {
  it("charges a wrong pair, then records the right one", async () => {
    const token = await unlockAll(mint, (await start("quick")).token);
    const [x, y] = decoyPair(mint);
    const [a, b] = mint.solution.contradictions[0].claims;

    const wrong = await read<ContradictionResponse>(await flagRoute(post({ token, a: x, b: y }), ctx(mint.id)));
    expect(wrong.result).toBe("wrong");
    expect(wrong).not.toHaveProperty("required");
    expect(wrong.addedPenaltySec).toBe(config.penalties.contradiction);
    expect(wrong.run.contradictions).toEqual([]);

    // The order the player picks the two statements in does not matter.
    const right = await read<ContradictionResponse>(
      await flagRoute(post({ token: wrong.token, a: b, b: a }), ctx(mint.id)),
    );
    expect(right.result).toBe("correct");
    expect(right.required).toBe(mint.solution.contradictions[0].required);
    expect(pairKey(...right.claims)).toBe(pairKey(a, b));
    expect(right.addedPenaltySec).toBe(0);
    expect(right.run.penaltySec).toBe(config.penalties.contradiction);
    expect(right.run.contradictions).toHaveLength(1);
    expect(right.run.guesses).toBe("WR");
  });

  const optionalPair = vault.solution.contradictions.find((entry) => !entry.required);
  const requiredPair = vault.solution.contradictions.find((entry) => entry.required);

  // Skipped only if the chewy case stops having one pair of each kind.
  it.runIf(optionalPair && requiredPair)("says when a right pair is optional, and leaves the count alone", async () => {
    const flag = async (token: string, claims: readonly [string, string] | undefined) =>
      read<ContradictionResponse>(await flagRoute(post({ token, a: claims?.[0], b: claims?.[1] }), ctx(vault.id)));
    const token = await unlockAll(vault, (await start("chewy")).token);

    const extra = await flag(token, optionalPair?.claims);
    expect(extra).toMatchObject({ result: "correct", required: false, addedPenaltySec: 0 });
    // The pair is on record, but it does not count toward opening the accusation.
    expect(extra.run.contradictions).toHaveLength(1);
    expect(extra.run.progress.contradictions.found).toBe(0);
    expect(extra.run.canAccuse).toBe(false);

    const needed = await flag(extra.token, requiredPair?.claims);
    expect(needed).toMatchObject({ result: "correct", required: true });
    expect(needed.run.progress.contradictions.found).toBe(1);

    const again = await flag(needed.token, optionalPair?.claims);
    expect(again).toMatchObject({ result: "already", required: false, addedPenaltySec: 0 });
  });

  it("answers 400 for bad input", async () => {
    const { token } = await start("quick");
    const [a] = mint.solution.contradictions[0].claims;
    expect((await readError(await flagRoute(post({ token, a }), ctx(mint.id)), 400)).code).toBe("bad_request");
    expect((await readError(await flagRoute(post({ token, a, b: a }), ctx(mint.id)), 400)).code).toBe("same_claim");
    expect((await readError(await flagRoute(post({ token, a, b: "c999" }), ctx(mint.id)), 400)).code).toBe(
      "unknown_claim",
    );
  });
});

describe("POST /api/case/[id]/accuse", () => {
  it("is refused with 409 until every required contradiction is flagged", async () => {
    const { token } = await start("quick");
    const response = await accuseRoute(post({ token, answers: mint.solution.accusation }), ctx(mint.id));
    expect((await readError(response, 409)).code).toBe("locked");
  });

  it("charges a wrong accusation without saying which answer was off", async () => {
    const token = await flagRequired(mint, await unlockAll(mint, (await start("quick")).token));
    const body = await read<AccuseResponse>(
      await accuseRoute(post({ token, answers: wrongAnswers(mint) }), ctx(mint.id)),
    );

    expect(Object.keys(body).sort()).toEqual(["addedPenaltySec", "now", "result", "run", "token"]);
    expect(body.result).toBe("wrong");
    expect(body.addedPenaltySec).toBe(config.penalties.accusation);
    expect(body.run.solved).toBe(false);
  });

  it("answers 400 for answers of the wrong shape", async () => {
    const token = await flagRequired(mint, await unlockAll(mint, (await start("quick")).token));
    for (const answers of [undefined, "Chef Mint", ["Chef Mint"], { who: 1 }]) {
      const response = await accuseRoute(post({ token, answers }), ctx(mint.id));
      expect((await readError(response, 400)).code).toBe("bad_request");
    }
    const partial = await accuseRoute(post({ token, answers: {} }), ctx(mint.id));
    expect((await readError(partial, 400)).code).toBe("invalid_answers");
  });

  it("solves both cases from start to finish and returns the summary", async () => {
    for (const c of [mint, vault]) {
      vi.setSystemTime(T0);
      const started = await start(c.tier);
      vi.setSystemTime(T0 + 90_000);
      const body = await solve(c, started.token);

      expect(body.result).toBe("correct");
      expect(body.run).toMatchObject({
        solved: true,
        solvedAt: T0 + 90_000,
        elapsedMs: 90_000,
        finalMs: 90_000,
        ranked: true,
        melted: false,
      });
      const tier = config.tiers.find((entry) => entry.id === c.tier);
      expect(body.summary).toMatchObject({ elapsedMs: 90_000, penaltySec: 0, finalMs: 90_000, ranked: true });
      expect(body.summary?.shareText).toContain(`${config.gameName} #1`);
      expect(body.summary?.shareText).toContain(`${tier?.label}: solved in 1:30`);

      // A closed case takes no more guesses, and the clock stays stopped.
      vi.setSystemTime(T0 + 5 * MINUTE);
      const late = await accuseRoute(post({ token: body.token, answers: c.solution.accusation }), ctx(c.id));
      expect((await readError(late, 409)).code).toBe("solved");
      const resumed = await read<CaseResponse>(
        await caseRoute(get(`/api/case/${c.id}`, { "x-run-token": body.token }), ctx(c.id)),
      );
      expect(resumed.run.solved).toBe(true);
      expect(resumed.run.finalMs).toBe(90_000);
    }
  });

  it("counts penalties in the final time and keeps the start day in the share text", async () => {
    // Started one minute before midnight in New York, solved one minute after.
    const lateStart = Date.parse("2026-12-20T04:59:00.000Z");
    vi.setSystemTime(lateStart);
    const started = await start("quick");
    const hinted = await read<HintResponse>(await hintRoute(post({ token: started.token }), ctx(mint.id)));
    vi.setSystemTime(lateStart + 2 * MINUTE);
    const body = await solve(mint, hinted.token);

    expect(body.summary).toMatchObject({
      elapsedMs: 2 * MINUTE,
      penaltySec: config.penalties.hint,
      finalMs: 2 * MINUTE + config.penalties.hint * 1000,
      ranked: true,
    });
    expect(body.summary?.shareText).toContain("#1");
  });
});

describe("POST /api/case/[id]/hint", () => {
  it("reveals hints one at a time, each for a penalty, until none are left", async () => {
    let token = (await start("quick")).token;
    for (let used = 1; used <= mint.hints.length; used += 1) {
      const body = await read<HintResponse>(await hintRoute(post({ token }), ctx(mint.id)));
      expect(body.hints).toEqual(mint.hints.slice(0, used).map(toPublicHint));
      expect(body.addedPenaltySec).toBe(config.penalties.hint);
      expect(body.run.hintsUsed).toBe(used);
      expect(body.run.penaltySec).toBe(used * config.penalties.hint);
      token = body.token;
    }
    expect((await readError(await hintRoute(post({ token }), ctx(mint.id)), 409)).code).toBe("no_hints");
  });
});

describe("POST /api/case/[id]/reveal", () => {
  it("is refused before the case is solved and allowed after", async () => {
    const started = await start("quick");
    const early = await revealRoute(post({ token: started.token }), ctx(mint.id));
    expect((await readError(early, 409)).code).toBe("not_yet");

    const solved = await solve(mint, started.token);
    const body = await read<RevealResponse>(await revealRoute(post({ token: solved.token }), ctx(mint.id)));
    expect(body.solution).toEqual(buildSolution(mint));
    expect(body.token).toBe(solved.token);
    expect(body.run.solved).toBe(true);
  });

  it("is allowed once the clock has melted", async () => {
    const { token } = await start("quick");
    vi.setSystemTime(T0 + MINT_LIMIT_MS - 1);
    expect((await revealRoute(post({ token }), ctx(mint.id))).status).toBe(409);

    vi.setSystemTime(T0 + MINT_LIMIT_MS);
    const body = await read<RevealResponse>(await revealRoute(post({ token }), ctx(mint.id)));
    expect(body.run.melted).toBe(true);
    expect(body.run.solved).toBe(false);
    expect(body.token).toBe(token);
    expect(body.solution.accusation).toEqual(mint.solution.accusation);
  });
});

describe("run tokens", () => {
  const [a, b] = mint.solution.contradictions[0].claims;
  /** One call to every route that takes a token in the body. */
  const calls = (token: unknown, id: string): Promise<Response>[] => [
    searchRoute(post({ token, query: "ledger" }), ctx(id)),
    redactionRoute(post({ token, redactionId: "r1", guess: "Chef Mint" }), ctx(id)),
    flagRoute(post({ token, a, b }), ctx(id)),
    accuseRoute(post({ token, answers: mint.solution.accusation }), ctx(id)),
    hintRoute(post({ token }), ctx(id)),
    revealRoute(post({ token }), ctx(id)),
  ];

  it("answers 401 for a tampered, missing or made-up token", async () => {
    const { token } = await start("quick");
    for (const bad of [tamper(token), `${token}x`, undefined, 42, "a.b"]) {
      for (const response of await Promise.all(calls(bad, mint.id))) {
        expect((await readError(response, 401)).code).toBe("bad_token");
      }
    }
  });

  it("answers 401 for a token signed with another secret", async () => {
    const { token } = await start("quick");
    vi.stubEnv("SESSION_SECRET", "a-different-secret");
    const response = await hintRoute(post({ token }), ctx(mint.id));
    expect((await readError(response, 401)).code).toBe("bad_token");
  });

  it("answers 400 when a token for one case is used on another case", async () => {
    const { token } = await start("quick");
    for (const response of await Promise.all(calls(token, vault.id))) {
      expect((await readError(response, 400)).code).toBe("wrong_case");
    }
    const resume = await caseRoute(get(`/api/case/${vault.id}`, { "x-run-token": token }), ctx(vault.id));
    expect((await readError(resume, 400)).code).toBe("wrong_case");
  });

  it("answers 400 for a body that is not JSON", async () => {
    const response = await hintRoute(post("{ token: "), ctx(mint.id));
    expect((await readError(response, 400)).code).toBe("bad_request");
  });

  it("stays good after more scored guesses than a token keeps letters for", async () => {
    let token = await unlockAll(mint, (await start("quick")).token);
    const [x, y] = decoyPair(mint);
    for (let miss = 0; miss < MAX_GUESSES + 2; miss += 1) {
      const body = await read<ContradictionResponse>(await flagRoute(post({ token, a: x, b: y }), ctx(mint.id)));
      token = body.token;
    }

    // The token from the last guess still opens the run, with every penalty counted.
    const resumed = await read<CaseResponse>(
      await caseRoute(get(`/api/case/${mint.id}`, { "x-run-token": token }), ctx(mint.id)),
    );
    expect(resumed.run.guesses).toBe("W".repeat(MAX_GUESSES));
    expect(resumed.run.penaltySec).toBe((MAX_GUESSES + 2) * config.penalties.contradiction);
    const revealed = await revealRoute(post({ token }), ctx(mint.id));
    expect(revealed.status).toBe(200);
  });
});

describe("POST /api/score", () => {
  async function solvedToken(): Promise<string> {
    const started = await start("quick");
    vi.setSystemTime(Date.now() + MINUTE);
    return (await solve(mint, started.token)).token;
  }

  const submit = (token: unknown, nickname: unknown = "Gumshoe", deviceId: unknown = DEVICE) =>
    scoreRoute(post({ token, nickname, deviceId }));

  it("answers 503 when the database is not configured", async () => {
    const token = await solvedToken();
    expect((await readError(await submit(token), 503)).code).toBe("leaderboard_off");
  });

  it("answers 503 when there is no real session secret", async () => {
    configureDb();
    const token = await solvedToken();
    vi.stubEnv("SESSION_SECRET", "");
    expect((await readError(await submit(token), 503)).code).toBe("leaderboard_off");
  });

  it("saves a solved run and shows it on the leaderboard", async () => {
    configureDb();
    const token = await solvedToken();

    const saved = await read<ScoreResponse>(await submit(token, "  Gum   Shoe "));
    expect(saved).toEqual({
      ok: true,
      improved: true,
      entry: {
        rank: 1,
        nickname: "Gum Shoe",
        finalMs: MINUTE,
        elapsedMs: MINUTE,
        penaltySec: 0,
        badge: config.rankBadges[0].label,
        you: true,
      },
    });

    // Sending the same run twice changes nothing.
    const repeat = await read<ScoreResponse>(await submit(token));
    expect(repeat.improved).toBe(false);
    expect(repeat.entry.nickname).toBe("Gum Shoe");

    const mine = await read<LeaderboardResponse>(
      await leaderboardRoute(get(`/api/leaderboard?tier=quick&deviceId=${DEVICE}`)),
    );
    expect(mine).toMatchObject({ date: "2026-12-19", tier: "quick", configured: true, total: 1 });
    expect(mine.entries).toEqual([saved.entry]);
    expect(mine.you).toEqual(saved.entry);

    const stranger = await leaderboardRoute(get("/api/leaderboard?date=2026-12-19&tier=quick&deviceId=nope"));
    const text = await stranger.text();
    expect(text).not.toContain(DEVICE);
    const seen = JSON.parse(text) as LeaderboardResponse;
    expect(seen.you).toBeNull();
    expect(seen.entries[0].you).toBeUndefined();

    const otherTier = await read<LeaderboardResponse>(await leaderboardRoute(get("/api/leaderboard?tier=chewy")));
    expect(otherTier.entries).toEqual([]);
  });

  it("checks the token, the run, the date, the nickname and the device, in that order", async () => {
    configureDb();
    const open = await start("quick");
    const solved = await solvedToken();

    expect((await readError(await scoreRoute(post("nope")), 400)).code).toBe("bad_request");
    expect((await readError(await submit(tamper(solved), "!", "x"), 401)).code).toBe("bad_token");
    expect((await readError(await submit(open.token, "!", "x"), 409)).code).toBe("not_ranked");

    const nickname = await readError(await submit(solved, "!", "x"), 400);
    expect(nickname.code).toBe("bad_nickname");
    expect(nickname.message).toMatch(/2 to 16/);
    expect((await readError(await submit(solved, "Gumshoe", "x"), 400)).code).toBe("bad_device");
    expect((await readError(await submit(solved, "Gumshoe", null), 400)).code).toBe("bad_device");

    // Yesterday's run still counts. The day before does not.
    vi.setSystemTime(T0 + 2 * DAY);
    expect((await readError(await submit(solved, "!", "x"), 409)).code).toBe("too_old");
    vi.setSystemTime(T0 + DAY);
    expect((await readError(await submit(solved, "!", "x"), 400)).code).toBe("bad_nickname");
  });

  it("keeps a rude nickname off the board, also when it is glued to another word", async () => {
    configureDb();
    const token = await solvedToken();
    const device = "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b";

    for (const nickname of ["fuckthis", "FUCKTHIS", "shitface", "xXdickheadXx", "f u c k off", "sluts"]) {
      const error = await readError(await submit(token, nickname, device), 400);
      expect(error).toEqual({ code: "bad_nickname", message: "Pick a different name." });
    }
    const board = await read<LeaderboardResponse>(
      await leaderboardRoute(get(`/api/leaderboard?tier=quick&deviceId=${device}`)),
    );
    expect(board.you).toBeNull();

    // A real name that only happens to hold one of those words still gets on.
    const saved = await read<ScoreResponse>(await submit(token, "Matsushita", device));
    expect(saved.entry.nickname).toBe("Matsushita");
  });

  it("refuses a run that was solved after the melt", async () => {
    configureDb();
    const started = await start("quick");
    vi.setSystemTime(T0 + MINT_LIMIT_MS + 1000);
    const solved = await solve(mint, started.token);
    expect(solved.run.ranked).toBe(false);
    expect(solved.summary?.shareText).toContain("solved after the melt");

    const error = await readError(await submit(solved.token), 409);
    expect(error.code).toBe("not_ranked");
  });

  it("answers 503 with a generic message when the database fails", async () => {
    configureDb();
    const token = await solvedToken();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    board.down = true;

    const response = await submit(token, "Gumshoe", "9c1b7e2a-5d3f-4a8b-9e6c-0f1a2b3c4d5e");
    const text = await response.text();
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({
      error: { code: "leaderboard_down", message: "The leaderboard is not answering. Try again in a moment." },
    });
    expect(text).not.toContain("db.internal");

    // The log gets the short error message and nothing from the request.
    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0][0]);
    expect(line).toContain("score");
    expect(line).not.toContain(token);
    expect(line).not.toContain("sb_secret");
  });
});

describe("GET /api/leaderboard", () => {
  it("says configured false, with no entries, when there is no database", async () => {
    const body = await read<LeaderboardResponse>(await leaderboardRoute(get("/api/leaderboard?tier=quick")));
    expect(body).toEqual({ date: "2026-12-19", tier: "quick", configured: false, entries: [], you: null, total: 0 });
  });

  it("answers 400 for a bad date or tier", async () => {
    const bad = [
      "",
      "?tier=",
      "?tier=nope",
      "?tier=constructor",
      "?tier=quick&date=12/19/2026",
      "?tier=quick&date=2026-02-31",
    ];
    for (const query of bad) {
      const response = await leaderboardRoute(get(`/api/leaderboard${query}`));
      expect((await readError(response, 400)).code).toBe("bad_request");
    }
  });

  it("answers 503 when the database fails", async () => {
    configureDb();
    vi.spyOn(console, "error").mockImplementation(() => {});
    board.down = true;
    const response = await leaderboardRoute(get("/api/leaderboard?tier=quick"));
    const text = await response.text();
    expect(response.status).toBe(503);
    expect((JSON.parse(text) as ApiError).error.code).toBe("leaderboard_down");
    expect(text).not.toContain("db.internal");
  });
});

describe("GET /api/health", () => {
  it("reports the setup and the case count without showing values", async () => {
    const body = await read<Record<string, unknown>>(await healthRoute());
    expect(body).toEqual({
      ok: true,
      db: { configured: false, reachable: null, secretKey: null },
      sessionSecret: true,
      cases: getCases().length,
    });
  });
});

describe("guarded", () => {
  it("turns an unexpected error into a plain 500 and logs only the message", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = guarded("test", (): Response => {
      throw new Error(`boom ${"x".repeat(500)}`);
    });

    const response = await handler();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await read<ApiError>(response, 500)).toEqual({
      error: { code: "server_error", message: "Something went wrong." },
    });
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]).toHaveLength(1);
    expect(String(logged.mock.calls[0][0]).length).toBeLessThan(250);
  });

  it("copes with a thrown value that is not an Error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = guarded("test", async (): Promise<Response> => {
      throw "a secret-looking string";
    });
    expect((await handler()).status).toBe(500);
    expect(String(logged.mock.calls[0][0])).not.toContain("secret-looking");
  });
});

describe("loadCases", () => {
  it("skips a broken case, an unknown tier and a repeated id, with one log line each", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...mintLedgerJson, id: "broken-case", files: [] };
    const lost = { ...mintLedgerJson, id: "lost-case", tier: "jawbreaker" };
    const twin = { ...vaultCoverUpJson, id: mint.id };

    const loaded = loadCases([mintLedgerJson, broken, "not a case", lost, twin, vaultCoverUpJson], config);

    expect(loaded.map((c) => c.id)).toEqual([mint.id, vault.id]);
    expect(loaded[0].title).toBe(mint.title);
    const lines = logged.mock.calls.map((call) => String(call[0]));
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('case "broken-case"');
    expect(lines[1]).toContain("case number 3");
    expect(lines[2]).toContain('case "lost-case"');
    expect(lines[3]).toContain(`case "${mint.id}"`);
  });
});
