import { z } from "zod";

/**
 * Zod schemas for everything hand-edited in `content/`.
 * Objects are strict so a typo in a key name is reported instead of ignored.
 */

const text = z.string().trim().min(1, "This cannot be empty");

/** Case ids: lowercase letters, numbers and dashes, like "mint-ledger". */
export const caseIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes, like "mint-ledger"');

/** File ids: capital letters, numbers and underscores, like "CCTV_HALL_01". */
export const fileIdSchema = z
  .string()
  .regex(/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/, 'Use capital letters, numbers and underscores, like "CCTV_HALL_01"');

/** Claim, redaction and question ids: letters, numbers, dashes, underscores, like "c1" or "who". */
export const shortIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, numbers, dashes and underscores, like "c1"');

const fileBase = {
  id: fileIdSchema,
  title: text,
  timestamp: text,
  locked: z.boolean().default(false),
  unlockKeywords: z.array(text).default([]),
  watermark: text.optional(),
};

export const emailFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("email"),
  from: text,
  to: text,
  subject: text,
  body: text,
});

export const chatFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("chat"),
  channel: text,
  messages: z
    .array(z.strictObject({ author: text, time: text, text: text }))
    .min(1, "A chat needs at least one message"),
});

export const cctvFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("cctv"),
  camera: text,
  image: z.string().regex(/^\/evidence\/[A-Za-z0-9._/-]+$/, 'Image paths look like "/evidence/cctv-hall-01.jpg"'),
  caption: text,
});

export const voicemailFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("voicemail"),
  from: text,
  to: text,
  duration: text,
  transcript: text,
  audio: z
    .string()
    .regex(/^\/evidence\/[A-Za-z0-9._/-]+$/, 'Audio paths look like "/evidence/vm-882.mp3"')
    .optional(),
});

export const logFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("log"),
  columns: z.array(text).min(1, "A log needs at least one column"),
  // One cell per column. That is checked in validate.ts, not here: a short row should fail
  // check-cases with a plain message, not make the server drop the whole case.
  rows: z.array(z.array(z.string())).min(1, "A log needs at least one row"),
});

export const memoFileSchema = z.strictObject({
  ...fileBase,
  type: z.literal("memo"),
  body: text,
});

export const fileSchema = z.discriminatedUnion("type", [
  emailFileSchema,
  chatFileSchema,
  cctvFileSchema,
  voicemailFileSchema,
  logFileSchema,
  memoFileSchema,
]);

export const FILE_TYPES = ["email", "chat", "cctv", "voicemail", "log", "memo"] as const;

export const accusationQuestionSchema = z.strictObject({
  id: shortIdSchema,
  prompt: text,
  options: z.array(text).min(2, "A question needs at least two options"),
});

export const contradictionSchema = z.strictObject({
  /** The two claim ids that contradict each other. Order does not matter. */
  claims: z.tuple([shortIdSchema, shortIdSchema]),
  /** Required contradictions must be flagged before the accusation unlocks. */
  required: z.boolean().default(true),
  /** Optional one-line explanation shown when the solution is revealed. */
  note: text.optional(),
});

export const solutionSchema = z.strictObject({
  contradictions: z.array(contradictionSchema).default([]),
  /** Redaction id to accepted answers. The first answer is the text that gets revealed. */
  redactions: z.record(shortIdSchema, z.array(text).min(1)).default({}),
  /** Question id to the correct option (must match one of the question's options exactly). */
  accusation: z.record(shortIdSchema, text),
  /** Optional short explanation shown when the solution is revealed. */
  explanation: text.optional(),
});

/** The pictures a hint can show. Each one is a file in public/art, like hint-clock.svg. */
export const HINT_ICONS = ["clock", "messages", "camera"] as const;

/**
 * A hint is plain text, or a group with the text plus a short title and a picture.
 * Plain text hints show the old trace name and no picture.
 */
export const hintSchema = z.union([
  text,
  z.strictObject({
    text,
    /** A few words shown after the hint number, like "Look at the times". */
    title: text.optional(),
    /** The kind of evidence to look at. */
    icon: z.enum(HINT_ICONS).optional(),
  }),
]);

export const caseSchema = z.strictObject({
  id: caseIdSchema,
  title: text,
  /** A tier id from content/config.json, like "quick". */
  tier: text,
  /** Optional override of the tier's time limit, in seconds. */
  timeLimitSec: z.number().int().positive().optional(),
  briefing: text,
  /** True while the content is a placeholder that Ron may replace. */
  draft: z.boolean().default(false),
  files: z.array(fileSchema).min(1, "A case needs at least one file"),
  /** Up to three nudges, weakest first. */
  hints: z.array(hintSchema).max(3, "A case can have at most 3 hints").default([]),
  accusation: z.strictObject({
    questions: z.array(accusationQuestionSchema).min(1, "The accusation needs at least one question"),
  }),
  /** Server only. Never sent to the browser. */
  solution: solutionSchema,
  /** Optional closing line shown after the case is solved. */
  closing: text.optional(),
});

export const tierSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes, like "quick"'),
  label: text,
  timeLimitSec: z.number().int().positive(),
});

export const configSchema = z.strictObject({
  gameName: text,
  /** First day of the game, YYYY-MM-DD in America/New_York. That day is day 1. */
  launchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  tiers: z.array(tierSchema).min(1),
  penalties: z.strictObject({
    redaction: z.number().int().nonnegative(),
    contradiction: z.number().int().nonnegative(),
    accusation: z.number().int().nonnegative(),
    hint: z.number().int().nonnegative(),
  }),
  /** Ordered best first. The first badge whose maxRank is at or above the rank wins. null means everyone else. */
  rankBadges: z
    .array(z.strictObject({ maxRank: z.number().int().positive().nullable(), label: text }))
    .min(1),
  /** Names for the three hint traces, in order. */
  hintTraces: z.array(text).min(1),
  /** Emoji used in the copied share text. */
  share: z.strictObject({ right: text, wrong: text }),
});

/** Date (YYYY-MM-DD, America/New_York) to one case id per tier id. */
export const scheduleSchema = z.record(
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  z.record(z.string(), caseIdSchema),
);

export type CaseData = z.infer<typeof caseSchema>;
export type CaseFile = z.infer<typeof fileSchema>;
export type CaseHint = z.infer<typeof hintSchema>;
export type HintIcon = (typeof HINT_ICONS)[number];
export type FileType = (typeof FILE_TYPES)[number];
export type AccusationQuestion = z.infer<typeof accusationQuestionSchema>;
export type Contradiction = z.infer<typeof contradictionSchema>;
export type Solution = z.infer<typeof solutionSchema>;
export type GameConfig = z.infer<typeof configSchema>;
export type Tier = z.infer<typeof tierSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
