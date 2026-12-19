import type { AccusationQuestion, HintIcon } from "./schema";

/**
 * Shared types for the game engine, the API and the UI.
 * Nothing in this file carries secrets. Everything here is safe to send to the browser.
 */

// ---------------------------------------------------------------------------
// Parsed markup
// ---------------------------------------------------------------------------

/** One inline piece of parsed markup. */
export type Inline =
  /** Plain text. May contain line breaks. */
  | { k: "text"; v: string }
  /** A clue token, written `[[Chef Mint]]`. */
  | { k: "token"; v: string }
  /** A redaction, written `[REDACTED:r1]`. `v` is present only once it is solved. */
  | { k: "redaction"; id: string; v?: string }
  /** An audio glitch tag, written `[STATIC]`. `v` is the text without brackets. */
  | { k: "glitch"; v: string };

/** A claim, written `{{c1|I was in the lobby}}`. Claims cannot nest. */
export type Claim = { k: "claim"; id: string; c: Inline[] };

export type Segment = Inline | Claim;

/** A text field after markup parsing. */
export type Rich = Segment[];

// ---------------------------------------------------------------------------
// Files as the browser sees them
// ---------------------------------------------------------------------------

type PublicFileBase = {
  id: string;
  title: string;
  timestamp: string;
  watermark?: string;
};

export type PublicEmail = PublicFileBase & { type: "email"; from: Rich; to: Rich; subject: Rich; body: Rich };
export type PublicChat = PublicFileBase & {
  type: "chat";
  channel: string;
  messages: { author: string; time: string; text: Rich }[];
};
export type PublicCctv = PublicFileBase & { type: "cctv"; camera: string; image: string; caption: Rich };
export type PublicVoicemail = PublicFileBase & {
  type: "voicemail";
  from: Rich;
  to: Rich;
  duration: string;
  transcript: Rich;
  audio?: string;
};
export type PublicLog = PublicFileBase & { type: "log"; columns: string[]; rows: Rich[][] };
export type PublicMemo = PublicFileBase & { type: "memo"; body: Rich };

/** A file with every secret removed: no unlock keywords, no redaction answers. */
export type PublicFile = PublicEmail | PublicChat | PublicCctv | PublicVoicemail | PublicLog | PublicMemo;

// ---------------------------------------------------------------------------
// Run state (lives inside the signed token)
// ---------------------------------------------------------------------------

/**
 * Everything the server needs to know about one attempt. It is signed with
 * HMAC-SHA256 and handed to the browser, which sends it back on every check.
 */
export type RunState = {
  v: 1;
  caseId: string;
  tier: string;
  /** Play date, YYYY-MM-DD in America/New_York, fixed when the run starts. */
  date: string;
  /** Server time the run started, ms since epoch. */
  startedAt: number;
  /** Penalty seconds collected so far. */
  penaltySec: number;
  /** Ids of locked files opened through search. */
  unlocked: string[];
  /** Ids of redactions filled correctly. */
  redactions: string[];
  /** Keys of contradictions flagged correctly. See `pairKey`. */
  contradictions: string[];
  /** How many hints have been revealed. */
  hints: number;
  /** One letter per scored guess, in order: "R" right, "W" wrong. */
  guesses: string;
  /** Server time the case was solved, or null. */
  solvedAt: number | null;
};

// ---------------------------------------------------------------------------
// What the API returns
// ---------------------------------------------------------------------------

/** The run as the browser sees it. Recomputed by the server on every response. */
export type RunView = {
  caseId: string;
  tier: string;
  date: string;
  startedAt: number;
  /** Time limit for this case, seconds. */
  limitSec: number;
  penaltySec: number;
  /** Limit minus elapsed minus penalties, never below 0. Frozen once solved. */
  remainingSec: number;
  /** True once the clock has hit zero. A melted run is unranked. */
  melted: boolean;
  solved: boolean;
  solvedAt: number | null;
  /** Set once solved. */
  elapsedMs: number | null;
  /** Elapsed plus penalties. Set once solved. */
  finalMs: number | null;
  /** Set once solved. True when the final time is within the limit. */
  ranked: boolean | null;
  /** Ids of solved redactions. */
  redactions: string[];
  /** Flagged contradictions as claim id pairs. */
  contradictions: [string, string][];
  hintsUsed: number;
  hintsTotal: number;
  /** "R" and "W" letters, one per scored guess. */
  guesses: string;
  /** True once every required contradiction is flagged. */
  canAccuse: boolean;
  progress: {
    contradictions: { found: number; required: number };
    redactions: { found: number; total: number };
    files: { open: number; total: number };
  };
};

