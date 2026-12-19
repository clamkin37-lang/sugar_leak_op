import { describe, it, expect } from "vitest";
import type { z } from "zod";
import {
  applyAccusation,
  applyContradiction,
  applyHint,
  applyRedaction,
  applySearch,
  buildBriefing,
  buildPublicCase,
  buildSolution,
  canReveal,
  limitSecFor,
  MAX_GUESSES,
  newRun,
  openFiles,
  revealedRedactions,
  viewRun,
} from "./game";
import { caseSchema, configSchema } from "./schema";
import type { CaseData } from "./schema";
import type { RunState } from "./types";

const T0 = 1_800_000_000_000;
const SEC = 1000;
const DATE = "2026-12-19";

const config = configSchema.parse({
  gameName: "Operation Sugar Leak",
  launchDate: "2026-12-19",
  tiers: [
    { id: "quick", label: "Quick to Melt", timeLimitSec: 300 },
    { id: "chewy", label: "Chewy", timeLimitSec: 600 },
  ],
  penalties: { redaction: 15, contradiction: 30, accusation: 60, hint: 30 },
  rankBadges: [{ maxRank: null, label: "Detective" }],
  hintTraces: ["Sticky fingerprint"],
  share: { right: "R", wrong: "W" },
});

type CaseInput = z.input<typeof caseSchema>;

const baseCase: CaseInput = {
  id: "mint-test",
  title: "The Test Ledger",
  tier: "quick",
  briefing: "Someone raided the fridge.",
  files: [
    {
      id: "CHAT_BREAKROOM_02",
      type: "chat",
      title: "Breakroom chat",
      timestamp: "1:05 PM",
      channel: "#breakroom",
      messages: [
        { author: "Chef Mint", time: "1:05 PM", text: "{{c1|I stayed in the [[lobby]] until [[3:00 PM]]}}" },
        { author: "Nougat", time: "1:06 PM", text: "Ask [REDACTED:r1] about [[PROJECT JAWBREAKER]]." },
      ],
    },
    {
      id: "CCTV_HALL_01",
      type: "cctv",
      title: "Hall camera",
      timestamp: "2:18 PM",
      camera: "CAM 01",
      image: "/evidence/cctv-hall-01.jpg",
      caption: "{{c2|[[Chef Mint]] leaves the breakroom at [[2:18 PM]]}} holding a spatula.",
    },
    {
      id: "MEMO_FRIDGE_03",
      type: "memo",
      title: "Fridge memo",
      timestamp: "2:30 PM",
      locked: true,
      unlockKeywords: ["PROJECT_JAWBREAKER", "Jawbreaker"],
      body: "{{c3|The fridge was full at [[2:00 PM]]}}. Signed, [REDACTED:r2]. {{c4|Nobody went in after noon}}.",
    },
    {
      id: "LOG_BADGE_04",
      type: "log",
      title: "Badge log",
      timestamp: "2:10 PM",
      locked: true,
      unlockKeywords: ["badge log", "jawbreaker"],
      columns: ["Time", "Who"],
      rows: [["2:10 PM", "{{c5|[[Lord Truffle]] swiped in}}"]],
    },
  ],
  hints: ["Check the hall camera.", "Compare the times."],
  accusation: {
    questions: [
      { id: "who", prompt: "Who took the bark?", options: ["Chef Mint", "Lord Truffle", "Nougat"] },
      { id: "when", prompt: "When?", options: ["1:05 PM", "2:18 PM"] },
    ],
  },
  solution: {
    contradictions: [
      { claims: ["c1", "c2"] },
      { claims: ["c4", "c2"], required: true },
      { claims: ["c3", "c5"], required: false, note: "The fridge was not full." },
    ],
    redactions: {
      r1: ["Chef Mint", "Mint"],
      r2: ["Lord Truffle"],
      // In the answer key but in no file. Must never be guessable.
      ghost: ["Nobody"],
    },
    accusation: { who: "Chef Mint", when: "2:18 PM" },
    explanation: "The camera caught him.",
  },
  closing: "The bark is back in the fridge.",
};

function makeCase(overrides: Partial<CaseInput> = {}): CaseData {
  return caseSchema.parse({ ...baseCase, ...overrides });
}

/** Freezes a value all the way down, so any mutation throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

/** Narrows an engine result to its success shape, or fails the test. */
function ok<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`Expected ok, got ${JSON.stringify(result)}`);
  return result as Extract<T, { ok: true }>;
}

/** Narrows an engine result to its error shape, or fails the test. */
function err<T extends { ok: boolean }>(result: T): Extract<T, { ok: false }> {
  if (result.ok) throw new Error(`Expected an error, got ${JSON.stringify(result)}`);
  return result as Extract<T, { ok: false }>;
}

const theCase = deepFreeze(makeCase());
const RIGHT = { who: "Chef Mint", when: "2:18 PM" };

function start(): RunState {
  return deepFreeze(newRun(theCase, DATE, T0));
}

/** A frozen run with both required contradictions flagged and the memo open. */
function readyToAccuse(): RunState {
  let state = start();
  state = ok(applyContradiction(theCase, config, state, "c1", "c2", T0)).state;
  state = applySearch(theCase, state, "jawbreaker").state;
  state = ok(applyContradiction(theCase, config, state, "c2", "c4", T0)).state;
  return deepFreeze(state);
}

describe("limitSecFor", () => {
  it("uses the tier's limit by default", () => {
    expect(limitSecFor(theCase, config)).toBe(300);
    expect(limitSecFor(makeCase({ tier: "chewy" }), config)).toBe(600);
  });

  it("lets a case override its tier's limit", () => {
    expect(limitSecFor(makeCase({ timeLimitSec: 420 }), config)).toBe(420);
  });

  it("throws when the tier is not in the config", () => {
    expect(() => limitSecFor(makeCase({ tier: "mystery" }), config)).toThrow(/mystery/);
  });
});

describe("newRun", () => {
  it("starts a clean run", () => {
    expect(newRun(theCase, DATE, T0)).toEqual({
      v: 1,
      caseId: "mint-test",
      tier: "quick",
      date: DATE,
      startedAt: T0,
      penaltySec: 0,
      unlocked: [],
      redactions: [],
      contradictions: [],
      hints: 0,
      guesses: "",
      solvedAt: null,
    });
  });

  it("gives every run its own arrays", () => {
    const a = newRun(theCase, DATE, T0);
    const b = newRun(theCase, DATE, T0);
    expect(a.unlocked).not.toBe(b.unlocked);
    expect(a.redactions).not.toBe(b.redactions);
    expect(a.contradictions).not.toBe(b.contradictions);
  });
});

