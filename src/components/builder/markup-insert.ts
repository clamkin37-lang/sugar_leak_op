import { flushSync } from "react-dom";
import { parseMarkup, toPlainText } from "@/lib/engine/markup";

/**
 * What the four markup buttons do to a text field.
 * planMarkup() works out the change. applyEdit() makes it in the field and
 * leaves the focus and the cursor there.
 */

export type MarkupKind = "token" | "claim" | "redaction" | "glitch";

export const MARKUP_BUTTONS: { kind: MarkupKind; label: string }[] = [
  { kind: "token", label: "Token" },
  { kind: "claim", label: "Claim" },
  { kind: "redaction", label: "Redaction" },
  { kind: "glitch", label: "Glitch tag" },
];

/** The claim and redaction ids the next button press should use. */
export type NextIds = { claim: string; redaction: string };

export type MarkupEdit = {
  /** The part of the old text that is replaced, as [start, end). */
  start: number;
  end: number;
  insert: string;
  /** Where the selection sits afterward. */
  selectStart: number;
  selectEnd: number;
  /** Set when words were blacked out: the redaction's id and the words it hides. */
  redaction?: { id: string; answer: string };
};

const TOKEN_HOLDER = "clue";
const CLAIM_HOLDER = "statement";

function plain(text: string): string {
  return toPlainText(parseMarkup(text).segments).replace(/\s+/g, " ").trim();
}

/**
 * Wraps the selected words, or inserts at the cursor when nothing is selected.
 * Spaces at the edges of a selection stay outside the markup.
 */
export function planMarkup(value: string, from: number, to: number, kind: MarkupKind, ids: NextIds): MarkupEdit {
  const clamp = (n: number) => Math.max(0, Math.min(value.length, n));
  const lo = clamp(Math.min(from, to));
  const hi = clamp(Math.max(from, to));
  const raw = value.slice(lo, hi);
  const picked = raw.trim();
  const start = picked === "" ? hi : lo + (raw.length - raw.trimStart().length);
  const end = start + picked.length;
  const after = (insert: string): MarkupEdit => ({
    start,
    end,
    insert,
    selectStart: start + insert.length,
    selectEnd: start + insert.length,
  });

  switch (kind) {
    case "token": {
      if (picked === "") {
        // Nothing selected: leave a word to type over.
        return { start, end, insert: `[[${TOKEN_HOLDER}]]`, selectStart: start + 2, selectEnd: start + 2 + TOKEN_HOLDER.length };
      }
      return after(`[[${picked.replace(/\[\[|\]\]/g, "")}]]`);
    }
    case "claim": {
      const open = `{{${ids.claim}|`;
      if (picked === "") {
        return {
          start,
          end,
          insert: `${open}${CLAIM_HOLDER}}}`,
          selectStart: start + open.length,
          selectEnd: start + open.length + CLAIM_HOLDER.length,
        };
      }
      return after(`${open}${picked}}}`);
    }
    case "redaction": {
      const edit = after(`[REDACTED:${ids.redaction}]`);
      const answer = picked === "" ? "" : plain(picked);
      return answer === "" ? edit : { ...edit, redaction: { id: ids.redaction, answer } };
    }
    case "glitch": {
      // Glitch tags are capital letters and spaces only.
      const tag = picked
        .toUpperCase()
        .replace(/[^A-Z]+/g, " ")
        .trim();
      if (tag.length >= 2) return after(`[${tag}]`);
      const at = picked === "" ? start : end;
      return { start: at, end: at, insert: "[STATIC]", selectStart: at + 8, selectEnd: at + 8 };
    }
  }
}

/**
 * Makes the edit in the field. It goes through the browser's own text
 * insertion first, so Undo still works. If the browser will not do that, the
 * new text is set through `onChange` instead.
 */
export function applyEdit(
  el: HTMLInputElement | HTMLTextAreaElement,
  edit: MarkupEdit,
  onChange: (value: string) => void,
): void {
  const before = el.value;
  const next = before.slice(0, edit.start) + edit.insert + before.slice(edit.end);
  el.focus();
  el.setSelectionRange(edit.start, edit.end);
  let done = false;
  try {
    done = document.execCommand("insertText", false, edit.insert);
  } catch {
    done = false;
  }
  if (!done || el.value !== next) {
    // flushSync, so the field already holds the new text when the cursor is placed.
    flushSync(() => onChange(next));
  }
  el.setSelectionRange(edit.selectStart, edit.selectEnd);
}
