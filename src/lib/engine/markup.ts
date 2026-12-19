import type { Claim, Inline, Rich, Segment } from "./types";

/**
 * Markup that works inside any text field of a case file:
 *
 *   [[Chef Mint]]                      a clue token
 *   {{c1|I was in the lobby all day}}  a claim with id c1 (may contain tokens,
 *                                      redactions and glitch tags, not claims)
 *   [REDACTED:r1]                      a redaction with id r1
 *   [STATIC] [CRUNCHING SOUND]         an audio glitch tag (capital letters and spaces)
 */

export type MarkupIssue = { message: string };

export type ParsedMarkup = { segments: Rich; issues: MarkupIssue[] };

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const CLAIM_RE = /\{\{([\s\S]*?)\}\}/g;
// Alternatives: [[token]] | [REDACTED] or [REDACTED:id] | [GLITCH TAG]
const INLINE_RE = /\[\[([\s\S]*?)\]\]|\[REDACTED(?::([^\]\n]*))?\]|\[([A-Z][A-Z ]*[A-Z])\]/g;
// Also catches a redaction that lost its closing bracket, like "[REDACTED:r1 and gone".
const STRAY_RE = /\[\[|\]\]|\{\{|\}\}|\[REDACTED(?![^\]\n]*\])/;

function pushText(out: Inline[], value: string): void {
  if (value === "") return;
  const last = out[out.length - 1];
  if (last && last.k === "text") last.v += value;
  else out.push({ k: "text", v: value });
}

function parseInline(input: string, issues: MarkupIssue[]): Inline[] {
  const out: Inline[] = [];
  let cursor = 0;
  for (const match of input.matchAll(INLINE_RE)) {
    const at = match.index ?? 0;
    pushText(out, input.slice(cursor, at));
    cursor = at + match[0].length;
    if (match[1] !== undefined) {
      const token = match[1].replace(/\s+/g, " ").trim();
      if (token === "") {
        issues.push({ message: "Empty token [[ ]]. Put the clue text between the brackets." });
      } else if (/[\[\]{}]/.test(token)) {
        issues.push({ message: `Token "[[${match[1]}]]" has brackets inside it. Tokens hold plain text only.` });
        pushText(out, match[0]);
      } else {
        out.push({ k: "token", v: token });
      }
    } else if (match[0].startsWith("[REDACTED")) {
      const id = (match[2] ?? "").trim();
      if (!ID_RE.test(id)) {
        issues.push({
          message: `"${match[0]}" needs an id, like [REDACTED:r1].`,
        });
        pushText(out, match[0]);
      } else {
        out.push({ k: "redaction", id });
      }
    } else if (match[3] !== undefined) {
      out.push({ k: "glitch", v: match[3].replace(/ +/g, " ") });
    }
  }
  pushText(out, input.slice(cursor));
  for (const piece of out) {
    if (piece.k === "text" && STRAY_RE.test(piece.v)) {
      issues.push({
        message: `Stray or unclosed markup near "${snippet(piece.v)}". Check that every [[ has ]] and every {{ has }}.`,
      });
      break;
    }
  }
  return out;
}

function snippet(value: string): string {
  const at = value.search(STRAY_RE);
  const start = Math.max(0, at - 12);
  return value.slice(start, at + 24).replace(/\s+/g, " ").trim();
}

/** Parses one text field into segments. Problems are reported, never thrown. */
export function parseMarkup(input: string): ParsedMarkup {
  const issues: MarkupIssue[] = [];
  const segments: Segment[] = [];
  let cursor = 0;

  const pushInline = (value: string) => {
    for (const piece of parseInline(value, issues)) {
      const last = segments[segments.length - 1];
      if (piece.k === "text" && last && last.k === "text") last.v += piece.v;
      else segments.push(piece);
    }
  };

  for (const match of input.matchAll(CLAIM_RE)) {
    const at = match.index ?? 0;
    pushInline(input.slice(cursor, at));
    cursor = at + match[0].length;
    const inner = match[1];
    const bar = inner.indexOf("|");
    const id = bar === -1 ? "" : inner.slice(0, bar).trim();
    const body = bar === -1 ? "" : inner.slice(bar + 1);
    if (bar === -1 || !ID_RE.test(id)) {
      issues.push({
        message: `Claim "{{${shorten(inner)}}}" needs an id and a bar, like {{c1|the statement}}.`,
      });
      pushInline(bar === -1 ? inner : body);
      continue;
    }
    if (body.trim() === "") {
      issues.push({ message: `Claim "${id}" is empty. Put the statement after the bar.` });
      continue;
    }
    if (body.includes("{{")) {
      issues.push({ message: `Claim "${id}" has another claim inside it. Claims cannot nest.` });
    }
    const claim: Claim = { k: "claim", id, c: parseInline(body, issues) };
    segments.push(claim);
  }
  pushInline(input.slice(cursor));
  return { segments, issues };
}

function shorten(value: string): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > 40 ? `${flat.slice(0, 40)}...` : flat;
}

function inlineText(piece: Inline): string {
  switch (piece.k) {
    case "text":
    case "token":
      return piece.v;
    case "redaction":
      return piece.v ?? "";
    case "glitch":
      return `[${piece.v}]`;
  }
}

/**
 * Flattens segments to plain text for searching. Unsolved redactions
 * contribute nothing, so hidden text can never match a search.
 */
export function toPlainText(segments: Rich): string {
  let out = "";
  for (const seg of segments) {
    if (seg.k === "claim") for (const piece of seg.c) out += inlineText(piece);
    else out += inlineText(seg);
  }
  return out;
}

export type MarkupSummary = {
  /** Token texts in order of appearance, duplicates removed. */
  tokens: string[];
  /** Claims in order of appearance. `text` is the claim's plain text. */
  claims: { id: string; text: string }[];
  /** Redaction ids in order of appearance, duplicates kept. */
  redactions: string[];
};

/** Lists the tokens, claims and redactions found in parsed segments. */
export function summarizeMarkup(segments: Rich): MarkupSummary {
  const tokens: string[] = [];
  const claims: { id: string; text: string }[] = [];
  const redactions: string[] = [];
  const visit = (piece: Inline) => {
    if (piece.k === "token" && !tokens.includes(piece.v)) tokens.push(piece.v);
    if (piece.k === "redaction") redactions.push(piece.id);
  };
  for (const seg of segments) {
    if (seg.k === "claim") {
      claims.push({ id: seg.id, text: toPlainText(seg.c) });
      seg.c.forEach(visit);
    } else {
      visit(seg);
    }
  }
  return { tokens, claims, redactions };
}
