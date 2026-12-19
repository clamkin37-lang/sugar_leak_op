/**
 * Leaderboard nickname cleaning. A light filter for a public board at a school
 * event, not a moderation system.
 */

const BAD_FORMAT = "Pick a name with 2 to 16 letters, numbers, spaces, _ or -.";
const BLOCKED = "Pick a different name.";

/**
 * Words kept off the leaderboard, in two lists.
 *
 * ANYWHERE words are caught anywhere in the name, after spaces, underscores
 * and hyphens are removed: "superbitch99", "fuckthis", "f u c k off". A word
 * goes here only when no innocent name contains it, even across a space
 * ("Class Hat" holds "asshat", "Miles Lutz" holds "slut").
 */
const ANYWHERE = [
  "nigger",
  "nigga",
  "faggot",
  "retard",
  "tranny",
  "chink",
  "hitler",
  "bitch",
  "whore",
  "pussy",
  "penis",
  "asshole",
  "fuck",
  "shitface",
  "shithead",
  "shithole",
  "shitshow",
  "bullshit",
  "dipshit",
  "holyshit",
  "dickhead",
  "cuntface",
];

/**
 * WHOLE_WORD words only match a whole word or the whole name, with or without
 * a plural "s", because innocent names contain them: "Scunthorpe", "Cassie",
 * "Peacock", "Matsushita", "Harshit", "Slutsky", "Nazish".
 */
const WHOLE_WORD = new Set([
  "shit",
  "shitty",
  "cunt",
  "cock",
  "dick",
  "slut",
  "tits",
  "rape",
  "nazi",
  "kike",
  "dyke",
  "spic",
  "pedo",
  "asshat",
  "ass",
  "fag",
  "cum",
  "kkk",
  "sex",
]);

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

/** Lowercases, maps leetspeak to letters and drops everything that is not a letter. */
function unleet(text: string): string {
  return text
    .toLowerCase()
    .replace(/[013457@$]/g, (char) => LEET[char] ?? char)
    .replace(/[^a-z]/g, "");
}

function lettersOnly(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Two readings of a piece of text: digits as leetspeak ("sh1t") and digits as
 * noise ("shit99"). Plain numbers get no leetspeak reading, so "Agent 455" is fine.
 */
function readings(text: string): string[] {
  return /[a-z]/i.test(text) ? [unleet(text), lettersOnly(text)] : [];
}

function isBlocked(nickname: string): boolean {
  // The whole name with separators removed catches "b i t c h" and "f_u_c_k off".
  const whole = readings(nickname);
  if (whole.some((text) => ANYWHERE.some((word) => text.includes(word)))) return true;

  // Whole words. A capital after a lowercase letter starts a new word, as in "BigAss".
  const words = new Set(whole);
  for (const chunk of nickname.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[ _-]+/)) {
    for (const reading of readings(chunk)) words.add(reading);
    // Digits also split words, so "ass2" and "2ass" count.
    for (const run of chunk.toLowerCase().split(/[^a-z]+/)) words.add(run);
  }
  for (const word of words) {
    if (WHOLE_WORD.has(word)) return true;
    // A plural counts too: "sluts" and "nazis" are caught, "Slutsky" and "Nazish" are not.
    if (word.endsWith("s") && WHOLE_WORD.has(word.slice(0, -1))) return true;
  }
  return false;
}

/**
 * Tidies and checks a leaderboard nickname: 2 to 16 characters of ASCII
 * letters, numbers, spaces, underscore and hyphen, and not on the blocklist.
 */
export function cleanNickname(raw: unknown): { ok: true; nickname: string } | { ok: false; message: string } {
  if (typeof raw !== "string") return { ok: false, message: BAD_FORMAT };
  const nickname = raw.trim().replace(/ +/g, " ");
  // At least one letter or number, so the board never shows a name like "- -".
  if (!/^[A-Za-z0-9 _-]{2,16}$/.test(nickname) || !/[A-Za-z0-9]/.test(nickname)) {
    return { ok: false, message: BAD_FORMAT };
  }
  if (isBlocked(nickname)) return { ok: false, message: BLOCKED };
  return { ok: true, nickname };
}

/** Any 8-4-4-4-12 hex UUID, upper or lower case. Used for the device id. */
export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}
