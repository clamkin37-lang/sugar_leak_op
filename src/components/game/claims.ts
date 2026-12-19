import { richTexts } from "@/lib/client/files";
import { toPlainText } from "@/lib/engine/markup";
import type { Inline, PublicFile } from "@/lib/engine/types";

/**
 * Lookups in the files the player has open: where a statement (claim) or a
 * black bar (redaction) sits. Sealed files are not in the list, so anything
 * inside them comes back as null.
 */

export type FoundClaim = { text: string; fileId: string; fileTitle: string };

/** Squeezes line breaks and repeated spaces out of a statement so it reads as one quoted line. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The plain text of a claim and the file it sits in, or null when no open file holds it. */
export function findClaim(files: PublicFile[], claimId: string): FoundClaim | null {
  for (const file of files) {
    for (const rich of richTexts(file)) {
      for (const segment of rich) {
        if (segment.k === "claim" && segment.id === claimId) {
          return { text: oneLine(toPlainText(segment.c)), fileId: file.id, fileTitle: file.title };
        }
      }
    }
  }
  return null;
}

/** The first open file that holds a redaction bar with this id, or null. */
export function findRedactionFile(
  files: PublicFile[],
  redactionId: string,
): { fileId: string; fileTitle: string } | null {
  const isBar = (piece: Inline) => piece.k === "redaction" && piece.id === redactionId;
  for (const file of files) {
    for (const rich of richTexts(file)) {
      for (const segment of rich) {
        if (segment.k === "claim" ? segment.c.some(isBar) : isBar(segment)) {
          return { fileId: file.id, fileTitle: file.title };
        }
      }
    }
  }
  return null;
}