describe("openFiles", () => {
  it("returns only unlocked files at the start", () => {
    expect(openFiles(theCase, start()).map((f) => f.id)).toEqual(["CHAT_BREAKROOM_02", "CCTV_HALL_01"]);
  });

  it("adds files unlocked by search and keeps case order", () => {
    const state = { ...start(), unlocked: ["LOG_BADGE_04", "MEMO_FRIDGE_03"] };
    expect(openFiles(theCase, state).map((f) => f.id)).toEqual([
      "CHAT_BREAKROOM_02",
      "CCTV_HALL_01",
      "MEMO_FRIDGE_03",
      "LOG_BADGE_04",
    ]);
  });
});

describe("applySearch", () => {
  it("unlocks a file on an exact keyword match", () => {
    const { state, unlockedIds } = applySearch(theCase, start(), "badge log");
    expect(unlockedIds).toEqual(["LOG_BADGE_04"]);
    expect(state.unlocked).toEqual(["LOG_BADGE_04"]);
  });

  it("ignores case, outer spaces, underscores and hyphens", () => {
    for (const query of ["PROJECT JAWBREAKER", "  project_jawbreaker ", "Project-Jawbreaker", "project   jawbreaker"]) {
      expect(applySearch(theCase, start(), query).unlockedIds).toEqual(["MEMO_FRIDGE_03"]);
    }
    expect(applySearch(theCase, start(), "BADGE_LOG").unlockedIds).toEqual(["LOG_BADGE_04"]);
  });

  it("matches a keyword however it is split: PB07, PB-07, pb 07 and pb_07 agree", () => {
    const c = makeCase({
      files: theCase.files.map((file) =>
        file.id === "LOG_BADGE_04" ? { ...file, unlockKeywords: ["PB-07"] } : { ...file, unlockKeywords: file.locked ? ["PB-06"] : [] },
      ),
    });
    const fresh = () => newRun(c, DATE, T0);
    for (const query of ["PB-07", "PB07", "pb07", "pb 07", "pb_07", " Pb - 07 ", "p b 0 7"]) {
      expect(applySearch(c, fresh(), query).unlockedIds).toEqual(["LOG_BADGE_04"]);
    }
    // The other way round too: a keyword written with no separator matches a query that has one.
    expect(applySearch(theCase, start(), "jaw-breaker").unlockedIds).toEqual(["MEMO_FRIDGE_03", "LOG_BADGE_04"]);
    expect(applySearch(theCase, start(), "badgelog").unlockedIds).toEqual(["LOG_BADGE_04"]);
  });

  it("keeps PB-06 separate from PB-07", () => {
    const c = makeCase({
      files: theCase.files.map((file) =>
        file.id === "LOG_BADGE_04" ? { ...file, unlockKeywords: ["PB-07"] } : { ...file, unlockKeywords: file.locked ? ["PB-06"] : [] },
      ),
    });
    const fresh = () => newRun(c, DATE, T0);
    for (const query of ["PB-06", "pb06", "pb 06"]) {
      expect(applySearch(c, fresh(), query).unlockedIds).toEqual(["MEMO_FRIDGE_03"]);
    }
    expect(applySearch(c, fresh(), "PB-07").unlockedIds).not.toContain("MEMO_FRIDGE_03");
  });

  it("is never fuzzy: a misspelling or a near miss opens nothing and costs nothing", () => {
    const c = makeCase({
      files: theCase.files.map((file) => (file.locked ? { ...file, unlockKeywords: ["PB-07", "mint ledger"] } : file)),
    });
    for (const query of ["PB-08", "PB7", "PB-077", "PB.07", "BP-07", "mint leger", "mintledgers", "ledger", "pb"]) {
      const { state, unlockedIds } = applySearch(c, newRun(c, DATE, T0), query);
      expect(unlockedIds).toEqual([]);
      expect(state.penaltySec).toBe(0);
      expect(state.guesses).toBe("");
    }
  });

  it("unlocks every file that shares the keyword, in case order", () => {
    const { state, unlockedIds } = applySearch(theCase, start(), "JAWBREAKER");
    expect(unlockedIds).toEqual(["MEMO_FRIDGE_03", "LOG_BADGE_04"]);
    expect(state.unlocked).toEqual(["MEMO_FRIDGE_03", "LOG_BADGE_04"]);
  });

  it("needs the whole keyword, not a piece of it", () => {
    for (const query of ["jaw", "project", "badge", "badge log book", "jawbreakers"]) {
      expect(applySearch(theCase, start(), query).unlockedIds).toEqual([]);
    }
  });

  it("does not match file ids, titles or text inside locked files", () => {
    for (const query of ["MEMO_FRIDGE_03", "Fridge memo", "Lord Truffle", "Nobody went in after noon"]) {
      expect(applySearch(theCase, start(), query).unlockedIds).toEqual([]);
    }
  });

  it("unlocks nothing for an empty query", () => {
    for (const query of ["", "   ", "_-_", "\n\t"]) {
      const { state, unlockedIds } = applySearch(theCase, start(), query);
      expect(unlockedIds).toEqual([]);
      expect(state.unlocked).toEqual([]);
    }
  });

  it("does not unlock the same file twice", () => {
    const first = applySearch(theCase, start(), "badge log");
    const second = applySearch(theCase, first.state, "badge log");
    expect(second.unlockedIds).toEqual([]);
    expect(second.state.unlocked).toEqual(["LOG_BADGE_04"]);
    const third = applySearch(theCase, second.state, "jawbreaker");
    expect(third.unlockedIds).toEqual(["MEMO_FRIDGE_03"]);
    expect(third.state.unlocked).toEqual(["LOG_BADGE_04", "MEMO_FRIDGE_03"]);
  });

  it("never costs time or counts as a guess", () => {
    const miss = applySearch(theCase, start(), "licorice").state;
    const hit = applySearch(theCase, miss, "jawbreaker").state;
    expect(hit.penaltySec).toBe(0);
    expect(hit.guesses).toBe("");
  });

  it("still works after the case is solved", () => {
    let state = ok(applyContradiction(theCase, config, start(), "c1", "c2", T0)).state;
    state = applySearch(theCase, state, "project jawbreaker").state;
    state = ok(applyContradiction(theCase, config, state, "c2", "c4", T0)).state;
    state = ok(applyAccusation(theCase, config, state, RIGHT, T0 + 60 * SEC)).state;
    expect(state.solvedAt).toBe(T0 + 60 * SEC);
    const after = applySearch(theCase, state, "badge log");
    expect(after.unlockedIds).toEqual(["LOG_BADGE_04"]);
    expect(after.state.solvedAt).toBe(T0 + 60 * SEC);
  });

  it("returns a new state and leaves the input alone", () => {
    const before = start();
    const hit = applySearch(theCase, before, "jawbreaker");
    const miss = applySearch(theCase, before, "licorice");
    expect(before.unlocked).toEqual([]);
    expect(hit.state).not.toBe(before);
    expect(miss.state).not.toBe(before);
    expect(miss.state).toEqual(before);
  });
});

