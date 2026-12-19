import { toPlainText } from "@/lib/engine/markup";
import { normalizeKeyword } from "@/lib/engine/normalize";
import type { Inline, PublicFile, Rich, Segment } from "@/lib/engine/types";

/**
 * Helpers for working with the browser-safe files the API sends.
 */

export const FILE_TYPE_ORDER = ["email", "chat", "cctv", "voicemail", "log", "memo"] as const;

export const FILE_TYPE_LABELS: Record<PublicFile["type"], string> = {
  email: "Emails",
  chat: "Chat logs",
  cctv: "CCTV stills",
  voicemail: "Voicemails",
  log: "Logs",
  memo: "Memos",
};

export const FILE_TYPE_SINGULAR: Record<PublicFile["type"], string> = {
  email: "Email",
  chat: "Chat log",
  cctv: "CCTV still",
  voicemail: "Voicemail",
  log: "Log",
  memo: "Memo",
};

/** Every markup-enabled text of a file, in reading order. */
export function richTexts(file: PublicFile): Rich[] {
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

/** All readable text of a file, for the search box's "mentioned in" list. */
export function fileText(file: PublicFile): string {
  const parts: string[] = [file.id, file.title, file.timestamp];
  if (file.type === "chat") {
    parts.push(file.channel);
    for (const message of file.messages) parts.push(message.author, message.time);
  }
  if (file.type === "cctv") parts.push(file.camera);
  if (file.type === "log") parts.push(...file.columns);
  for (const rich of richTexts(file)) parts.push(toPlainText(rich));
  return parts.join("\n");
}

/** True when the file's readable text contains the query (case, spaces, underscores and hyphens ignored). */
export function fileMentions(file: PublicFile, query: string): boolean {
  const needle = normalizeKeyword(query);
  return needle !== "" && normalizeKeyword(fileText(file)).includes(needle);
}

function mapInline(piece: Inline, id: string, text: string): Inline {
  return piece.k === "redaction" && piece.id === id ? { k: "redaction", id, v: text } : piece;
}

function mapRich(rich: Rich, id: string, text: string): Rich {
  return rich.map((seg): Segment => {
    if (seg.k === "claim") return { ...seg, c: seg.c.map((piece) => mapInline(piece, id, text)) };
    return mapInline(seg, id, text);
  });
}

/** Returns the files with one redaction filled in everywhere it appears. */
export function fillRedaction(files: PublicFile[], id: string, text: string): PublicFile[] {
  const fill = (rich: Rich) => mapRich(rich, id, text);
  return files.map((file): PublicFile => {
    switch (file.type) {
      case "email":
        return { ...file, from: fill(file.from), to: fill(file.to), subject: fill(file.subject), body: fill(file.body) };
      case "chat":
        return { ...file, messages: file.messages.map((m) => ({ ...m, text: fill(m.text) })) };
      case "cctv":
        return { ...file, caption: fill(file.caption) };
      case "voicemail":
        return { ...file, from: fill(file.from), to: fill(file.to), transcript: fill(file.transcript) };
      case "log":
        return { ...file, rows: file.rows.map((row) => row.map(fill)) };
      case "memo":
        return { ...file, body: fill(file.body) };
    }
  });
}

/** Groups files by type in the standard order, skipping empty groups. */
export function groupFiles(files: PublicFile[]): { type: PublicFile["type"]; label: string; files: PublicFile[] }[] {
  return FILE_TYPE_ORDER.map((type) => ({
    type,
    label: FILE_TYPE_LABELS[type],
    files: files.filter((file) => file.type === type),
  })).filter((group) => group.files.length > 0);
}

/** Minutes and seconds, like "4:07". */
export function clock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
