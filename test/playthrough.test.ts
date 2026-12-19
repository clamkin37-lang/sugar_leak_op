import { readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  applyAccusation,
  applyContradiction,
  applyHint,
  applyRedaction,
  applySearch,
  buildBriefing,
  buildPublicCase,
  canReveal,
  limitSecFor,
  newRun,
  toPublicHint,
  viewRun,
} from "@/lib/engine/game";
import type { EngineError } from "@/lib/engine/game";
import { parseMarkup, toPlainText } from "@/lib/engine/markup";
import { normalizeAnswer, normalizeKeyword, pairKey } from "@/lib/engine/normalize";
import { richTextsOf } from "@/lib/engine/public";
import { caseSchema, configSchema } from "@/lib/engine/schema";
import type { CaseData, CaseFile } from "@/lib/engine/schema";
import { buildSummary, formatClock } from "@/lib/engine/score";
import type { Inline, PublicCase, PublicFile, Rich, RunState } from "@/lib/engine/types";
import { rawCases } from "../content/cases/index";
import rawConfig from "../content/config.json";

/**
 * Plays every real case straight through the engine the way an honest player
 * would, and checks that nothing secret reaches the browser payload.
 * When a test here fails, the case file is usually the thing to fix.
 */

const config = configSchema.parse(rawConfig);
// The same list the game serves, so a new case is played here as soon as it is added there.
const cases = rawCases.map((raw) => caseSchema.parse(raw));

const T0 = 1_800_000_000_000;
const SEC = 1000;
const DATE = "2026-12-19";
// Written as an escape so this file never holds the character itself.
const EM_DASH = "\u2014";

// ---------------------------------------------------------------------------
// Reading the payload the way the browser would
// ---------------------------------------------------------------------------