describe("applyRedaction", () => {
  it("accepts the first answer and reveals it", () => {
    const res = ok(applyRedaction(theCase, config, start(), "r1", "Chef Mint", T0));
    expect(res.result).toBe("correct");
    expect(res.reveal).toBe("Chef Mint");
    expect(res.addedPenaltySec).toBe(0);
    expect(res.state.redactions).toEqual(["r1"]);
    expect(res.state.guesses).toBe("R");
    expect(res.state.penaltySec).toBe(0);
  });

  it("accepts any listed answer but always reveals the first one", () => {
    const res = ok(applyRedaction(theCase, config, start(), "r1", "mint", T0));
    expect(res.result).toBe("correct");
    expect(res.reveal).toBe("Chef Mint");
  });

  it("ignores case and extra spaces in the guess", () => {
    for (const guess of ["chef mint", "  CHEF   MINT ", "Chef\tMint"]) {
      expect(ok(applyRedaction(theCase, config, start(), "r1", guess, T0)).result).toBe("correct");
    }
  });

  it("adds the penalty and a W for a wrong guess, with no reveal", () => {
    const res = ok(applyRedaction(theCase, config, start(), "r1", "Nougat", T0));
    expect(res.result).toBe("wrong");
    expect(res.reveal).toBeUndefined();
    expect(res.addedPenaltySec).toBe(15);
    expect(res.state.penaltySec).toBe(15);
    expect(res.state.guesses).toBe("W");
    expect(res.state.redactions).toEqual([]);
  });

  it("does not accept a partial answer", () => {
    expect(ok(applyRedaction(theCase, config, start(), "r1", "Chef", T0)).result).toBe("wrong");
    expect(ok(applyRedaction(theCase, config, start(), "r1", "Chef Mint Jr", T0)).result).toBe("wrong");
  });

  it("handles wrong then right", () => {
    const wrong = ok(applyRedaction(theCase, config, start(), "r1", "Nougat", T0));
    const right = ok(applyRedaction(theCase, config, wrong.state, "r1", "Chef Mint", T0));
    expect(right.result).toBe("correct");
    expect(right.addedPenaltySec).toBe(0);
    expect(right.state.penaltySec).toBe(15);
    expect(right.state.guesses).toBe("WR");
    expect(right.state.redactions).toEqual(["r1"]);
  });

  it("stacks penalties across wrong guesses", () => {
    let state = start();
    for (let i = 0; i < 3; i += 1) state = ok(applyRedaction(theCase, config, state, "r1", "Nougat", T0)).state;
    expect(state.penaltySec).toBe(45);
    expect(state.guesses).toBe("WWW");
  });

  it("says already for a solved redaction, even with a wrong guess, at no cost", () => {
    const solved = ok(applyRedaction(theCase, config, start(), "r1", "Chef Mint", T0)).state;
    for (const guess of ["Chef Mint", "Nougat", ""]) {
      const again = ok(applyRedaction(theCase, config, solved, "r1", guess, T0));
      expect(again.result).toBe("already");
      expect(again.reveal).toBe("Chef Mint");
      expect(again.addedPenaltySec).toBe(0);
      expect(again.state).toEqual(solved);
    }
  });

  it("refuses a redaction inside a locked file, with no penalty and no hint that it exists", () => {
    const locked = err(applyRedaction(theCase, config, start(), "r2", "Lord Truffle", T0));
    const madeUp = err(applyRedaction(theCase, config, start(), "r404", "Lord Truffle", T0));
    expect(locked.code).toBe("unknown_redaction");
    expect(locked).toEqual(madeUp);
  });

  it("allows that redaction once its file is unlocked", () => {
    const state = applySearch(theCase, start(), "jawbreaker").state;
    const res = ok(applyRedaction(theCase, config, state, "r2", "lord truffle", T0));
    expect(res.result).toBe("correct");
    expect(res.reveal).toBe("Lord Truffle");
  });

  it("refuses an id that is in the answer key but in no file", () => {
    expect(err(applyRedaction(theCase, config, start(), "ghost", "Nobody", T0)).code).toBe("unknown_redaction");
  });

  it("refuses ids that only exist on Object.prototype", () => {
    for (const id of ["constructor", "toString", "hasOwnProperty", "__proto__", ""]) {
      expect(err(applyRedaction(theCase, config, start(), id, "x", T0)).code).toBe("unknown_redaction");
    }
  });

  it("refuses a redaction that sits in an open file but has no answer in the key", () => {
    const c = makeCase({
      solution: { redactions: {}, accusation: { who: "Chef Mint", when: "2:18 PM" } },
    });
    expect(err(applyRedaction(c, config, newRun(c, DATE, T0), "r1", "Chef Mint", T0)).code).toBe("unknown_redaction");
  });

  it("is refused once the case is solved", () => {
    const solved = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + SEC)).state;
    const res = err(applyRedaction(theCase, config, solved, "r1", "Chef Mint", T0 + 2 * SEC));
    expect(res.code).toBe("solved");
    expect(res.message.length).toBeGreaterThan(0);
  });

  it("never mutates the input state", () => {
    const before = start();
    applyRedaction(theCase, config, before, "r1", "Chef Mint", T0);
    applyRedaction(theCase, config, before, "r1", "Nougat", T0);
    expect(before).toEqual(newRun(theCase, DATE, T0));
  });
});

