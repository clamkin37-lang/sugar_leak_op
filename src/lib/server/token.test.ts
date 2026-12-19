import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_GUESSES } from "@/lib/engine/game";
import type { RunState } from "@/lib/engine/types";
import { runStateSchema, signRun, verifyRun } from "./token";

const SECRET = "test-secret-one";

const state: RunState = {
  v: 1,
  caseId: "mint-ledger",
  tier: "quick",
  date: "2026-12-19",
  startedAt: 1_797_700_000_000,
  penaltySec: 45,
  unlocked: ["LAB_SUPPLY_LOG"],
  redactions: ["r1"],
  contradictions: ["c1|c2"],
  hints: 1,
  guesses: "RWR",
  solvedAt: null,
};

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

/** Signs any payload with a valid signature, to test the checks that come after it. */
function forge(value: unknown, secret = SECRET): string {
  const payload = encode(value);
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

/** Swaps one character for a different one from the base64url alphabet. */
function flip(text: string, at: number): string {
  const swap = text[at] === "A" ? "B" : "A";
  return text.slice(0, at) + swap + text.slice(at + 1);
}

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signRun and verifyRun", () => {
  it("round trips a run", () => {
    expect(verifyRun(signRun(state))).toEqual(state);
  });

  it("round trips a solved run", () => {
    const solved: RunState = { ...state, solvedAt: state.startedAt + 123_456, guesses: "RWRR" };
    expect(verifyRun(signRun(solved))).toEqual(solved);
  });

  it("round trips a fresh run with nothing found yet", () => {
    const fresh: RunState = {
      ...state,
      penaltySec: 0,
      unlocked: [],
      redactions: [],
      contradictions: [],
      hints: 0,
      guesses: "",
    };
    expect(verifyRun(signRun(fresh))).toEqual(fresh);
  });

  it("makes a token of two base64url parts", () => {
    const token = signRun(state);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const payload = token.split(".")[0];
    expect(JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))).toEqual(state);
  });

  it("signs the same state the same way every time", () => {
    expect(signRun(state)).toBe(signRun({ ...state }));
  });

  it("matches a forged token made the documented way", () => {
    expect(signRun(state)).toBe(forge(state));
  });
});

describe("tampering", () => {
  it("rejects a swapped payload", () => {
    const signature = signRun(state).split(".")[1];
    const cheat = encode({ ...state, penaltySec: 0 });
    expect(verifyRun(`${cheat}.${signature}`)).toBeNull();
  });

  it("rejects any single changed payload character", () => {
    const token = signRun(state);
    const dot = token.indexOf(".");
    for (let at = 0; at < dot; at += 7) {
      expect(verifyRun(flip(token, at))).toBeNull();
    }
  });

  it("rejects a changed signature", () => {
    const token = signRun(state);
    const dot = token.indexOf(".");
    expect(verifyRun(flip(token, dot + 1))).toBeNull();
    expect(verifyRun(flip(token, token.length - 1))).toBeNull();
  });

  it("rejects a cut or padded signature", () => {
    const token = signRun(state);
    expect(verifyRun(token.slice(0, -1))).toBeNull();
    expect(verifyRun(`${token}A`)).toBeNull();
    expect(verifyRun(`${token}=`)).toBeNull();
    expect(verifyRun(token.slice(0, token.indexOf(".") + 1))).toBeNull();
  });

  it("rejects the signature of a different run", () => {
    const other = signRun({ ...state, caseId: "vault-cover-up" });
    const payload = signRun(state).split(".")[0];
    expect(verifyRun(`${payload}.${other.split(".")[1]}`)).toBeNull();
  });

  it("rejects a token signed with a different secret", () => {
    const token = signRun(state);
    vi.stubEnv("SESSION_SECRET", "test-secret-two");
    expect(verifyRun(token)).toBeNull();
    expect(verifyRun(forge(state, SECRET))).toBeNull();
    expect(verifyRun(forge(state, "test-secret-two"))).toEqual(state);
  });

  it("falls back to the dev secret when none is set, and keeps the two apart", () => {
    const real = signRun(state);
    vi.stubEnv("SESSION_SECRET", "");
    expect(verifyRun(real)).toBeNull();
    const dev = signRun(state);
    expect(verifyRun(dev)).toEqual(state);
    vi.stubEnv("SESSION_SECRET", SECRET);
    expect(verifyRun(dev)).toBeNull();
  });
});

