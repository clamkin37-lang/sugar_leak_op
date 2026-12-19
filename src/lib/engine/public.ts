import { parseMarkup } from "./markup";
import type { CaseFile } from "./schema";
import type { Inline, PublicFile, Rich, Segment } from "./types";

/**
 * Turning case files into what the browser may see.
 * Unlock keywords and redaction answers never pass through here.
 */

/**
 * Every markup-enabled text in a file, with a plain label for error messages.
 * Every other string in a file is sent as typed. The validator's isMarkupField
 * lists the same fields, and a test in validate.test.ts fails if the two drift.
 */
export function richTextsOf(file: CaseFile): { where: string; text: string }[] {
  switch (file.type) {
    case "email":
      return [
        { where: "from", text: file.from },
        { where: "to", text: file.to },
        { where: "subject", text: file.subject },
        { where: "body", text: file.body },
      ];
    case "chat":
      return file.messages.map((message, i) => ({ where: `message ${i + 1}`, text: message.text }));
    case "cctv":
      return [{ where: "caption", text: file.caption }];
    case "voicemail":
      return [
        { where: "from", text: file.from },
        { where: "to", text: file.to },
        { where: "transcript", text: file.transcript },
      ];
    case "log":
      return file.rows.flatMap((row, r) =>
        row.map((cell, c) => ({ where: `row ${r + 1}, column ${c + 1}`, text: cell })),
      );
    case "memo":
      return [{ where: "body", text: file.body }];
  }
}

function fillInline(piece: Inline, revealed: Record<string, string>): Inline {
  if (piece.k === "redaction" && Object.hasOwn(revealed, piece.id)) {
    return { k: "redaction", id: piece.id, v: revealed[piece.id] };
  }
  return piece;
}

/** Parses a text field and fills in the redactions the player has solved. */
export function toRich(text: string, revealed: Record<string, string>): Rich {
  return parseMarkup(text).segments.map((seg): Segment => {
    if (seg.k === "claim") return { k: "claim", id: seg.id, c: seg.c.map((p) => fillInline(p, revealed)) };
    return fillInline(seg, revealed);
  });
}

/**
 * Builds the browser-safe version of a file.
 * `revealed` maps solved redaction ids to their text. Unsolved redactions carry no text.
 */
export function toPublicFile(file: CaseFile, revealed: Record<string, string>): PublicFile {
  const base = {
    id: file.id,
    title: file.title,
    timestamp: file.timestamp,
    ...(file.watermark ? { watermark: file.watermark } : {}),
  };
  const rich = (value: string) => toRich(value, revealed);
  switch (file.type) {
    case "email":
      return {
        ...base,
        type: "email",
        from: rich(file.from),
        to: rich(file.to),
        subject: rich(file.subject),
        body: rich(file.body),
      };
    case "chat":
      return {
        ...base,
        type: "chat",
        channel: file.channel,
        messages: file.messages.map((m) => ({ author: m.author, time: m.time, text: rich(m.text) })),
      };
    case "cctv":
      return { ...base, type: "cctv", camera: file.camera, image: file.image, caption: rich(file.caption) };
    case "voicemail":
      return {
        ...base,
        type: "voicemail",
        from: rich(file.from),
        to: rich(file.to),
        duration: file.duration,
        transcript: rich(file.transcript),
        ...(file.audio ? { audio: file.audio } : {}),
      };
    case "log":
      return { ...base, type: "log", columns: file.columns, rows: file.rows.map((row) => row.map(rich)) };
    case "memo":
      return { ...base, type: "memo", body: rich(file.body) };
  }
}