describe("applyContradiction", () => {
  it("accepts a real pair", () => {
    const res = ok(applyContradiction(theCase, config, start(), "c1", "c2", T0));
    expect(res.result).toBe("correct");
    expect(res.claims).toEqual(["c1", "c2"]);
    expect(res.required).toBe(true);
    expect(res.addedPenaltySec).toBe(0);
    expect(res.state.contradictions).toEqual(["c1|c2"]);
    expect(res.state.guesses).toBe("R");
  });

  it("accepts the pair in either order and stores one key", () => {
    const res = ok(applyContradiction(theCase, config, start(), "c2", "c1", T0));
    expect(res.result).toBe("correct");
    expect(res.claims).toEqual(["c1", "c2"]);
    expect(res.state.contradictions).toEqual(["c1|c2"]);
  });

  it("matches a pair the answer key lists in the other order", () => {
    const state = applySearch(theCase, start(), "jawbreaker").state;
    const res = ok(applyContradiction(theCase, config, state, "c2", "c4", T0));
    expect(res.result).toBe("correct");
    expect(res.state.contradictions).toEqual(["c2|c4"]);
  });

  it("accepts an optional contradiction too", () => {
    const state = applySearch(theCase, start(), "jawbreaker").state;
    const res = ok(applyContradiction(theCase, config, state, "c5", "c3", T0));
    expect(res.result).toBe("correct");
    expect(res.state.contradictions).toEqual(["c3|c5"]);
    expect(res.state.guesses).toBe("R");
  });

  it("says whether a right pair was required, so an optional one does not look like a stuck counter", () => {
    const opened = applySearch(theCase, start(), "jawbreaker").state;
    const before = viewRun(theCase, config, opened, T0).progress.contradictions;

    const optional = ok(applyContradiction(theCase, config, opened, "c3", "c5", T0));
    expect(optional).toMatchObject({ result: "correct", required: false, addedPenaltySec: 0 });
    // The pair is recorded, but the count toward the accusation does not move.
    expect(viewRun(theCase, config, optional.state, T0).progress.contradictions).toEqual(before);
    expect(viewRun(theCase, config, optional.state, T0).canAccuse).toBe(false);

    const needed = ok(applyContradiction(theCase, config, optional.state, "c2", "c4", T0));
    expect(needed).toMatchObject({ result: "correct", required: true });
    expect(viewRun(theCase, config, needed.state, T0).progress.contradictions.found).toBe(before.found + 1);

    // Flagging either pair again repeats the same answer.
    expect(ok(applyContradiction(theCase, config, needed.state, "c5", "c3", T0))).toMatchObject({
      result: "already",
      required: false,
    });
    expect(ok(applyContradiction(theCase, config, needed.state, "c4", "c2", T0))).toMatchObject({
      result: "already",
      required: true,
    });
  });

  it("leaves required out for a wrong pair and for a flagged pair the answer key no longer lists", () => {
    const opened = applySearch(theCase, start(), "jawbreaker").state;
    expect(ok(applyContradiction(theCase, config, opened, "c1", "c3", T0))).not.toHaveProperty("required");

    // A run token can outlive an edit to the case file.
    const stale: RunState = { ...opened, contradictions: ["c1|c3"] };
    const again = ok(applyContradiction(theCase, config, stale, "c1", "c3", T0));
    expect(again.result).toBe("already");
    expect(again).not.toHaveProperty("required");
  });

  it("adds the penalty and a W for a pair that does not contradict", () => {
    const state = applySearch(theCase, start(), "jawbreaker").state;
    const res = ok(applyContradiction(theCase, config, state, "c1", "c3", T0));
    expect(res.result).toBe("wrong");
    expect(res.claims).toEqual(["c1", "c3"]);
    expect(res.addedPenaltySec).toBe(30);
    expect(res.state.penaltySec).toBe(30);
    expect(res.state.guesses).toBe("W");
    expect(res.state.contradictions).toEqual([]);
  });

  it("handles wrong then right", () => {
    const opened = applySearch(theCase, start(), "jawbreaker").state;
    const wrong = ok(applyContradiction(theCase, config, opened, "c1", "c4", T0));
    const right = ok(applyContradiction(theCase, config, wrong.state, "c1", "c2", T0));
    expect(right.result).toBe("correct");
    expect(right.state.penaltySec).toBe(30);
    expect(right.state.guesses).toBe("WR");
  });

  it("says already for a flagged pair in either order, at no cost", () => {
    const flagged = ok(applyContradiction(theCase, config, start(), "c1", "c2", T0)).state;
    for (const [a, b] of [
      ["c1", "c2"],
      ["c2", "c1"],
    ]) {
      const again = ok(applyContradiction(theCase, config, flagged, a, b, T0));
      expect(again.result).toBe("already");
      expect(again.claims).toEqual(["c1", "c2"]);
      expect(again.addedPenaltySec).toBe(0);
      expect(again.state).toEqual(flagged);
    }
  });

  it("keeps scoring past the guess cap without adding more guess letters", () => {
    let state = applySearch(theCase, start(), "jawbreaker").state;
    for (let miss = 0; miss < MAX_GUESSES + 5; miss += 1) {
      state = ok(applyContradiction(theCase, config, state, "c1", "c3", T0)).state;
    }
    expect(state.guesses).toBe("W".repeat(MAX_GUESSES));
    // Every wrong flag was still charged.
    expect(state.penaltySec).toBe((MAX_GUESSES + 5) * 30);

    // A right guess at the cap still counts. It just adds no letter.
    const right = ok(applyContradiction(theCase, config, state, "c1", "c2", T0));
    expect(right.result).toBe("correct");
    expect(right.state.contradictions).toEqual(["c1|c2"]);
    expect(right.state.guesses).toHaveLength(MAX_GUESSES);
  });

  it("refuses the same claim twice", () => {
    const res = err(applyContradiction(theCase, config, start(), "c1", "c1", T0));
    expect(res.code).toBe("same_claim");
    // The same-claim check comes first, even for a claim that does not exist.
    expect(err(applyContradiction(theCase, config, start(), "nope", "nope", T0)).code).toBe("same_claim");
  });

  it("refuses a claim inside a locked file, with no penalty and no hint that it exists", () => {
    const locked = err(applyContradiction(theCase, config, start(), "c2", "c4", T0));
    const lockedFirst = err(applyContradiction(theCase, config, start(), "c4", "c2", T0));
    const madeUp = err(applyContradiction(theCase, config, start(), "c2", "c404", T0));
    expect(locked.code).toBe("unknown_claim");
    expect(locked).toEqual(madeUp);
    expect(lockedFirst).toEqual(madeUp);
  });

  it("refuses a pair when both claims are locked, even a real one", () => {
    expect(err(applyContradiction(theCase, config, start(), "c3", "c5", T0)).code).toBe("unknown_claim");
  });

  it("only opens the claims of the file that was unlocked", () => {
    const state = applySearch(theCase, start(), "badge log").state;
    expect(err(applyContradiction(theCase, config, state, "c3", "c5", T0)).code).toBe("unknown_claim");
    expect(ok(applyContradiction(theCase, config, state, "c1", "c5", T0)).result).toBe("wrong");
  });

  it("refuses ids that are not claims", () => {
    for (const id of ["r1", "constructor", "", "c1|c2", "CCTV_HALL_01"]) {
      expect(err(applyContradiction(theCase, config, start(), "c1", id, T0)).code).toBe("unknown_claim");
    }
  });

  it("is refused once the case is solved", () => {
    const solved = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + SEC)).state;
    expect(err(applyContradiction(theCase, config, solved, "c3", "c5", T0 + 2 * SEC)).code).toBe("solved");
  });

  it("never mutates the input state", () => {
    const before = start();
    applyContradiction(theCase, config, before, "c1", "c2", T0);
    applyContradiction(theCase, config, before, "c2", "c1", T0);
    expect(before).toEqual(newRun(theCase, DATE, T0));
  });
});