describe("garbage input", () => {
  it("returns null and never throws", () => {
    const junk: unknown[] = [
      undefined,
      null,
      "",
      ".",
      "..",
      "abc",
      "abc.def",
      "a.b.c",
      ".abc",
      "abc.",
      "not a token at all",
      "💥.💥",
      42,
      true,
      {},
      [],
      ["a.b"],
      { token: "a.b" },
      Symbol("x"),
      () => "a.b",
      `${signRun(state)}.extra`,
      ` ${signRun(state)}`,
      `${signRun(state)}\n`,
    ];
    for (const value of junk) {
      expect(() => verifyRun(value)).not.toThrow();
      expect(verifyRun(value)).toBeNull();
    }
  });

  it("rejects a token longer than 8000 characters, even a signed one", () => {
    const fat: RunState = {
      ...state,
      unlocked: Array.from({ length: 200 }, (_, i) => `FILE_${String(i).padStart(40, "0")}`),
    };
    const token = signRun(fat);
    expect(token.length).toBeGreaterThan(8000);
    expect(verifyRun(token)).toBeNull();
    expect(verifyRun("A".repeat(8001))).toBeNull();
  });

  it("rejects a signed payload that is not JSON", () => {
    const payload = Buffer.from("not json", "utf8").toString("base64url");
    const signature = createHmac("sha256", SECRET).update(payload).digest("base64url");
    expect(verifyRun(`${payload}.${signature}`)).toBeNull();
  });
});

describe("state shape, checked even when the signature is good", () => {
  const bad: [string, unknown][] = [
    ["null", null],
    ["a string", "hello"],
    ["an array", [state]],
    ["an empty object", {}],
    ["a missing field", { ...state, guesses: undefined }],
    ["an extra field", { ...state, admin: true }],
    ["the wrong version", { ...state, v: 2 }],
    ["a text version", { ...state, v: "1" }],
    ["an empty case id", { ...state, caseId: "" }],
    ["a numeric case id", { ...state, caseId: 7 }],
    ["an empty tier", { ...state, tier: "" }],
    ["a date in the wrong format", { ...state, date: "12/19/2026" }],
    ["a date with a time", { ...state, date: "2026-12-19T00:00:00Z" }],
    ["a negative start", { ...state, startedAt: -1 }],
    ["a fractional start", { ...state, startedAt: 1.5 }],
    ["a text start", { ...state, startedAt: "1797700000000" }],
    ["a start beyond any date", { ...state, startedAt: 9e15 }],
    ["a missing solvedAt", { ...state, solvedAt: undefined }],
    ["a fractional solvedAt", { ...state, solvedAt: 1.5 }],
    ["a negative solvedAt", { ...state, solvedAt: -5 }],
    ["a negative penalty", { ...state, penaltySec: -15 }],
    ["a fractional penalty", { ...state, penaltySec: 0.5 }],
    ["too many hints", { ...state, hints: 4 }],
    ["negative hints", { ...state, hints: -1 }],
    ["fractional hints", { ...state, hints: 1.5 }],
    ["odd guess letters", { ...state, guesses: "RWX" }],
    ["lowercase guess letters", { ...state, guesses: "rw" }],
    ["too many guesses", { ...state, guesses: "R".repeat(MAX_GUESSES + 1) }],
    ["a list that is not a list", { ...state, unlocked: "LAB_SUPPLY_LOG" }],
    ["a list with a number in it", { ...state, redactions: [1] }],
    ["a list with an empty id", { ...state, contradictions: [""] }],
    ["a list over 200 entries", { ...state, redactions: Array.from({ length: 201 }, (_, i) => `r${i}`) }],
  ];

  for (const [name, value] of bad) {
    it(`rejects ${name}`, () => {
      expect(verifyRun(forge(value))).toBeNull();
    });
  }

  it("accepts the limits themselves", () => {
    const edge: RunState = {
      ...state,
      startedAt: 0,
      solvedAt: 0,
      penaltySec: 0,
      hints: 3,
      // As many letters as the engine will ever write.
      guesses: "W".repeat(MAX_GUESSES),
      redactions: Array.from({ length: 200 }, (_, i) => `r${i}`),
    };
    expect(verifyRun(forge(edge))).toEqual(edge);
  });

  it("exports a schema that agrees with the RunState type", () => {
    const parsed: RunState = runStateSchema.parse(state);
    expect(parsed).toEqual(state);
  });
});
