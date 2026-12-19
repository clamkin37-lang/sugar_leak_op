import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { newRun } from "./game";
import { badgeFor, buildShareText, buildSummary, emojiRow, formatClock } from "./score";
import { caseSchema, configSchema } from "./schema";
import type { CaseData } from "./schema";
import type { RunState } from "./types";

const T0 = 1_800_000_000_000;
const SEC = 1000;
const share = { right: "🍬", wrong: "💥" };

const config = configSchema.parse({
  gameName: "Operation Sugar Leak",
  launchDate: "2026-12-19",
  tiers: [
    { id: "quick", label: "Quick to Melt", timeLimitSec: 300 },
    { id: "chewy", label: "Chewy", timeLimitSec: 600 },
  ],
  penalties: { redaction: 15, contradiction: 30, accusation: 60, hint: 30 },
  rankBadges: [
    { maxRank: 1, label: "Chief Investigator" },
    { maxRank: 3, label: "Master Detective" },
    { maxRank: 10, label: "Senior Detective" },
    { maxRank: null, label: "Detective" },
  ],
  hintTraces: ["Sticky fingerprint"],
  share,
});

type CaseInput = z.input<typeof caseSchema>;

function makeCase(overrides: Partial<CaseInput> = {}): CaseData {
  return caseSchema.parse({
    id: "mint-test",
    title: "The Test Ledger",
    tier: "quick",
    briefing: "Someone raided the fridge.",
    files: [{ id: "MEMO_01", type: "memo", title: "Memo", timestamp: "1:00 PM", body: "Nothing to see." }],
    accusation: { questions: [{ id: "who", prompt: "Who?", options: ["Chef Mint", "Nougat"] }] },
    solution: { accusation: { who: "Chef Mint" } },
    closing: "The bark is back in the fridge.",
    ...overrides,
  });
}

function solvedRun(c: CaseData, elapsedSec: number, penaltySec: number, guesses: string): RunState {
  return { ...newRun(c, "2026-12-19", T0), solvedAt: T0 + elapsedSec * SEC, penaltySec, guesses };
}

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(222_000)).toBe("3:42");
    expect(formatClock(7_000)).toBe("0:07");
    expect(formatClock(720_000)).toBe("12:00");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(60_000)).toBe("1:00");
  });

  it("keeps counting minutes past an hour", () => {
    expect(formatClock(3_785_000)).toBe("63:05");
  });

  it("rounds down to whole seconds", () => {
    expect(formatClock(999)).toBe("0:00");
    expect(formatClock(59_999)).toBe("0:59");
    expect(formatClock(222_999)).toBe("3:42");
  });

  it("treats negative input as zero", () => {
    expect(formatClock(-1)).toBe("0:00");
    expect(formatClock(-90_000)).toBe("0:00");
  });
});

describe("emojiRow", () => {
  it("maps each guess to its emoji, in order", () => {
    expect(emojiRow("RWR", share)).toBe("🍬💥🍬");
    expect(emojiRow("WWWR", share)).toBe("💥💥💥🍬");
  });

  it("is empty for no guesses", () => {
    expect(emojiRow("", share)).toBe("");
  });

  it("skips letters it does not know", () => {
    expect(emojiRow("RxW?", share)).toBe("🍬💥");
  });

  it("uses whatever the config supplies", () => {
    expect(emojiRow("RW", { right: "[ok]", wrong: "[no]" })).toBe("[ok][no]");
  });
});

describe("badgeFor", () => {
  const badges = config.rankBadges;

  it("gives the first badge whose maxRank covers the rank", () => {
    expect(badgeFor(1, badges)).toBe("Chief Investigator");
    expect(badgeFor(2, badges)).toBe("Master Detective");
    expect(badgeFor(3, badges)).toBe("Master Detective");
    expect(badgeFor(4, badges)).toBe("Senior Detective");
    expect(badgeFor(10, badges)).toBe("Senior Detective");
  });

  it("gives the catch-all badge to everyone else", () => {
    expect(badgeFor(11, badges)).toBe("Detective");
    expect(badgeFor(5000, badges)).toBe("Detective");
  });

  it("finds the catch-all badge even when it is not listed last", () => {
    const shuffled = [
      { maxRank: null, label: "Detective" },
      { maxRank: 3, label: "Master Detective" },
    ];
    expect(badgeFor(2, shuffled)).toBe("Master Detective");
    expect(badgeFor(9, shuffled)).toBe("Detective");
  });

  it("falls back to the last badge when there is no catch-all", () => {
    const noCatchAll = [
      { maxRank: 1, label: "Chief Investigator" },
      { maxRank: 3, label: "Master Detective" },
    ];
    expect(badgeFor(3, noCatchAll)).toBe("Master Detective");
    expect(badgeFor(40, noCatchAll)).toBe("Master Detective");
  });
});