describe("applyAccusation", () => {
  it("is locked until every required contradiction is flagged", () => {
    const none = err(applyAccusation(theCase, config, start(), RIGHT, T0));
    expect(none.code).toBe("locked");

    const one = ok(applyContradiction(theCase, config, start(), "c1", "c2", T0)).state;
    expect(err(applyAccusation(theCase, config, one, RIGHT, T0)).code).toBe("locked");
  });

  it("does not need optional contradictions", () => {
    const state = readyToAccuse();
    expect(state.contradictions).not.toContain("c3|c5");
    expect(ok(applyAccusation(theCase, config, state, RIGHT, T0)).result).toBe("correct");
  });

  it("is not unlocked by optional contradictions alone", () => {
    let state = applySearch(theCase, start(), "jawbreaker").state;
    state = ok(applyContradiction(theCase, config, state, "c3", "c5", T0)).state;
    expect(err(applyAccusation(theCase, config, state, RIGHT, T0)).code).toBe("locked");
  });

  it("is open from the start when the case has no required contradictions", () => {
    const c = makeCase({
      solution: {
        contradictions: [{ claims: ["c1", "c2"], required: false }],
        accusation: { who: "Chef Mint", when: "2:18 PM" },
      },
    });
    const res = ok(applyAccusation(c, config, newRun(c, DATE, T0), RIGHT, T0 + 5 * SEC));
    expect(res.result).toBe("correct");
  });

  it("solves the case on a fully correct accusation", () => {
    const res = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + 90 * SEC));
    expect(res.result).toBe("correct");
    expect(res.addedPenaltySec).toBe(0);
    expect(res.state.solvedAt).toBe(T0 + 90 * SEC);
    expect(res.state.guesses).toBe("RRR");
    expect(res.state.penaltySec).toBe(0);
  });

  it("adds the penalty and a W when any answer is wrong", () => {
    for (const answers of [
      { who: "Nougat", when: "2:18 PM" },
      { who: "Chef Mint", when: "1:05 PM" },
      { who: "Lord Truffle", when: "1:05 PM" },
    ]) {
      const res = ok(applyAccusation(theCase, config, readyToAccuse(), answers, T0 + 90 * SEC));
      expect(res.result).toBe("wrong");
      expect(res.addedPenaltySec).toBe(60);
      expect(res.state.penaltySec).toBe(60);
      expect(res.state.solvedAt).toBeNull();
      expect(res.state.guesses).toBe("RRW");
    }
  });

  it("never says which answer was wrong", () => {
    const whoWrong = ok(applyAccusation(theCase, config, readyToAccuse(), { who: "Nougat", when: "2:18 PM" }, T0));
    const whenWrong = ok(applyAccusation(theCase, config, readyToAccuse(), { who: "Chef Mint", when: "1:05 PM" }, T0));
    expect(whoWrong).toEqual(whenWrong);
    expect(Object.keys(whoWrong).sort()).toEqual(["addedPenaltySec", "ok", "result", "state"]);
  });

  it("handles wrong then right", () => {
    const wrong = ok(applyAccusation(theCase, config, readyToAccuse(), { who: "Nougat", when: "2:18 PM" }, T0 + 10 * SEC));
    const right = ok(applyAccusation(theCase, config, wrong.state, RIGHT, T0 + 20 * SEC));
    expect(right.result).toBe("correct");
    expect(right.state.solvedAt).toBe(T0 + 20 * SEC);
    expect(right.state.penaltySec).toBe(60);
    expect(right.state.guesses).toBe("RRWR");
  });

  it("refuses answers that do not fit the form, at no cost", () => {
    const bad: Record<string, string>[] = [
      {},
      { who: "Chef Mint" },
      { when: "2:18 PM" },
      { who: "Chef Mint", when: "2:18 PM", why: "Hunger" },
      { who: "Chef Mint", why: "Hunger" },
      { who: "Gumdrop Gus", when: "2:18 PM" },
      // Options are matched exactly, so the UI must send them as given.
      { who: "chef mint", when: "2:18 PM" },
      { who: "Chef Mint ", when: "2:18 PM" },
      // An option of the wrong question.
      { who: "2:18 PM", when: "Chef Mint" },
    ];
    for (const answers of bad) {
      const res = err(applyAccusation(theCase, config, readyToAccuse(), answers, T0));
      expect(res.code).toBe("invalid_answers");
    }
  });

  it("refuses values that are not strings", () => {
    const sneaky = { who: ["Chef Mint"], when: "2:18 PM" } as unknown as Record<string, string>;
    expect(err(applyAccusation(theCase, config, readyToAccuse(), sneaky, T0)).code).toBe("invalid_answers");
    const nothing = null as unknown as Record<string, string>;
    expect(err(applyAccusation(theCase, config, readyToAccuse(), nothing, T0)).code).toBe("invalid_answers");
  });

  it("reports locked before it looks at the answers", () => {
    expect(err(applyAccusation(theCase, config, start(), {}, T0)).code).toBe("locked");
  });

  it("compares answers to the key without minding case or spacing", () => {
    const c = makeCase({
      solution: { contradictions: [], accusation: { who: "chef  mint", when: "2:18 pm" } },
    });
    expect(ok(applyAccusation(c, config, newRun(c, DATE, T0), RIGHT, T0)).result).toBe("correct");
  });

  it("counts a question missing from the key as wrong", () => {
    const c = makeCase({ solution: { contradictions: [], accusation: { who: "Chef Mint" } } });
    expect(ok(applyAccusation(c, config, newRun(c, DATE, T0), RIGHT, T0)).result).toBe("wrong");
  });

  it("is refused once the case is solved", () => {
    const solved = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + SEC)).state;
    const again = err(applyAccusation(theCase, config, solved, RIGHT, T0 + 99 * SEC));
    expect(again.code).toBe("solved");
  });

  it("never mutates the input state", () => {
    const before = readyToAccuse();
    const copy = structuredClone(before);
    applyAccusation(theCase, config, before, RIGHT, T0);
    applyAccusation(theCase, config, before, { who: "Nougat", when: "2:18 PM" }, T0);
    expect(before).toEqual(copy);
  });
});

