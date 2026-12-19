import { parseMarkup, summarizeMarkup } from "./markup";
import { keywordKey, normalizeAnswer, pairKey, splitPairKey } from "./normalize";
import { richTextsOf, toPublicFile } from "./public";
import type { CaseData, CaseFile, CaseHint, GameConfig } from "./schema";
import type { CaseBriefing, GuessResult, PublicCase, PublicHint, PublicSolution, RunState, RunView } from "./types";

/**
 * The game rules as pure functions. Time is always passed in as `now`
 * (ms since epoch) and the input state is never changed: every action
 * returns a new RunState. Nothing here needs Node, so the UI can import it.
 *
 * Every apply function takes `now` so the route handlers call them all the
 * same way, even where the rule itself does not depend on the clock.
 */

export type EngineError = { ok: false; code: string; message: string };

function fail(code: string, message: string): EngineError {
  return { ok: false, code, message };
}

const CASE_CLOSED = "This case is closed. The wrapper is sealed.";

// ---------------------------------------------------------------------------
// Per-case index
// ---------------------------------------------------------------------------

/** Where each claim and redaction lives, so guesses can be limited to open files. */
type CaseIndex = { claims: Map<string, string[]>; redactions: Map<string, string[]> };

// Parsing every file on every guess would be wasteful. Cases never change
// after loading, so the index is built once per case object.
const indexCache = new WeakMap<CaseData, CaseIndex>();

function addTo(map: Map<string, string[]>, id: string, fileId: string): void {
  const list = map.get(id);
  if (!list) map.set(id, [fileId]);
  else if (!list.includes(fileId)) list.push(fileId);
}

function indexFor(c: CaseData): CaseIndex {
  const cached = indexCache.get(c);
  if (cached) return cached;
  const index: CaseIndex = { claims: new Map(), redactions: new Map() };
  for (const file of c.files) {
    for (const { text } of richTextsOf(file)) {
      const found = summarizeMarkup(parseMarkup(text).segments);
      for (const claim of found.claims) addTo(index.claims, claim.id, file.id);
      for (const id of found.redactions) addTo(index.redactions, id, file.id);
    }
  }
  indexCache.set(c, index);
  return index;
}

function openFileIds(c: CaseData, state: RunState): Set<string> {
  return new Set(openFiles(c, state).map((file) => file.id));
}