describe("buildShareText", () => {
  const base = {
    gameName: "Operation Sugar Leak",
    dayNumber: 1,
    tierLabel: "Quick to Melt",
    finalMs: 222_000,
    penaltySec: 30,
    ranked: true,
    guesses: "RWR",
    share,
  };

  it("builds the three lines", () => {
    expect(buildShareText(base)).toBe(
      "Operation Sugar Leak #1\nQuick to Melt: solved in 3:42 (+0:30 in penalties)\n🍬💥🍬",
    );
  });

  it("leaves out the penalties when there are none", () => {
    expect(buildShareText({ ...base, penaltySec: 0, guesses: "RR" })).toBe(
      "Operation Sugar Leak #1\nQuick to Melt: solved in 3:42\n🍬🍬",
    );
  });

  it("says so when the solve came after the melt", () => {
    expect(buildShareText({ ...base, finalMs: 432_000, penaltySec: 0, ranked: false, guesses: "R" })).toBe(
      "Operation Sugar Leak #1\nQuick to Melt: solved after the melt in 7:12\n🍬",
    );
  });

  it("still lists penalties after the melt", () => {
    const text = buildShareText({ ...base, finalMs: 432_000, penaltySec: 90, ranked: false });
    expect(text.split("\n")[1]).toBe("Quick to Melt: solved after the melt in 7:12 (+1:30 in penalties)");
  });

  it("uses the day number and tier label it is given", () => {
    const text = buildShareText({ ...base, dayNumber: 42, tierLabel: "Hard to Crack" });
    expect(text.split("\n")[0]).toBe("Operation Sugar Leak #42");
    expect(text.split("\n")[1]).toMatch(/^Hard to Crack: /);
  });

  it("has no em dash and no link", () => {
    for (const ranked of [true, false]) {
      const text = buildShareText({ ...base, ranked });
      expect(text).not.toContain("\u2014");
      expect(text).not.toMatch(/https?:|www\./);
      expect(text.split("\n")).toHaveLength(3);
    }
  });
});

describe("buildSummary", () => {
  it("throws when the run is not solved", () => {
    const c = makeCase();
    expect(() => buildSummary(c, config, newRun(c, "2026-12-19", T0), 1)).toThrow(/not solved/);
  });

  it("throws when the tier is not in the config", () => {
    const c = makeCase({ tier: "mystery" });
    expect(() => buildSummary(c, config, solvedRun(c, 10, 0, "R"), 1)).toThrow(/mystery/);
  });

  it("sums up a ranked solve", () => {
    const c = makeCase();
    expect(buildSummary(c, config, solvedRun(c, 192, 30, "RWR"), 1)).toEqual({
      elapsedMs: 192_000,
      penaltySec: 30,
      finalMs: 222_000,
      ranked: true,
      shareText: "Operation Sugar Leak #1\nQuick to Melt: solved in 3:42 (+0:30 in penalties)\n🍬💥🍬",
      closing: "The bark is back in the fridge.",
    });
  });

  it("sums up a solve after the melt", () => {
    const c = makeCase();
    const summary = buildSummary(c, config, solvedRun(c, 432, 0, "R"), 7);
    expect(summary.ranked).toBe(false);
    expect(summary.finalMs).toBe(432_000);
    expect(summary.shareText).toBe("Operation Sugar Leak #7\nQuick to Melt: solved after the melt in 7:12\n🍬");
  });

  it("ranks a solve that lands exactly on the limit, and not one past it", () => {
    const c = makeCase();
    expect(buildSummary(c, config, solvedRun(c, 240, 60, "WR"), 1).ranked).toBe(true);
    const over = { ...solvedRun(c, 240, 60, "WR"), solvedAt: T0 + 240 * SEC + 1 };
    expect(buildSummary(c, config, over, 1).ranked).toBe(false);
  });

  it("is unranked when penalties alone push it past the limit", () => {
    const c = makeCase();
    const summary = buildSummary(c, config, solvedRun(c, 200, 120, "WWR"), 1);
    expect(summary.elapsedMs).toBe(200_000);
    expect(summary.finalMs).toBe(320_000);
    expect(summary.ranked).toBe(false);
  });

  it("uses the label of the case's tier and the case's own time limit", () => {
    const chewy = makeCase({ tier: "chewy" });
    const slow = buildSummary(chewy, config, solvedRun(chewy, 432, 0, "R"), 2);
    expect(slow.ranked).toBe(true);
    expect(slow.shareText.split("\n")[1]).toBe("Chewy: solved in 7:12");

    const short = makeCase({ timeLimitSec: 60 });
    expect(buildSummary(short, config, solvedRun(short, 61, 0, "R"), 2).ranked).toBe(false);
  });

  it("has no closing key when the case has no closing line", () => {
    const c = makeCase({ closing: undefined });
    expect("closing" in buildSummary(c, config, solvedRun(c, 10, 0, "R"), 1)).toBe(false);
  });

  it("does not change the run it is given", () => {
    const c = makeCase();
    const state = Object.freeze(solvedRun(c, 100, 15, "WR"));
    const copy = structuredClone(state);
    buildSummary(c, config, state, 1);
    expect(state).toEqual(copy);
  });
});