describe("applyHint", () => {
  it("reveals hints one at a time and charges for each", () => {
    const first = ok(applyHint(theCase, config, start(), T0));
    expect(first.hints).toEqual([{ text: "Check the hall camera." }]);
    expect(first.addedPenaltySec).toBe(30);
    expect(first.state.hints).toBe(1);
    expect(first.state.penaltySec).toBe(30);

    const second = ok(applyHint(theCase, config, first.state, T0));
    expect(second.hints).toEqual([{ text: "Check the hall camera." }, { text: "Compare the times." }]);
    expect(second.state.hints).toBe(2);
    expect(second.state.penaltySec).toBe(60);
  });

  it("passes a hint's title and picture through, and nothing about the hints still hidden", () => {
    const c = makeCase({
      hints: [
        { text: "When was it last seen?", title: "Look at the times", icon: "clock" },
        { text: "Read the chat again." },
        "Check the hall camera.",
      ],
    });
    const first = ok(applyHint(c, config, newRun(c, DATE, T0), T0));
    expect(first.hints).toEqual([{ text: "When was it last seen?", title: "Look at the times", icon: "clock" }]);
    expect(JSON.stringify(buildPublicCase(c, first.state))).not.toContain("Read the chat again");

    const third = ok(applyHint(c, config, ok(applyHint(c, config, first.state, T0)).state, T0));
    expect(third.hints).toEqual([
      { text: "When was it last seen?", title: "Look at the times", icon: "clock" },
      { text: "Read the chat again." },
      { text: "Check the hall camera." },
    ]);
    expect(buildPublicCase(c, third.state).hints).toEqual(third.hints);
  });

  it("does not count as a guess", () => {
    expect(ok(applyHint(theCase, config, start(), T0)).state.guesses).toBe("");
  });

  it("runs out, at no cost", () => {
    let state = start();
    state = ok(applyHint(theCase, config, state, T0)).state;
    state = ok(applyHint(theCase, config, state, T0)).state;
    const res = err(applyHint(theCase, config, state, T0));
    expect(res.code).toBe("no_hints");
  });

  it("has nothing to give when the case has no hints", () => {
    const c = makeCase({ hints: [] });
    expect(err(applyHint(c, config, newRun(c, DATE, T0), T0)).code).toBe("no_hints");
  });

  it("is refused once the case is solved", () => {
    const solved = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + SEC)).state;
    expect(err(applyHint(theCase, config, solved, T0 + 2 * SEC)).code).toBe("solved");
  });

  it("never mutates the input state", () => {
    const before = start();
    applyHint(theCase, config, before, T0);
    expect(before).toEqual(newRun(theCase, DATE, T0));
  });
});

