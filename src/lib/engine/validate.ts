import type { z } from "zod";
import { parseMarkup, summarizeMarkup, toPlainText } from "./markup";
import { normalizeAnswer, normalizeKeyword, pairKey } from "./normalize";
import { richTextsOf } from "./public";
import {
  caseSchema,
  configSchema,
  FILE_TYPES,
  HINT_ICONS,
  scheduleSchema,
  type CaseData,
  type CaseFile,
  type GameConfig,
} from "./schema";

/**
 * Content checks for case files, the config and the schedule.
 * Pure on purpose (no fs, no node APIs): the case builder reuses it in the browser.
 * Every message is a plain sentence that says where the problem is and how to fix it.
 */

export type CaseReport = { caseId: string | null; errors: string[]; warnings: string[]; data: CaseData | null };

/**
 * `errors` and `warnings` here hold only the problems that are not inside one
 * case (config, schedule, duplicate ids). Each case keeps its own in `cases`.
 * `ok` covers both.
 */
export type ContentReport = { ok: boolean; errors: string[]; warnings: string[]; cases: CaseReport[] };

const CONFIG_NAME = "Config (content/config.json)";
const SCHEDULE_NAME = "Schedule (content/schedule.json)";
const EM_DASH = "\u2014";
/** Markup typed where it does not work. Tags like [STATIC] are left alone: they read fine as typed. */
const STRAY_MARKUP = /\[\[|\]\]|\{\{|\}\}|\[REDACTED/;
/** A letter or a digit, in any alphabet. */
const WORD_CHAR = /[\p{L}\p{N}]/u;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

type Path = readonly PropertyKey[];

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function valueAt(root: unknown, path: Path): unknown {
  let at = root;
  for (const key of path) {
    if (typeof at !== "object" || at === null) return undefined;
    at = (at as Record<PropertyKey, unknown>)[key];
  }
  return at;
}

/** Readable location, like: files[2] (CCTV_HALL_01) > caption */
function describePath(root: unknown, path: Path): string {
  const parts: string[] = [];
  path.forEach((key, i) => {
    if (typeof key !== "number") {
      parts.push(String(key));
      return;
    }
    const item = valueAt(root, path.slice(0, i + 1));
    // Brackets count from 0 like the JSON does, so name the item too.
    let label = "";
    if (isRecord(item)) label = typeof item.id === "string" ? ` (${item.id})` : ` (item ${key + 1})`;
    parts.push(`${parts.pop() ?? "item"}[${key}]${label}`);
  });
  return parts.join(" > ");
}

function sentence(name: string, where: string, what: string): string {
  return where ? `${name}, ${where}: ${what}` : `${name}: ${what}`;
}

function quoteList(values: readonly string[]): string {
  return values.map((value) => `"${value}"`).join(", ");
}

function show(value: unknown): string {
  if (typeof value !== "string") return String(value);
  return `"${value.length > 40 ? `${value.slice(0, 40)}...` : value}"`;
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function withPeriod(value: string): string {
  return /[.!?]$/.test(value) ? value : `${value}.`;
}

/** Values that appear more than once, each listed one time. */
function repeated(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const value of values) (seen.has(value) ? twice : seen).add(value);
  return [...twice];
}

// ---------------------------------------------------------------------------
// Zod issues as sentences
// ---------------------------------------------------------------------------

type Issue = z.core.$ZodIssue;

const TYPE_WORDS: Record<string, string> = {
  string: "text in quotes",
  number: "a number",
  boolean: "true or false, with no quotes",
  array: "a list in [ ]",
  tuple: "a list in [ ]",
  object: "a group in { }",
  record: "a group in { }",
};

function kindOf(value: unknown): string {
  if (value === null) return "empty (null)";
  if (Array.isArray(value)) return "a list";
  if (typeof value === "string") return "text";
  if (typeof value === "number") return "a number";
  if (typeof value === "boolean") return "true or false";
  return "a group in { }";
}

/** Messages written in schema.ts are plain already. Zod's own defaults are not. */
function ownMessage(issue: { message: string }): string | null {
  return /^(Invalid|Too small|Too big|Unrecognized)/.test(issue.message) ? null : issue.message;
}

function sizeProblem(issue: Extract<Issue, { code: "too_small" | "too_big" }>): string {
  const small = issue.code === "too_small";
  const limit = String(small ? issue.minimum : issue.maximum);
  if (issue.origin === "array" || issue.origin === "set") {
    return small ? `this list needs at least ${limit} items.` : `this list can have at most ${limit} items.`;
  }
  if (issue.origin === "string") {
    return small ? `this needs at least ${limit} characters.` : `this can have at most ${limit} characters.`;
  }
  if (issue.inclusive) return small ? `this must be ${limit} or more.` : `this must be ${limit} or less.`;
  return small ? `this must be more than ${limit}.` : `this must be less than ${limit}.`;
}

function explainIssue(issue: Issue, value: unknown): string {
  const own = ownMessage(issue);
  switch (issue.code) {
    case "invalid_type":
      if (value === undefined) return "this field is missing. Add it.";
      if (issue.expected === "int") return `${show(value)} must be a whole number.`;
      return `this should be ${TYPE_WORDS[issue.expected] ?? "a different kind of value"}, but it is ${kindOf(value)}.`;
    case "invalid_union":
      // A hint is text or a small group. Any other union is the file list, told apart by "type".
      if (issue.path[0] === "hints") {
        return `a hint is text in quotes, or a group like { "text": "...", "title": "...", "icon": "clock" }. The text is required. The icon is one of: ${HINT_ICONS.join(", ")}.`;
      }
      if (issue.path[issue.path.length - 1] !== "type") return "this does not match any allowed shape.";
      return value === undefined
        ? `this file has no "type". Use one of: ${FILE_TYPES.join(", ")}.`
        : `${show(value)} is not a file type. Use one of: ${FILE_TYPES.join(", ")}.`;
    case "too_small":
    case "too_big":
      return own ? withPeriod(lowerFirst(own)) : sizeProblem(issue);
    case "invalid_format":
      return own ? `${show(value)} is not valid here. ${withPeriod(own)}` : `${show(value)} is not in the right format.`;
    default:
      return own ? withPeriod(lowerFirst(own)) : "this value is not valid.";
  }
}

function issuesToSentences(issues: readonly Issue[], root: unknown, name: string): string[] {
  const out: string[] = [];
  for (const issue of issues) {
    const where = describePath(root, issue.path);
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) out.push(sentence(name, where, `unknown field "${key}". Check the spelling.`));
    } else if (issue.code === "invalid_key") {
      // The last path step is the bad key itself, so point at the group that holds it.
      const key = String(issue.path[issue.path.length - 1]);
      const inner = issue.issues[0];
      const own = inner ? ownMessage(inner) : null;
      const fix = own ? ` ${withPeriod(own)}` : "";
      out.push(sentence(name, describePath(root, issue.path.slice(0, -1)), `"${key}" is not a valid name here.${fix}`));
    } else {
      out.push(sentence(name, where, explainIssue(issue, valueAt(root, issue.path))));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// One case
// ---------------------------------------------------------------------------

/** Everything a player can read in a file once it is open, normalized for keyword matching. */
function readableText(file: CaseFile): string[] {
  const out = [file.title, file.timestamp, file.watermark ?? ""];
  for (const { text } of richTextsOf(file)) out.push(toPlainText(parseMarkup(text).segments));
  if (file.type === "chat") {
    out.push(file.channel);
    for (const message of file.messages) out.push(message.author, message.time);
  }
  if (file.type === "cctv") out.push(file.camera);
  if (file.type === "log") out.push(...file.columns);
  return out.map(normalizeKeyword).filter((piece) => piece !== "");
}

/**
 * True when the keyword is written in the text as whole words. Search unlocks
 * only on the exact keyword, so "pepper" inside "peppermint" does not count.
 * Both sides must already be normalized with normalizeKeyword.
 */
function isWrittenIn(text: string, keyword: string): boolean {
  if (keyword === "") return false;
  for (let at = text.indexOf(keyword); at !== -1; at = text.indexOf(keyword, at + 1)) {
    const before = text.charAt(at - 1);
    const after = text.charAt(at + keyword.length);
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return true;
  }
  return false;
}

/**
 * True for the fields that go through the markup parser: the same list as
 * richTextsOf in public.ts. Every other string reaches players exactly as typed.
 */
function isMarkupField(data: CaseData, path: Path): boolean {
  const [top, fileIndex, key, , inner] = path;
  if (top !== "files" || typeof fileIndex !== "number") return false;
  switch (data.files[fileIndex].type) {
    case "email":
      return key === "from" || key === "to" || key === "subject" || key === "body";
    case "chat":
      return key === "messages" && inner === "text";
    case "cctv":
      return key === "caption";
    case "voicemail":
      return key === "from" || key === "to" || key === "transcript";
    case "log":
      return key === "rows";
    case "memo":
      return key === "body";
  }
}

function collectStrings(value: unknown, path: PropertyKey[], out: { path: PropertyKey[]; text: string }[]): void {
  if (typeof value === "string") out.push({ path, text: value });
  else if (Array.isArray(value)) value.forEach((item, i) => collectStrings(item, [...path, i], out));
  else if (isRecord(value)) for (const key of Object.keys(value)) collectStrings(value[key], [...path, key], out);
}

function checkCase(raw: unknown, config: GameConfig, fallbackName: string): CaseReport {
  const rawId = isRecord(raw) && typeof raw.id === "string" ? raw.id : null;
  const name = rawId === null ? fallbackName : `Case "${rawId}"`;

  // 1. Shape. Nothing else can be trusted until this passes.
  const parsed = caseSchema.safeParse(raw);
  if (!parsed.success) {
    return { caseId: rawId, errors: issuesToSentences(parsed.error.issues, raw, name), warnings: [], data: null };
  }
  const data = parsed.data;
  const { solution } = data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const inFile = (file: CaseFile, field: string) => `${name}, file ${file.id}, ${field}`;

  // 2. Tier.
  if (!config.tiers.some((tier) => tier.id === data.tier)) {
    const tiers = config.tiers.map((tier) => tier.id).join(", ");
    errors.push(`${name}, tier: "${data.tier}" is not a tier in the config. Use one of: ${tiers}.`);
  }

  // 3. Duplicate ids and options.
  for (const id of repeated(data.files.map((file) => file.id))) {
    errors.push(`${name}, file ${id}, id: more than one file uses this id. Give each file its own id.`);
  }
  const questions = data.accusation.questions;
  for (const id of repeated(questions.map((question) => question.id))) {
    errors.push(
      `${name}, accusation, question "${id}": more than one question uses this id. Give each question its own id.`,
    );
  }
  for (const question of questions) {
    // Options that differ only by capitals or spacing would look like the same choice.
    for (const twin of repeated(question.options.map(normalizeAnswer))) {
      const option = question.options.find((candidate) => normalizeAnswer(candidate) === twin) ?? twin;
      errors.push(
        `${name}, accusation, question "${question.id}", options: "${option}" is listed more than once. Remove the copy.`,
      );
    }
  }

  // 4. Markup problems.
  const fields = data.files.flatMap((file) =>
    richTextsOf(file).map(({ where, text }) => {
      const markup = parseMarkup(text);
      return { file, where, issues: markup.issues, found: summarizeMarkup(markup.segments) };
    }),
  );
  for (const field of fields) {
    for (const issue of field.issues) errors.push(`${inFile(field.file, field.where)}: ${issue.message}`);
  }
  // 4b. A log is drawn as a table, so every row needs one cell under each column.
  for (const file of data.files) {
    if (file.type !== "log") continue;
    const columns = file.columns.length;
    file.rows.forEach((row, r) => {
      if (row.length === columns) return;
      errors.push(
        `${inFile(file, `row ${r + 1}`)}: this row has ${row.length === 1 ? "1 cell" : `${row.length} cells`}, but the log has ${columns === 1 ? "1 column" : `${columns} columns`}. Give every row one cell per column. Use "" for an empty cell.`,
      );
    });
  }

  // 5. Claim ids are unique across the case.
  const claimPlaces = new Map<string, string[]>();
  for (const field of fields) {
    for (const claim of field.found.claims) {
      const places = claimPlaces.get(claim.id) ?? [];
      places.push(`file ${field.file.id}, ${field.where}`);
      claimPlaces.set(claim.id, places);
    }
  }
  for (const [id, places] of claimPlaces) {
    if (places.length > 1) {
      errors.push(
        `${name}, claim "${id}": this id is used ${places.length} times (${places.join("; ")}). Give each claim its own id.`,
      );
    }
  }

  // 6. Redactions in files and answers in the solution match up.
  const usedRedactions = new Set<string>();
  for (const field of fields) {
    for (const id of new Set(field.found.redactions)) {
      usedRedactions.add(id);
      if (!Object.hasOwn(solution.redactions, id)) {
        errors.push(
          `${inFile(field.file, field.where)}: redaction "${id}" has no answer. Add it under solution.redactions.`,
        );
      }
    }
  }
  for (const id of Object.keys(solution.redactions)) {
    if (!usedRedactions.has(id)) {
      errors.push(
        `${name}, solution.redactions: "${id}" is not used in any file. Add [REDACTED:${id}] to a file or delete this answer.`,
      );
    }
  }

  // 7. Contradictions point at two different claims that exist, once each.
  const seenPairs = new Set<string>();
  solution.contradictions.forEach((contradiction, i) => {
    const [a, b] = contradiction.claims;
    const where = `${name}, solution.contradictions, pair ${i + 1} ("${a}" and "${b}")`;
    if (a === b) {
      errors.push(`${where}: both sides are the same claim. A contradiction needs two different claims.`);
    }
    for (const id of new Set([a, b])) {
      if (!claimPlaces.has(id)) {
        errors.push(
          `${where}: claim "${id}" is not in any file. Mark it like {{${id}|the statement}} or fix the id.`,
        );
      }
    }
    const key = pairKey(a, b);
    if (seenPairs.has(key)) errors.push(`${where}: this pair is listed more than once. Remove the copy.`);
    seenPairs.add(key);
  });

  // 8. Locked files can be unlocked from text players can actually reach.
  // The briefing is shown as plain text, exactly as typed.
  const reachable = [normalizeKeyword(data.briefing)];
  let waiting: CaseFile[] = [];
  for (const file of data.files) {
    if (!file.locked) {
      reachable.push(...readableText(file));
      if (file.unlockKeywords.length > 0) {
        warnings.push(
          `${inFile(file, "unlockKeywords")}: this file is not locked, so its keywords do nothing. Set "locked" to true or remove them.`,
        );
      }
    } else if (file.unlockKeywords.length === 0) {
      errors.push(`${inFile(file, "unlockKeywords")}: this file is locked but has no unlock keyword. Add at least one.`);
    } else {
      waiting.push(file);
    }
  }
  // Opening one locked file can reveal the keyword for the next, so repeat until nothing new opens.
  for (let opened = true; opened; ) {
    opened = false;
    const still: CaseFile[] = [];
    for (const file of waiting) {
      const found = file.unlockKeywords
        .map(normalizeKeyword)
        .some((keyword) => reachable.some((piece) => isWrittenIn(piece, keyword)));
      if (found) {
        reachable.push(...readableText(file));
        opened = true;
      } else {
        still.push(file);
      }
    }
    waiting = still;
  }
  for (const file of waiting) {
    errors.push(
      `${inFile(file, "unlockKeywords")}: none of its keywords (${quoteList(file.unlockKeywords)}) appear in text players can reach, so this file can never be unlocked. Put one of them in the briefing or in a file players can open. A keyword has to be written out whole, not as part of a longer word.`,
    );
  }

  // 9. Every redaction can be answered with a token from the evidence tray.
  // Only tokens in files count. The briefing is plain text, so nothing in it can be collected.
  const tokens = new Set<string>();
  for (const field of fields) for (const token of field.found.tokens) tokens.add(normalizeAnswer(token));
  for (const [id, answers] of Object.entries(solution.redactions)) {
    if (!answers.some((answer) => tokens.has(normalizeAnswer(answer)))) {
      errors.push(
        `${name}, solution.redactions, "${id}": none of its answers (${quoteList(answers)}) appear as a token in a file, so players could never pick it from the evidence tray. Mark it in a file, like [[${answers[0]}]].`,
      );
    }
  }

  // 10. Accusation answers.
  for (const question of questions) {
    if (!Object.hasOwn(solution.accusation, question.id)) {
      errors.push(`${name}, solution.accusation: question "${question.id}" has no answer. Add it.`);
    } else if (!question.options.includes(solution.accusation[question.id])) {
      errors.push(
        `${name}, solution.accusation, "${question.id}": the answer "${solution.accusation[question.id]}" is not one of the options (${quoteList(question.options)}). It must match one option exactly.`,
      );
    }
  }
  for (const id of Object.keys(solution.accusation)) {
    if (!questions.some((question) => question.id === id)) {
      errors.push(`${name}, solution.accusation: "${id}" is not a question in this case. Fix the id or delete this answer.`);
    }
  }

  // 11. Every piece of text: markup only where it works, and no em dashes anywhere.
  const strings: { path: PropertyKey[]; text: string }[] = [];
  collectStrings(data, [], strings);
  for (const { path, text } of strings) {
    // The briefing, titles, names, hints and answers are shown as typed, brackets and all.
    if (!isMarkupField(data, path) && STRAY_MARKUP.test(text)) {
      errors.push(
        sentence(
          name,
          describePath(data, path),
          "markup does not work in this field. Type plain text here, with no [[ ]], {{ }} or [REDACTED].",
        ),
      );
    }
    if (text.includes(EM_DASH)) {
      errors.push(
        sentence(name, describePath(data, path), "there is an em dash (the long dash) here. Use a period, comma or colon instead."),
      );
    }
  }

  // 12. Things worth a look that do not block the build.
  if (data.draft) {
    warnings.push(`${name}: this case is marked as a draft. Set "draft" to false when the content is final.`);
  }
  if (!solution.contradictions.some((contradiction) => contradiction.required)) {
    warnings.push(
      `${name}, solution.contradictions: there is no required contradiction, so the accusation is open from the start.`,
    );
  }
  if (data.hints.length < 3) {
    warnings.push(`${name}, hints: there ${data.hints.length === 1 ? "is 1 hint" : `are ${data.hints.length} hints`}. Players expect 3.`);
  }
  if (data.timeLimitSec !== undefined && data.timeLimitSec < 60) {
    warnings.push(
      `${name}, timeLimitSec: ${data.timeLimitSec} is under one minute. The limit is in seconds, so 5 minutes is 300.`,
    );
  }

  return { caseId: data.id, errors, warnings, data };
}

/** Checks one case file against the schema, its own cross-references and the config's tiers. */
export function validateCase(raw: unknown, config: GameConfig): CaseReport {
  return checkCase(raw, config, "Case with no id");
}

// ---------------------------------------------------------------------------
// All content
// ---------------------------------------------------------------------------

/** Checks the config, the schedule and every case, plus how they fit together. */
export function validateContent(rawCases: unknown[], rawConfig: unknown, rawSchedule: unknown): ContentReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const config = configSchema.safeParse(rawConfig);
  if (!config.success) errors.push(...issuesToSentences(config.error.issues, rawConfig, CONFIG_NAME));
  const schedule = scheduleSchema.safeParse(rawSchedule);
  if (!schedule.success) errors.push(...issuesToSentences(schedule.error.issues, rawSchedule, SCHEDULE_NAME));
  // Cases cannot be checked without tiers.
  if (!config.success) return { ok: false, errors, warnings, cases: [] };

  const tierIds = config.data.tiers.map((tier) => tier.id);
  for (const id of repeated(tierIds)) {
    errors.push(`${CONFIG_NAME}, tiers: more than one tier uses the id "${id}". Give each tier its own id.`);
  }

  const cases = rawCases.map((raw, i) => checkCase(raw, config.data, `Case number ${i + 1} in the list (no id)`));
  const caseIds = cases.flatMap((report) => (report.caseId === null ? [] : [report.caseId]));
  for (const id of repeated(caseIds)) {
    errors.push(`Case "${id}": more than one case uses this id. Give each case its own id.`);
  }

  if (schedule.success) {
    for (const [date, picks] of Object.entries(schedule.data)) {
      for (const [tierId, caseId] of Object.entries(picks)) {
        const where = `${SCHEDULE_NAME}, ${date} > ${tierId}`;
        if (!tierIds.includes(tierId)) {
          errors.push(`${where}: "${tierId}" is not a tier in the config. Use one of: ${tierIds.join(", ")}.`);
        }
        const picked = cases.find((report) => report.caseId === caseId);
        if (!picked) {
          errors.push(`${where}: case "${caseId}" does not exist. Check the id against the files in content/cases.`);
        } else if (picked.data && picked.data.tier !== tierId) {
          errors.push(
            `${where}: case "${caseId}" belongs to tier "${picked.data.tier}", not "${tierId}". Move it to the right tier.`,
          );
        }
      }
    }
  }

  for (const tierId of tierIds) {
    if (!cases.some((report) => report.data?.tier === tierId)) {
      warnings.push(`${CONFIG_NAME}, tier "${tierId}": no case uses this tier yet, so players will see "Coming soon".`);
    }
  }

  const ok = errors.length === 0 && cases.every((report) => report.errors.length === 0);
  return { ok, errors, warnings, cases };
}