/** A hint the player has revealed. The title and the picture are optional. */
export type PublicHint = { text: string; title?: string; icon?: HintIcon };

/** The case as the browser sees it during a run. */
export type PublicCase = {
  id: string;
  title: string;
  tier: string;
  draft: boolean;
  briefing: string;
  /** Files the player can open right now. Locked files are absent. */
  files: PublicFile[];
  /** How many files are still locked. */
  lockedCount: number;
  /** Hints revealed so far, in order. Hints not yet revealed are absent. */
  hints: PublicHint[];
  accusation: { questions: AccusationQuestion[] };
  /** Present only once the case is solved. */
  closing?: string;
};

/** What anyone can see before starting a run. No evidence. */
export type CaseBriefing = {
  id: string;
  title: string;
  tier: string;
  draft: boolean;
  briefing: string;
  limitSec: number;
  fileCount: number;
};

/** The answer key, sent only after the case is solved or has melted. */
export type PublicSolution = {
  contradictions: { claims: [string, string]; required: boolean; note?: string }[];
  /** Redaction id to its revealed text. */
  redactions: Record<string, string>;
  /** Question id to the correct option. */
  accusation: Record<string, string>;
  explanation?: string;
};

export type SolvedSummary = {
  elapsedMs: number;
  penaltySec: number;
  finalMs: number;
  ranked: boolean;
  /** Ready-to-copy share text. */
  shareText: string;
  closing?: string;
};

export type GuessResult = "correct" | "wrong" | "already";

/** Every run endpoint returns these three fields plus its own. */
export type RunEnvelope = { token: string; now: number; run: RunView };

export type StartResponse = RunEnvelope & { case: PublicCase };
export type CaseResponse = StartResponse;
export type SearchResponse = RunEnvelope & {
  /** Files this search unlocked. Empty when nothing was unlocked. */
  unlocked: PublicFile[];
  lockedCount: number;
};
export type RedactionResponse = RunEnvelope & {
  result: GuessResult;
  redactionId: string;
  /** The revealed text, when the result is "correct" or "already". */
  reveal?: string;
  /** Penalty seconds added by this guess. */
  addedPenaltySec: number;
};
export type ContradictionResponse = RunEnvelope & {
  result: GuessResult;
  claims: [string, string];
  /**
   * Present when the result is "correct" or "already". False means the pair is
   * a real contradiction the case does not need, so the progress count stays put.
   */
  required?: boolean;
  addedPenaltySec: number;
};
export type AccuseResponse = RunEnvelope & {
  result: "correct" | "wrong";
  addedPenaltySec: number;
  /** Present when the result is "correct". */
  summary?: SolvedSummary;
};
export type HintResponse = RunEnvelope & {
  /** All hints revealed so far. */
  hints: PublicHint[];
  addedPenaltySec: number;
};
export type RevealResponse = RunEnvelope & { solution: PublicSolution };

export type TodayResponse = {
  /** YYYY-MM-DD in America/New_York. */
  date: string;
  dayNumber: number;
  gameName: string;
  /** ms since epoch of the next midnight in America/New_York. */
  nextResetAt: number;
  leaderboard: boolean;
  tiers: {
    id: string;
    label: string;
    limitSec: number;
    /** null means "Coming soon". */
    case: { id: string; title: string; draft: boolean } | null;
  }[];
};

export type LeaderboardEntry = {
  rank: number;
  nickname: string;
  finalMs: number;
  elapsedMs: number;
  penaltySec: number;
  badge: string;
  /** True for the requesting device's own row. */
  you?: boolean;
};

export type LeaderboardResponse = {
  date: string;
  tier: string;
  /** False when the database is not configured. The UI hides the board then. */
  configured: boolean;
  entries: LeaderboardEntry[];
  /** The requesting device's row, when it has one (even outside the top 20). */
  you: LeaderboardEntry | null;
  total: number;
};

export type ScoreResponse = {
  ok: true;
  /** True when this submission became the device's best for the day and tier. */
  improved: boolean;
  entry: LeaderboardEntry;
};

export type ApiError = { error: { code: string; message: string } };