describe("viewRun", () => {
  it("describes a fresh run", () => {
    expect(viewRun(theCase, config, start(), T0)).toEqual({
      caseId: "mint-test",
      tier: "quick",
      date: DATE,
      startedAt: T0,
      limitSec: 300,
      penaltySec: 0,
      remainingSec: 300,
      melted: false,
      solved: false,
      solvedAt: null,
      elapsedMs: null,
      finalMs: null,
      ranked: null,
      redactions: [],
      contradictions: [],
      hintsUsed: 0,
      hintsTotal: 2,
      guesses: "",
      canAccuse: false,
      progress: {
        contradictions: { found: 0, required: 2 },
        redactions: { found: 0, total: 3 },
        files: { open: 2, total: 4 },
      },
    });
  });

  it("counts the clock down and rounds partial seconds up", () => {
    expect(viewRun(theCase, config, start(), T0 + 1).remainingSec).toBe(300);
    expect(viewRun(theCase, config, start(), T0 + 1000).remainingSec).toBe(299);
    expect(viewRun(theCase, config, start(), T0 + 78 * SEC).remainingSec).toBe(222);
    expect(viewRun(theCase, config, start(), T0 + 299_001).remainingSec).toBe(1);
  });

  it("treats a clock that ran backwards as no time passed", () => {
    const view = viewRun(theCase, config, start(), T0 - 5000);
    expect(view.remainingSec).toBe(300);
    expect(view.melted).toBe(false);
  });

  it("takes penalties off the clock", () => {
    const state = ok(applyHint(theCase, config, start(), T0)).state;
    const view = viewRun(theCase, config, state, T0 + 100 * SEC);
    expect(view.penaltySec).toBe(30);
    expect(view.remainingSec).toBe(170);
    expect(view.hintsUsed).toBe(1);
  });

  it("melts when time runs out, and not a moment before", () => {
    const almost = viewRun(theCase, config, start(), T0 + 299_999);
    expect(almost.melted).toBe(false);
    expect(almost.remainingSec).toBe(1);

    const atLimit = viewRun(theCase, config, start(), T0 + 300 * SEC);
    expect(atLimit.melted).toBe(true);
    expect(atLimit.remainingSec).toBe(0);
    expect(atLimit.solved).toBe(false);
    expect(atLimit.elapsedMs).toBeNull();
    expect(atLimit.finalMs).toBeNull();
    expect(atLimit.ranked).toBeNull();

    expect(viewRun(theCase, config, start(), T0 + 3600 * SEC).remainingSec).toBe(0);
  });

  it("melts early when penalties eat the clock", () => {
    let state = applySearch(theCase, start(), "jawbreaker").state;
    for (let i = 0; i < 4; i += 1) state = ok(applyContradiction(theCase, config, state, "c1", "c3", T0)).state;
    expect(state.penaltySec).toBe(120);
    expect(viewRun(theCase, config, state, T0 + 179 * SEC).melted).toBe(false);
    expect(viewRun(theCase, config, state, T0 + 179 * SEC).remainingSec).toBe(1);
    expect(viewRun(theCase, config, state, T0 + 180 * SEC).melted).toBe(true);
    expect(viewRun(theCase, config, state, T0 + 200 * SEC).remainingSec).toBe(0);
  });

  it("can melt on penalties alone", () => {
    // Two hints at 30 seconds each are more than the 50 second limit. One is not.
    const c = makeCase({ timeLimitSec: 50 });
    let state = newRun(c, DATE, T0);
    state = ok(applyHint(c, config, state, T0)).state;
    expect(viewRun(c, config, state, T0).melted).toBe(false);
    state = ok(applyHint(c, config, state, T0)).state;
    expect(viewRun(c, config, state, T0).melted).toBe(true);
  });

  it("lets a melted run keep playing and solve unranked", () => {
    const late = T0 + 400 * SEC;
    let state = start();
    expect(viewRun(theCase, config, state, late).melted).toBe(true);
    state = ok(applyContradiction(theCase, config, state, "c1", "c2", late)).state;
    state = applySearch(theCase, state, "jawbreaker").state;
    state = ok(applyRedaction(theCase, config, state, "r2", "Lord Truffle", late)).state;
    state = ok(applyContradiction(theCase, config, state, "c2", "c4", late)).state;
    state = ok(applyHint(theCase, config, state, late)).state;
    state = ok(applyAccusation(theCase, config, state, RIGHT, late + 20 * SEC)).state;

    const view = viewRun(theCase, config, state, late + 999 * SEC);
    expect(view.solved).toBe(true);
    expect(view.elapsedMs).toBe(420 * SEC);
    expect(view.finalMs).toBe(450 * SEC);
    expect(view.ranked).toBe(false);
    expect(view.melted).toBe(true);
    expect(view.remainingSec).toBe(0);
  });

  it("freezes the clock at the solve", () => {
    const state = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + 100 * SEC)).state;
    const atSolve = viewRun(theCase, config, state, T0 + 100 * SEC);
    const muchLater = viewRun(theCase, config, state, T0 + 9999 * SEC);
    expect(muchLater).toEqual(atSolve);
    expect(atSolve.solved).toBe(true);
    expect(atSolve.solvedAt).toBe(T0 + 100 * SEC);
    expect(atSolve.elapsedMs).toBe(100 * SEC);
    expect(atSolve.finalMs).toBe(100 * SEC);
    expect(atSolve.remainingSec).toBe(200);
    expect(atSolve.ranked).toBe(true);
    expect(atSolve.melted).toBe(false);
  });

  it("adds penalties to the final time", () => {
    const wrong = ok(applyAccusation(theCase, config, readyToAccuse(), { who: "Nougat", when: "2:18 PM" }, T0)).state;
    const state = ok(applyAccusation(theCase, config, wrong, RIGHT, T0 + 100 * SEC)).state;
    const view = viewRun(theCase, config, state, T0 + 100 * SEC);
    expect(view.elapsedMs).toBe(100 * SEC);
    expect(view.finalMs).toBe(160 * SEC);
    expect(view.remainingSec).toBe(140);
    expect(view.ranked).toBe(true);
  });

  it("ranks a solve that lands exactly on the limit", () => {
    const wrong = ok(applyAccusation(theCase, config, readyToAccuse(), { who: "Nougat", when: "2:18 PM" }, T0)).state;
    // 240s elapsed plus 60s of penalties is exactly the 300s limit.
    const state = ok(applyAccusation(theCase, config, wrong, RIGHT, T0 + 240 * SEC)).state;
    const view = viewRun(theCase, config, state, T0 + 240 * SEC);
    expect(view.finalMs).toBe(300 * SEC);
    expect(view.remainingSec).toBe(0);
    expect(view.ranked).toBe(true);
    expect(view.melted).toBe(false);
  });

  it("does not rank a solve one millisecond over the limit", () => {
    const state = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + 300 * SEC + 1)).state;
    const view = viewRun(theCase, config, state, T0 + 300 * SEC + 1);
    expect(view.finalMs).toBe(300 * SEC + 1);
    expect(view.ranked).toBe(false);
    expect(view.melted).toBe(true);
    expect(view.remainingSec).toBe(0);
  });

  it("uses the case's own time limit when it has one", () => {
    const c = makeCase({ timeLimitSec: 60 });
    const view = viewRun(c, config, newRun(c, DATE, T0), T0 + 59 * SEC);
    expect(view.limitSec).toBe(60);
    expect(view.remainingSec).toBe(1);
    expect(viewRun(c, config, newRun(c, DATE, T0), T0 + 60 * SEC).melted).toBe(true);
  });

  it("tracks progress and when the accusation opens", () => {
    let state = start();
    state = ok(applyRedaction(theCase, config, state, "r1", "Mint", T0)).state;
    state = ok(applyContradiction(theCase, config, state, "c2", "c1", T0)).state;
    let view = viewRun(theCase, config, state, T0);
    expect(view.redactions).toEqual(["r1"]);
    expect(view.contradictions).toEqual([["c1", "c2"]]);
    expect(view.canAccuse).toBe(false);
    expect(view.guesses).toBe("RR");
    expect(view.progress).toEqual({
      contradictions: { found: 1, required: 2 },
      redactions: { found: 1, total: 3 },
      files: { open: 2, total: 4 },
    });

    state = applySearch(theCase, state, "jawbreaker").state;
    state = ok(applyContradiction(theCase, config, state, "c3", "c5", T0)).state;
    view = viewRun(theCase, config, state, T0);
    // The optional pair shows in the list but not in the required count.
    expect(view.contradictions).toEqual([
      ["c1", "c2"],
      ["c3", "c5"],
    ]);
    expect(view.progress.contradictions).toEqual({ found: 1, required: 2 });
    expect(view.progress.files).toEqual({ open: 4, total: 4 });
    expect(view.canAccuse).toBe(false);

    state = ok(applyContradiction(theCase, config, state, "c4", "c2", T0)).state;
    view = viewRun(theCase, config, state, T0);
    expect(view.progress.contradictions).toEqual({ found: 2, required: 2 });
    expect(view.canAccuse).toBe(true);
  });

  it("does not hand out the state's own arrays", () => {
    const state = ok(applyRedaction(theCase, config, start(), "r1", "Mint", T0)).state;
    const view = viewRun(theCase, config, state, T0);
    expect(view.redactions).toEqual(state.redactions);
    expect(view.redactions).not.toBe(state.redactions);
  });
});

describe("canReveal", () => {
  it("is false while the clock is running", () => {
    expect(canReveal(theCase, config, start(), T0 + 10 * SEC)).toBe(false);
    expect(canReveal(theCase, config, readyToAccuse(), T0 + 299 * SEC)).toBe(false);
  });

  it("is true once the case has melted", () => {
    expect(canReveal(theCase, config, start(), T0 + 300 * SEC)).toBe(true);
  });

  it("is true once the case is solved, ranked or not", () => {
    const quick = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + 10 * SEC)).state;
    expect(canReveal(theCase, config, quick, T0 + 11 * SEC)).toBe(true);
    const slow = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + 900 * SEC)).state;
    expect(canReveal(theCase, config, slow, T0 + 901 * SEC)).toBe(true);
  });
});

describe("revealedRedactions", () => {
  it("is empty at the start", () => {
    expect(revealedRedactions(theCase, start())).toEqual({});
  });

  it("maps solved redactions to their first accepted answer", () => {
    let state = applySearch(theCase, start(), "jawbreaker").state;
    state = ok(applyRedaction(theCase, config, state, "r1", "mint", T0)).state;
    state = ok(applyRedaction(theCase, config, state, "r2", "LORD TRUFFLE", T0)).state;
    expect(revealedRedactions(theCase, state)).toEqual({ r1: "Chef Mint", r2: "Lord Truffle" });
  });

  it("skips ids that are not in the answer key", () => {
    const state = { ...start(), redactions: ["r1", "constructor", "r404"] };
    expect(revealedRedactions(theCase, state)).toEqual({ r1: "Chef Mint" });
  });
});