/** Unwraps an engine result, failing the test with the engine's own message. */
function ok<T extends { ok: true }>(result: T | EngineError): T {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

/** Every markup field of a file as the browser receives it. */
function richFields(file: PublicFile): Rich[] {
  switch (file.type) {
    case "email":
      return [file.from, file.to, file.subject, file.body];
    case "chat":
      return file.messages.map((message) => message.text);
    case "cctv":
      return [file.caption];
    case "voicemail":
      return [file.from, file.to, file.transcript];
    case "log":
      return file.rows.flat();
    case "memo":
      return [file.body];
  }
}

/** Every text, token, bar and glitch tag in the open files, with claims opened up. */
function inlines(pub: PublicCase): Inline[] {
  return pub.files
    .flatMap(richFields)
    .flat()
    .flatMap((seg) => (seg.k === "claim" ? seg.c : [seg]));
}

function trayTokens(pub: PublicCase): string[] {
  return inlines(pub).flatMap((piece) => (piece.k === "token" ? [piece.v] : []));
}

function bars(pub: PublicCase): Extract<Inline, { k: "redaction" }>[] {
  return inlines(pub).flatMap((piece) => (piece.k === "redaction" ? [piece] : []));
}

function claimIds(pub: PublicCase): string[] {
  return pub.files
    .flatMap(richFields)
    .flat()
    .flatMap((seg) => (seg.k === "claim" ? [seg.id] : []));
}

/** Everything a player can read in an open file, one string per field. */
function readable(file: PublicFile): string[] {
  const out = [file.title, file.timestamp, file.watermark ?? "", ...richFields(file).map(toPlainText)];
  if (file.type === "chat") out.push(file.channel, ...file.messages.flatMap((line) => [line.author, line.time]));
  if (file.type === "cctv") out.push(file.camera);
  if (file.type === "voicemail") out.push(file.duration);
  if (file.type === "log") out.push(...file.columns);
  return out;
}

/** True when the keyword is written out, as whole words, somewhere in the open files. */
function isWritten(pub: PublicCase, keyword: string): boolean {
  const wanted = normalizeKeyword(keyword);
  if (wanted === "") return false;
  const wholeWords = new RegExp(`(?<![a-z0-9])${wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`);
  return pub.files.flatMap(readable).some((field) => wholeWords.test(normalizeKeyword(field)));
}

function accepts(c: CaseData, redactionId: string, guess: string): boolean {
  const answers = c.solution.redactions[redactionId] ?? [];
  return answers.some((answer) => normalizeAnswer(answer) === normalizeAnswer(guess));
}

// ---------------------------------------------------------------------------
// Playing honestly
// ---------------------------------------------------------------------------

/**
 * One move an honest player could make: search a word that is written in an
 * open file, or fill a black bar with a token from the tray.
 * Null when no such move is left.
 */
function honestMove(c: CaseData, run: RunState, now: number): RunState | null {
  const pub = buildPublicCase(c, run);
  // Searching comes first, so bars get filled with everything readable on the table.
  const open = new Set(pub.files.map((file) => file.id));
  for (const file of c.files) {
    const keyword = file.unlockKeywords.find((word) => isWritten(pub, word));
    if (open.has(file.id) || keyword === undefined) continue;
    const searched = applySearch(c, run, keyword);
    expect(searched.unlockedIds).toContain(file.id);
    return searched.state;
  }
  for (const bar of bars(pub)) {
    const guess = trayTokens(pub).find((token) => accepts(c, bar.id, token));
    if (bar.v !== undefined || guess === undefined) continue;
    const filled = ok(applyRedaction(c, config, run, bar.id, guess, now));
    expect(filled.result).toBe("correct");
    return filled.state;
  }
  return null;
}

/** Keeps making honest moves until none is left. */
function investigate(c: CaseData, start: RunState, now: number): RunState {
  let run = start;
  for (let next = honestMove(c, run, now); next !== null; next = honestMove(c, run, now)) run = next;
  return run;
}

/** Flags every required contradiction, checking first that the player can see both claims. */
function flagRequired(c: CaseData, start: RunState, now: number): RunState {
  let run = start;
  for (const entry of c.solution.contradictions.filter((pair) => pair.required)) {
    expect(claimIds(buildPublicCase(c, run))).toEqual(expect.arrayContaining(entry.claims));
    const flagged = ok(applyContradiction(c, config, run, entry.claims[0], entry.claims[1], now));
    expect(flagged.result).toBe("correct");
    run = flagged.state;
  }
  return run;
}

/** Two visible claims that are not a pair in the answer key. Null for a tiny case where every pair is one. */
function decoyPair(c: CaseData, pub: PublicCase): [string, string] | null {
  const real = new Set(c.solution.contradictions.map((entry) => pairKey(entry.claims[0], entry.claims[1])));
  const ids = claimIds(pub);
  for (const a of ids) for (const b of ids) if (a < b && !real.has(pairKey(a, b))) return [a, b];
  return null;
}

// ---------------------------------------------------------------------------
// What must never be in a payload
// ---------------------------------------------------------------------------

/** A string as it looks inside JSON.stringify output. */
function inJson(value: string): string {
  return JSON.stringify(value).slice(1, -1);
}

/** The plain text pieces of a file, as the parser cuts them. */
function textPieces(file: CaseFile): string[] {
  return richTextsOf(file)
    .flatMap(({ text }) => parseMarkup(text).segments)
    .flatMap((seg) => (seg.k === "claim" ? seg.c : [seg]))
    .flatMap((piece) => (piece.k === "text" ? [piece.v.trim()] : []));
}

/** Ids, titles and text of the files this run has not opened, minus anything the open side also says. */
function sealedEvidence(c: CaseData, run: RunState): string[] {
  const sealed = c.files.filter((file) => file.locked && !run.unlocked.includes(file.id));
  const saidOpenly = JSON.stringify([c.briefing, c.accusation, c.files.filter((file) => !sealed.includes(file))]);
  return sealed
    .flatMap((file) => [file.id, file.title, ...textPieces(file).filter((piece) => piece.length >= 12)])
    .map(inJson)
    .filter((piece) => !saidOpenly.includes(piece));
}

/** Every piece of text a hint carries: its text, and its title when it has one. */
function hintTexts(hint: CaseData["hints"][number]): string[] {
  if (typeof hint === "string") return [hint];
  return hint.title ? [hint.text, hint.title] : [hint.text];
}

/** Fails if a payload carries the answer key, a keyword list, an unused hint or sealed evidence. */
function expectNoSecrets(c: CaseData, run: RunState, json: string): void {
  // With the quotes, these match the JSON keys only, not the same word in a story.
  expect(json).not.toContain('"unlockKeywords"');
  expect(json).not.toContain('"solution"');
  const secrets = [
    ...c.files.filter((file) => file.unlockKeywords.length > 0).map((file) => JSON.stringify(file.unlockKeywords)),
    ...c.solution.contradictions.map((entry) => JSON.stringify(entry.claims)),
    ...c.solution.contradictions.flatMap((entry) => (entry.note ? [inJson(entry.note)] : [])),
    ...(c.solution.explanation ? [inJson(c.solution.explanation)] : []),
    ...c.hints.slice(run.hints).flatMap(hintTexts).map(inJson),
    ...sealedEvidence(c, run),
  ];
  for (const secret of secrets) expect(json).not.toContain(secret);
}

// ---------------------------------------------------------------------------
// The tests
// ---------------------------------------------------------------------------

describe("case list", () => {
  it("covers every case file in content/cases", () => {
    const onDisk = readdirSync(new URL("../content/cases", import.meta.url)).filter((name) => name.endsWith(".json"));
    // A file that was saved but never listed is not in the game, and check-cases cannot see it.
    expect(onDisk, "import the new case file in content/cases/index.ts and add it to the list there").toHaveLength(
      cases.length,
    );
  });

  it("uses the penalties from the brief", () => {
    expect(config.penalties).toEqual({ redaction: 15, contradiction: 30, accusation: 60, hint: 30 });
  });
});

describe.each(cases)("case $id", (c) => {
  const limitSec = limitSecFor(c, config);
  const lockedIds = c.files.filter((file) => file.locked).map((file) => file.id);
  const required = c.solution.contradictions.filter((entry) => entry.required);
  const start = newRun(c, DATE, T0);
  // Every file open, no bar filled. A shortcut for tests that are not about searching.
  const allOpen: RunState = { ...start, unlocked: lockedIds };
  // A wrong pair to flag. A case with only two claims has none, and the two tests that need one are skipped.
  const decoy = decoyPair(c, buildPublicCase(c, allOpen));
  const wrongPair = (): [string, string] => {
    if (decoy === null) throw new Error("Every pair of claims is in the answer key, so there is no wrong pair to try.");
    return decoy;
  };

  describe("honest playthrough", () => {
    it("is solvable using only what the open files show", () => {
      const first = buildPublicCase(c, start);
      expect(first.files.map((file) => file.id)).toEqual(c.files.filter((file) => !file.locked).map((file) => file.id));
      expect(first.lockedCount).toBe(lockedIds.length);
      if (required.length > 0) {
        const tooEarly = applyAccusation(c, config, start, c.solution.accusation, T0);
        expect(tooEarly).toMatchObject({ ok: false, code: "locked" });
      }

      // Read, search and fill until every file is open and every bar is lifted.
      const read = investigate(c, start, T0 + 60 * SEC);
      const afterReading = buildPublicCase(c, read);
      expect(afterReading.lockedCount, "a locked file has no keyword written in the open files").toBe(0);
      expect(
        bars(afterReading).filter((bar) => bar.v === undefined),
        "a black bar has no matching token in the open files",
      ).toEqual([]);
      expect(read.redactions.slice().sort()).toEqual(Object.keys(c.solution.redactions).sort());
      expect(read.penaltySec).toBe(0);

      const flagged = flagRequired(c, read, T0 + 90 * SEC);
      expect(viewRun(c, config, flagged, T0 + 90 * SEC).canAccuse).toBe(true);

      // The player answers from the form the browser was given.
      for (const question of buildPublicCase(c, flagged).accusation.questions) {
        expect(question.options).toContain(c.solution.accusation[question.id]);
      }
      const elapsedMs = (limitSec * SEC) / 2;
      const verdict = ok(applyAccusation(c, config, flagged, c.solution.accusation, T0 + elapsedMs));
      expect(verdict.result).toBe("correct");

      const view = viewRun(c, config, verdict.state, T0 + elapsedMs + 30 * SEC);
      expect(view).toMatchObject({ solved: true, ranked: true, melted: false, penaltySec: 0 });
      expect(view).toMatchObject({ elapsedMs, finalMs: elapsedMs });
      expect(view.remainingSec).toBe(Math.ceil(limitSec / 2));
      expect(view.guesses).toMatch(/^R+$/);
      expect(view.progress.files).toEqual({ open: c.files.length, total: c.files.length });

      const summary = buildSummary(c, config, verdict.state, 1);
      expect(summary).toMatchObject({ ranked: true, penaltySec: 0, elapsedMs, finalMs: elapsedMs });
      const [headline, result, emojiRow] = summary.shareText.split("\n");
      expect(headline).toBe(`${config.gameName} #1`);
      expect(result).toContain(formatClock(elapsedMs));
      expect(emojiRow).toBe(config.share.right.repeat(view.guesses.length));
      expect(summary.closing).toBe(c.closing);
      expect(buildPublicCase(c, verdict.state).closing).toBe(c.closing);
    });
  });

  describe("leak checks", () => {
    it("sends no evidence before a run starts", () => {
      const briefing = buildBriefing(c, config);
      const fields = ["briefing", "draft", "fileCount", "id", "limitSec", "tier", "title"];
      expect(Object.keys(briefing).sort()).toEqual(fields);
      expectNoSecrets(c, start, JSON.stringify(briefing));
    });

    it("keeps sealed files, keywords, unused hints and the answer key out of the payload", () => {
      const atStart = sealedEvidence(c, start);
      expect(atStart.length > 0).toBe(lockedIds.length > 0);
      expect(buildPublicCase(c, start)).not.toHaveProperty("closing");

      // Checked at the start and again after every honest move, while some files are still sealed.
      for (let run: RunState | null = start; run !== null; run = honestMove(c, run, T0)) {
        expectNoSecrets(c, run, JSON.stringify(buildPublicCase(c, run)));
      }

      // The same strings do show up once the files are open, so the check above is not an empty one.
      const opened = JSON.stringify(buildPublicCase(c, allOpen));
      for (const secret of atStart) expect(opened).toContain(secret);
    });

    it("shows a redaction's text only after that redaction is solved", () => {
      const before = bars(buildPublicCase(c, allOpen));
      expect([...new Set(before.map((bar) => bar.id))].sort()).toEqual(Object.keys(c.solution.redactions).sort());
      for (const bar of before) expect(Object.keys(bar).sort()).toEqual(["id", "k"]);

      for (const [id, answers] of Object.entries(c.solution.redactions)) {
        const solved = ok(applyRedaction(c, config, allOpen, id, answers[0], T0));
        expect(solved).toMatchObject({ result: "correct", reveal: answers[0] });
        for (const bar of bars(buildPublicCase(c, solved.state))) {
          expect(bar.v).toBe(bar.id === id ? answers[0] : undefined);
        }
      }
    });
  });

  describe("penalties and the melt", () => {
    it.runIf(Object.keys(c.solution.redactions).length > 0)("adds 15 seconds for a wrong redaction", () => {
      const pub = buildPublicCase(c, allOpen);
      const [id] = Object.keys(c.solution.redactions);
      const wrongToken = trayTokens(pub).find((token) => !accepts(c, id, token)) ?? "Nobody";
      const miss = ok(applyRedaction(c, config, allOpen, id, wrongToken, T0));
      expect(miss).toMatchObject({ result: "wrong", addedPenaltySec: 15 });
      expect(miss).not.toHaveProperty("reveal");
      expect(miss.state.penaltySec).toBe(15);
      expect(bars(buildPublicCase(c, miss.state)).filter((bar) => bar.v !== undefined)).toEqual([]);
    });

    it.runIf(decoy !== null)("adds 30 seconds for a wrong contradiction", () => {
      const [a, b] = wrongPair();
      const miss = ok(applyContradiction(c, config, allOpen, a, b, T0));
      expect(miss).toMatchObject({ result: "wrong", addedPenaltySec: 30 });
      expect(miss.state.penaltySec).toBe(30);
      expect(miss.state.contradictions).toEqual([]);
    });

    it("adds 60 seconds for a wrong accusation and never says which answer was off", () => {
      const ready = flagRequired(c, allOpen, T0);
      for (const question of c.accusation.questions) {
        const right = c.solution.accusation[question.id];
        for (const option of question.options.filter((choice) => choice !== right)) {
          const miss = ok(applyAccusation(c, config, ready, { ...c.solution.accusation, [question.id]: option }, T0));
          expect(miss).toMatchObject({ result: "wrong", addedPenaltySec: 60 });
          expect(miss.state).toMatchObject({ penaltySec: 60, solvedAt: null });
          expect(Object.keys(miss).sort()).toEqual(["addedPenaltySec", "ok", "result", "state"]);
        }
      }
    });

    it.runIf(c.hints.length > 0)("adds 30 seconds for a hint", () => {
      const hinted = ok(applyHint(c, config, start, T0));
      expect(hinted).toMatchObject({ hints: [toPublicHint(c.hints[0])], addedPenaltySec: 30 });
      expect(hinted.state).toMatchObject({ penaltySec: 30, hints: 1, guesses: "" });
      expect(buildPublicCase(c, hinted.state).hints).toEqual([toPublicHint(c.hints[0])]);
    });

    it.runIf(decoy !== null)("melts under enough penalties, and a later solve is unranked", () => {
      const [a, b] = wrongPair();
      // Wrong flags only. The clock itself never moves, so the penalties alone eat the time.
      let run = allOpen;
      for (let miss = 0; miss < Math.ceil(limitSec / 30); miss++) {
        expect(viewRun(c, config, run, T0).melted).toBe(false);
        run = ok(applyContradiction(c, config, run, a, b, T0)).state;
      }
      expect(viewRun(c, config, run, T0)).toMatchObject({ melted: true, remainingSec: 0, solved: false, ranked: null });
      expect(canReveal(c, config, run, T0)).toBe(true);

      // A melted run can keep playing. It just does not rank.
      const solveAt = T0 + 10 * SEC;
      const verdict = ok(applyAccusation(c, config, flagRequired(c, run, T0), c.solution.accusation, solveAt));
      expect(verdict.result).toBe("correct");
      expect(viewRun(c, config, verdict.state, solveAt)).toMatchObject({ solved: true, ranked: false, melted: true });
      const summary = buildSummary(c, config, verdict.state, 1);
      expect(summary.ranked).toBe(false);
      expect(summary.finalMs).toBeGreaterThan(limitSec * SEC);
    });
  });

  describe("fairness", () => {
    it("gives every accusation question exactly one right option", () => {
      for (const question of c.accusation.questions) {
        const right = normalizeAnswer(c.solution.accusation[question.id]);
        const matching = question.options.filter((option) => normalizeAnswer(option) === right);
        expect(matching, `question "${question.id}"`).toHaveLength(1);
      }
    });

    it("keeps every contradiction in the answer key inside files that can be opened", () => {
      const read = investigate(c, start, T0);
      const visible = claimIds(buildPublicCase(c, read));
      for (const entry of c.solution.contradictions) {
        expect(visible).toEqual(expect.arrayContaining(entry.claims));
        // Optional pairs are fair flags too: accepted, never charged, and marked as optional.
        const flagged = ok(applyContradiction(c, config, read, entry.claims[0], entry.claims[1], T0));
        expect(flagged).toMatchObject({ result: "correct", required: entry.required, addedPenaltySec: 0 });
      }
    });

    it("has no em dash anywhere", () => {
      expect(JSON.stringify(c)).not.toContain(EM_DASH);
    });

    it("has clean markup in every text field", () => {
      const issues = c.files.flatMap((file) =>
        richTextsOf(file).flatMap(({ where, text }) =>
          parseMarkup(text).issues.map((issue) => `${file.id}, ${where}: ${issue.message}`),
        ),
      );
      expect(issues).toEqual([]);
      // The parser lets a bar with no closing bracket through as plain text, so look for it here.
      expect(c.files.flatMap(textPieces).filter((piece) => piece.includes("[REDACTED"))).toEqual([]);
    });
  });
});