function inOpenFile(fileIds: string[] | undefined, open: Set<string>): boolean {
  return fileIds !== undefined && fileIds.some((id) => open.has(id));
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Copies the arrays too, so a caller changing the result cannot reach the input. */
function copyState(state: RunState): RunState {
  return {
    ...state,
    unlocked: [...state.unlocked],
    redactions: [...state.redactions],
    contradictions: [...state.contradictions],
  };
}

/**
 * The most guess letters a run keeps. The signed token refuses a longer
 * string, so past this point a guess still scores (progress and penalties
 * apply) but adds no letter. Only someone hammering guesses gets here.
 */
export const MAX_GUESSES = 500;

function addGuess(guesses: string, letter: "R" | "W"): string {
  return guesses.length < MAX_GUESSES ? `${guesses}${letter}` : guesses;
}

function withRightGuess(state: RunState): RunState {
  return { ...copyState(state), guesses: addGuess(state.guesses, "R") };
}

function withWrongGuess(state: RunState, penaltySec: number): RunState {
  return { ...copyState(state), guesses: addGuess(state.guesses, "W"), penaltySec: state.penaltySec + penaltySec };
}

/** Accepted answers for a redaction. Own keys only, so an id like "constructor" finds nothing. */
function acceptedAnswers(c: CaseData, redactionId: string): string[] | undefined {
  return Object.hasOwn(c.solution.redactions, redactionId) ? c.solution.redactions[redactionId] : undefined;
}

function requiredKeys(c: CaseData): string[] {
  return c.solution.contradictions
    .filter((entry) => entry.required)
    .map((entry) => pairKey(entry.claims[0], entry.claims[1]));
}

function allRequiredFlagged(c: CaseData, state: RunState): boolean {
  return requiredKeys(c).every((key) => state.contradictions.includes(key));
}

// ---------------------------------------------------------------------------
// Reading a run
// ---------------------------------------------------------------------------

/** The case's own time limit when it has one, otherwise its tier's. */
export function limitSecFor(c: CaseData, config: GameConfig): number {
  if (c.timeLimitSec !== undefined) return c.timeLimitSec;
  const tier = config.tiers.find((entry) => entry.id === c.tier);
  if (!tier) throw new Error(`Case "${c.id}" uses tier "${c.tier}", which is not in the config.`);
  return tier.timeLimitSec;
}

export function newRun(c: CaseData, date: string, now: number): RunState {
  return {
    v: 1,
    caseId: c.id,
    tier: c.tier,
    date,
    startedAt: now,
    penaltySec: 0,
    unlocked: [],
    redactions: [],
    contradictions: [],
    hints: 0,
    guesses: "",
    solvedAt: null,
  };
}

/** Files the player can read right now, in case order. */
export function openFiles(c: CaseData, state: RunState): CaseFile[] {
  return c.files.filter((file) => !file.locked || state.unlocked.includes(file.id));
}

/** A hint as the browser gets it. A hint written as plain text has no title and no picture. */
export function toPublicHint(hint: CaseHint): PublicHint {
  if (typeof hint === "string") return { text: hint };
  return {
    text: hint.text,
    ...(hint.title !== undefined ? { title: hint.title } : {}),
    ...(hint.icon !== undefined ? { icon: hint.icon } : {}),
  };
}

/** The first `count` hints, in order. The rest never leave the server. */
export function revealedHints(c: CaseData, count: number): PublicHint[] {
  return c.hints.slice(0, Math.max(0, count)).map(toPublicHint);
}

/** Solved redaction id to the text shown in its place (the first accepted answer). */
export function revealedRedactions(c: CaseData, state: RunState): Record<string, string> {
  const revealed: Record<string, string> = {};
  for (const id of state.redactions) {
    const accepted = acceptedAnswers(c, id);
    if (accepted) revealed[id] = accepted[0];
  }
  return revealed;
}

export function viewRun(c: CaseData, config: GameConfig, state: RunState, now: number): RunView {
  const limitSec = limitSecFor(c, config);
  const limitMs = limitSec * 1000;
  const penaltyMs = state.penaltySec * 1000;
  const solved = state.solvedAt !== null;
  // The clock stops at the moment of the solve.
  const elapsedMs = Math.max(0, (state.solvedAt ?? now) - state.startedAt);
  const remainingMs = limitMs - elapsedMs - penaltyMs;
  const finalMs = elapsedMs + penaltyMs;
  // A solve that lands exactly on the limit still counts.
  const ranked = finalMs <= limitMs;
  const required = requiredKeys(c);

  return {
    caseId: state.caseId,
    tier: state.tier,
    date: state.date,
    startedAt: state.startedAt,
    limitSec,
    penaltySec: state.penaltySec,
    remainingSec: Math.max(0, Math.ceil(remainingMs / 1000)),
    melted: solved ? !ranked : remainingMs <= 0,
    solved,
    solvedAt: state.solvedAt,
    elapsedMs: solved ? elapsedMs : null,
    finalMs: solved ? finalMs : null,
    ranked: solved ? ranked : null,
    redactions: [...state.redactions],
    contradictions: state.contradictions.map(splitPairKey),
    hintsUsed: state.hints,
    hintsTotal: c.hints.length,
    guesses: state.guesses,
    canAccuse: required.every((key) => state.contradictions.includes(key)),
    progress: {
      contradictions: {
        found: required.filter((key) => state.contradictions.includes(key)).length,
        required: required.length,
      },
      redactions: { found: state.redactions.length, total: Object.keys(c.solution.redactions).length },
      files: { open: openFiles(c, state).length, total: c.files.length },
    },
  };
}

/** The case as the browser may see it for this run. Locked files are left out entirely. */
export function buildPublicCase(c: CaseData, state: RunState): PublicCase {
  const revealed = revealedRedactions(c, state);
  const open = openFiles(c, state);
  return {
    id: c.id,
    title: c.title,
    tier: c.tier,
    draft: c.draft,
    briefing: c.briefing,
    files: open.map((file) => toPublicFile(file, revealed)),
    lockedCount: c.files.length - open.length,
    hints: revealedHints(c, state.hints),
    accusation: { questions: c.accusation.questions },
    ...(state.solvedAt !== null && c.closing ? { closing: c.closing } : {}),
  };
}

/** What anyone may see before a run starts. No evidence. */
export function buildBriefing(c: CaseData, config: GameConfig): CaseBriefing {
  return {
    id: c.id,
    title: c.title,
    tier: c.tier,
    draft: c.draft,
    briefing: c.briefing,
    limitSec: limitSecFor(c, config),
    fileCount: c.files.length,
  };
}

/** The answer key. Callers must check `canReveal` first. */
export function buildSolution(c: CaseData): PublicSolution {
  const redactions: Record<string, string> = {};
  for (const [id, accepted] of Object.entries(c.solution.redactions)) redactions[id] = accepted[0];
  return {
    contradictions: c.solution.contradictions.map((entry) => ({
      claims: [entry.claims[0], entry.claims[1]],
      required: entry.required,
      ...(entry.note ? { note: entry.note } : {}),
    })),
    redactions,
    accusation: { ...c.solution.accusation },
    ...(c.solution.explanation ? { explanation: c.solution.explanation } : {}),
  };
}

/** The solution may be shown once the case is solved or the clock has melted. */
export function canReveal(c: CaseData, config: GameConfig, state: RunState, now: number): boolean {
  const view = viewRun(c, config, state, now);
  return view.solved || view.melted;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Unlocks every still-locked file with an exact keyword match. Free, and allowed after the solve.
 * Capitals, spaces, underscores and hyphens do not count (PB07, PB-07 and "pb 07" agree), but the
 * rest must match letter for letter: a near miss or a misspelling opens nothing and costs nothing.
 */
export function applySearch(
  c: CaseData,
  state: RunState,
  query: string,
): { state: RunState; unlockedIds: string[] } {
  const wanted = keywordKey(query);
  const unlockedIds: string[] = [];
  if (wanted !== "") {
    for (const file of c.files) {
      if (!file.locked || state.unlocked.includes(file.id)) continue;
      if (file.unlockKeywords.some((keyword) => keywordKey(keyword) === wanted)) unlockedIds.push(file.id);
    }
  }
  const next = copyState(state);
  next.unlocked.push(...unlockedIds);
  return { state: next, unlockedIds };
}

export function applyRedaction(
  c: CaseData,
  config: GameConfig,
  state: RunState,
  redactionId: string,
  guess: string,
  _now: number,
):
  | { ok: true; state: RunState; result: GuessResult; reveal?: string; addedPenaltySec: number }
  | EngineError {
  if (state.solvedAt !== null) return fail("solved", CASE_CLOSED);
  const accepted = acceptedAnswers(c, redactionId);
  // A bar inside a locked file is treated as unknown, so nobody can probe sealed evidence.
  if (!accepted || !inOpenFile(indexFor(c).redactions.get(redactionId), openFileIds(c, state))) {
    return fail("unknown_redaction", "That black bar is not in any file you have open.");
  }
  const reveal = accepted[0];
  if (state.redactions.includes(redactionId)) {
    return { ok: true, state: copyState(state), result: "already", reveal, addedPenaltySec: 0 };
  }
  const wanted = normalizeAnswer(guess);
  if (accepted.some((answer) => normalizeAnswer(answer) === wanted)) {
    const next = withRightGuess(state);
    next.redactions.push(redactionId);
    return { ok: true, state: next, result: "correct", reveal, addedPenaltySec: 0 };
  }
  const added = config.penalties.redaction;
  return { ok: true, state: withWrongGuess(state, added), result: "wrong", addedPenaltySec: added };
}

export function applyContradiction(
  c: CaseData,
  config: GameConfig,
  state: RunState,
  a: string,
  b: string,
  _now: number,
):
  | {
      ok: true;
      state: RunState;
      result: GuessResult;
      claims: [string, string];
      /**
       * Set when the result is "correct" or "already". False for a real
       * contradiction the case does not need, which leaves the progress count as it was.
       */
      required?: boolean;
      addedPenaltySec: number;
    }
  | EngineError {
  if (state.solvedAt !== null) return fail("solved", CASE_CLOSED);
  if (a === b) return fail("same_claim", "Pick two different statements.");
  const index = indexFor(c);
  const open = openFileIds(c, state);
  // Claims in locked files count as unknown, same as redactions.
  if (!inOpenFile(index.claims.get(a), open) || !inOpenFile(index.claims.get(b), open)) {
    return fail("unknown_claim", "One of those statements is not in your open files.");
  }
  const key = pairKey(a, b);
  const claims = splitPairKey(key);
  const entry = c.solution.contradictions.find((item) => pairKey(item.claims[0], item.claims[1]) === key);
  if (state.contradictions.includes(key)) {
    // Only says so about a pair the player has already flagged, so nothing new is given away.
    const required = entry ? { required: entry.required } : {};
    return { ok: true, state: copyState(state), result: "already", claims, ...required, addedPenaltySec: 0 };
  }
  if (entry) {
    const next = withRightGuess(state);
    next.contradictions.push(key);
    return { ok: true, state: next, result: "correct", claims, required: entry.required, addedPenaltySec: 0 };
  }
  const added = config.penalties.contradiction;
  return { ok: true, state: withWrongGuess(state, added), result: "wrong", claims, addedPenaltySec: added };
}

/** True when there is exactly one answer per question and each is one of that question's options. */
function answersAreValid(c: CaseData, answers: Record<string, string>): boolean {
  if (typeof answers !== "object" || answers === null) return false;
  const questions = c.accusation.questions;
  if (Object.keys(answers).length !== questions.length) return false;
  return questions.every((question) => {
    if (!Object.hasOwn(answers, question.id)) return false;
    const answer: unknown = answers[question.id];
    return typeof answer === "string" && question.options.includes(answer);
  });
}

export function applyAccusation(
  c: CaseData,
  config: GameConfig,
  state: RunState,
  answers: Record<string, string>,
  now: number,
): { ok: true; state: RunState; result: "correct" | "wrong"; addedPenaltySec: number } | EngineError {
  if (state.solvedAt !== null) return fail("solved", CASE_CLOSED);
  if (!allRequiredFlagged(c, state)) {
    return fail("locked", "Not yet. Flag every contradiction before you name names.");
  }
  if (!answersAreValid(c, answers)) {
    return fail("invalid_answers", "Answer every question with one of the listed choices.");
  }
  const correct = c.accusation.questions.every((question) => {
    if (!Object.hasOwn(c.solution.accusation, question.id)) return false;
    return normalizeAnswer(answers[question.id]) === normalizeAnswer(c.solution.accusation[question.id]);
  });
  if (correct) {
    return { ok: true, state: { ...withRightGuess(state), solvedAt: now }, result: "correct", addedPenaltySec: 0 };
  }
  // The result never says which answer was off.
  const added = config.penalties.accusation;
  return { ok: true, state: withWrongGuess(state, added), result: "wrong", addedPenaltySec: added };
}

export function applyHint(
  c: CaseData,
  config: GameConfig,
  state: RunState,
  _now: number,
): { ok: true; state: RunState; hints: PublicHint[]; addedPenaltySec: number } | EngineError {
  if (state.solvedAt !== null) return fail("solved", CASE_CLOSED);
  if (state.hints >= c.hints.length) return fail("no_hints", "No traces left. The trail has gone cold.");
  const added = config.penalties.hint;
  const hints = state.hints + 1;
  // Hints cost time but are not guesses, so the share row stays untouched.
  const next: RunState = { ...copyState(state), hints, penaltySec: state.penaltySec + added };
  return { ok: true, state: next, hints: revealedHints(c, hints), addedPenaltySec: added };
}