describe("buildPublicCase", () => {
  it("sends open files only, and just a count of the rest", () => {
    const pub = buildPublicCase(theCase, start());
    expect(pub.files.map((f) => f.id)).toEqual(["CHAT_BREAKROOM_02", "CCTV_HALL_01"]);
    expect(pub.lockedCount).toBe(2);
    expect(pub.hints).toEqual([]);
    expect(pub.closing).toBeUndefined();
    expect(pub).toMatchObject({
      id: "mint-test",
      title: "The Test Ledger",
      tier: "quick",
      draft: false,
      briefing: "Someone raided the fridge.",
    });
    expect(pub.accusation.questions.map((q) => q.id)).toEqual(["who", "when"]);
  });

  it("keeps every secret out of a fresh payload", () => {
    const json = JSON.stringify(buildPublicCase(theCase, start()));
    for (const secret of [
      "MEMO_FRIDGE_03",
      "LOG_BADGE_04",
      "Fridge memo",
      "Nobody went in after noon",
      "swiped in",
      "unlockKeywords",
      "PROJECT_JAWBREAKER",
      "badge log",
      "solution",
      "The camera caught him",
      "The fridge was not full",
      "Check the hall camera",
      "The bark is back",
    ]) {
      expect(json).not.toContain(secret);
    }
    // "Chef Mint" is public as a token and an option, so check the redaction itself.
    const chat = buildPublicCase(theCase, start()).files[0];
    expect(chat.type === "chat" && chat.messages[1].text[1]).toEqual({ k: "redaction", id: "r1" });
  });

  it("adds a file once it is unlocked", () => {
    const state = applySearch(theCase, start(), "badge log").state;
    const pub = buildPublicCase(theCase, state);
    expect(pub.files.map((f) => f.id)).toEqual(["CHAT_BREAKROOM_02", "CCTV_HALL_01", "LOG_BADGE_04"]);
    expect(pub.lockedCount).toBe(1);
    expect(JSON.stringify(pub)).not.toContain("MEMO_FRIDGE_03");
  });

  it("fills in solved redactions only", () => {
    let state = applySearch(theCase, start(), "jawbreaker").state;
    state = ok(applyRedaction(theCase, config, state, "r1", "mint", T0)).state;
    const pub = buildPublicCase(theCase, state);
    const chat = pub.files[0];
    const memo = pub.files[2];
    expect(chat.type === "chat" && chat.messages[1].text[1]).toEqual({ k: "redaction", id: "r1", v: "Chef Mint" });
    expect(memo.type === "memo" && memo.body.find((seg) => seg.k === "redaction")).toEqual({ k: "redaction", id: "r2" });
  });

  it("sends only the hints revealed so far", () => {
    const one = ok(applyHint(theCase, config, start(), T0)).state;
    const pub = buildPublicCase(theCase, one);
    expect(pub.hints).toEqual([{ text: "Check the hall camera." }]);
    expect(JSON.stringify(pub)).not.toContain("Compare the times");
  });

  it("adds the closing line only once solved", () => {
    expect(buildPublicCase(theCase, readyToAccuse()).closing).toBeUndefined();
    const solved = ok(applyAccusation(theCase, config, readyToAccuse(), RIGHT, T0 + SEC)).state;
    expect(buildPublicCase(theCase, solved).closing).toBe("The bark is back in the fridge.");
  });

  it("has no closing key when the case has no closing line", () => {
    const c = makeCase({ closing: undefined });
    const solved = { ...newRun(c, DATE, T0), solvedAt: T0 + SEC };
    expect("closing" in buildPublicCase(c, solved)).toBe(false);
  });
});

describe("buildBriefing", () => {
  it("shows the pitch and the size of the archive, but no evidence", () => {
    expect(buildBriefing(theCase, config)).toEqual({
      id: "mint-test",
      title: "The Test Ledger",
      tier: "quick",
      draft: false,
      briefing: "Someone raided the fridge.",
      limitSec: 300,
      fileCount: 4,
    });
  });

  it("passes the draft flag and a custom limit through", () => {
    const briefing = buildBriefing(makeCase({ draft: true, timeLimitSec: 420 }), config);
    expect(briefing.draft).toBe(true);
    expect(briefing.limitSec).toBe(420);
  });
});

describe("buildSolution", () => {
  it("returns the answer key with one reveal text per redaction", () => {
    expect(buildSolution(theCase)).toEqual({
      contradictions: [
        { claims: ["c1", "c2"], required: true },
        { claims: ["c4", "c2"], required: true },
        { claims: ["c3", "c5"], required: false, note: "The fridge was not full." },
      ],
      redactions: { r1: "Chef Mint", r2: "Lord Truffle", ghost: "Nobody" },
      accusation: { who: "Chef Mint", when: "2:18 PM" },
      explanation: "The camera caught him.",
    });
  });

  it("leaves out the explanation when there is none", () => {
    const c = makeCase({ solution: { accusation: { who: "Chef Mint", when: "2:18 PM" } } });
    expect(buildSolution(c)).toEqual({
      contradictions: [],
      redactions: {},
      accusation: { who: "Chef Mint", when: "2:18 PM" },
    });
  });

  it("returns copies, not the case's own objects", () => {
    const solution = buildSolution(theCase);
    expect(solution.accusation).not.toBe(theCase.solution.accusation);
    expect(solution.contradictions[0].claims).not.toBe(theCase.solution.contradictions[0].claims);
  });
});

describe("a full playthrough on frozen data", () => {
  it("solves the case without mutating the case or any earlier state", () => {
    // theCase and every state passed in are deep frozen, so a mutation would throw.
    let state = start();
    state = deepFreeze(ok(applyRedaction(theCase, config, state, "r1", "Nougat", T0 + 5 * SEC)).state);
    state = deepFreeze(ok(applyRedaction(theCase, config, state, "r1", "Chef Mint", T0 + 10 * SEC)).state);
    state = deepFreeze(ok(applyContradiction(theCase, config, state, "c1", "c2", T0 + 20 * SEC)).state);
    state = deepFreeze(applySearch(theCase, state, "Project Jawbreaker").state);
    state = deepFreeze(ok(applyHint(theCase, config, state, T0 + 30 * SEC)).state);
    state = deepFreeze(ok(applyContradiction(theCase, config, state, "c4", "c2", T0 + 40 * SEC)).state);
    state = deepFreeze(ok(applyAccusation(theCase, config, state, RIGHT, T0 + 50 * SEC)).state);

    expect(state).toEqual({
      v: 1,
      caseId: "mint-test",
      tier: "quick",
      date: DATE,
      startedAt: T0,
      penaltySec: 45,
      unlocked: ["MEMO_FRIDGE_03"],
      redactions: ["r1"],
      contradictions: ["c1|c2", "c2|c4"],
      hints: 1,
      guesses: "WRRRR",
      solvedAt: T0 + 50 * SEC,
    });
    const view = viewRun(theCase, config, state, T0 + 60 * SEC);
    expect(view.finalMs).toBe(95 * SEC);
    expect(view.ranked).toBe(true);
    buildPublicCase(theCase, state);
    buildSolution(theCase);
  });
});
