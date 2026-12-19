/**
 * Text normalization shared by search, redaction checks and the validator.
 */

/**
 * Normalizes a search keyword: case-insensitive, trimmed, and spaces,
 * underscores and hyphens all count as the same thing.
 * "SOUR_DUST", "sour dust" and " Sour-Dust " all become "sour dust".
 */
export function normalizeKeyword(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_\-\u2010-\u2015]+/g, " ")
    .trim();
}

/**
 * The form unlock keywords are compared in: normalizeKeyword with every separator taken out,
 * so a keyword matches however the player splits it. "PB07", "PB-07", "pb 07" and "pb_07"
 * all become "pb07". "PB-06" becomes "pb06", so it stays a different word.
 * The comparison is still exact. Nothing here is fuzzy: a misspelling never matches.
 */
export function keywordKey(input: string): string {
  return normalizeKeyword(input).replace(/ /g, "");
}

/**
 * Normalizes a redaction or accusation answer: case-insensitive, trimmed,
 * repeated spaces collapsed, curly quotes straightened.
 */
export function normalizeAnswer(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Stable key for an unordered pair of claim ids. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Splits a pair key back into its two claim ids. */
export function splitPairKey(key: string): [string, string] {
  const at = key.indexOf("|");
  return [key.slice(0, at), key.slice(at + 1)];
}
