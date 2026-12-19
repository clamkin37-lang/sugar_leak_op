import type { GameConfig } from "@/lib/engine/schema";
import { validateCase } from "@/lib/engine/validate";
import type { BuiltCase } from "./draft";

/**
 * Runs the same check as `npm run check-cases` on the builder's draft and
 * words the results for someone looking at a form, not at a JSON file.
 */

export type CheckResult = {
  /** Must be fixed before the game accepts the case. */
  errors: string[];
  /** Worth a look. The case works without fixing them. */
  warnings: string[];
  /** True when the check itself broke. No details are shown for that. */
  crashed: boolean;
};

/** Names from the case format, said the way the form says them. */
const FIELD_NAMES: Record<string, string> = {
  timeLimitSec: "time limit",
  timestamp: "time shown on the file",
  unlockKeywords: "unlock keywords",
  duration: "length",
  image: "image path",
  audio: "audio path",
  closing: "closing line",
};

const WORDS: [RegExp, string][] = [
  [/Set "draft" to false/g, "Uncheck the draft box"],
  [/solution\.redactions/g, "the redaction answers"],
  [/solution\.contradictions/g, "the contradictions"],
  [/solution\.accusation/g, "the accusation answers"],
  [/\bunlockKeywords\b/g, "unlock keywords"],
  [/\btimeLimitSec\b/g, "time limit"],
];

function named(id: string, fallback: string, quote: boolean): string {
  if (id === "" || /^item \d+$/.test(id)) return fallback;
  return quote ? `"${id}"` : id;
}

/** One step of a location like `files[2] (CCTV_HALL_01)`, in form words. */
function friendlyStep(step: string): string {
  const one = (n: string) => String(Number(n) + 1);
  let match = /^files\[(\d+)\](?: \((.*)\))?$/.exec(step);
  if (match) return `file ${named(match[2] ?? "", one(match[1]), false)}`;
  match = /^questions\[(\d+)\](?: \((.*)\))?$/.exec(step);
  if (match) return `question ${named(match[2] ?? "", one(match[1]), true)}`;
  match = /^messages\[(\d+)\](?: \(.*\))?$/.exec(step);
  if (match) return `message ${one(match[1])}`;
  match = /^contradictions\[(\d+)\](?: \(.*\))?$/.exec(step);
  if (match) return `contradiction ${one(match[1])}`;
  match = /^rows\[(\d+)\]\[(\d+)\]$/.exec(step);
  if (match) return `row ${one(match[1])}, cell ${one(match[2])}`;
  match = /^(rows|hints|options|columns)\[(\d+)\]$/.exec(step);
  if (match) return `${match[1].slice(0, -1)} ${one(match[2])}`;
  match = /^unlockKeywords\[(\d+)\]$/.exec(step);
  if (match) return `unlock keyword ${one(match[1])}`;
  return Object.hasOwn(FIELD_NAMES, step) ? FIELD_NAMES[step] : step;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The check names the case in front of every line and points at places the
 * way the JSON is laid out. In the builder there is one case and a form, so
 * the case name goes and the place is said in form words. A line in a shape
 * this does not expect is shown as it came.
 */
export function wordForForm(message: string, caseId: string): string {
  const name = `Case "${caseId}"`;
  const aboutCase = message.startsWith(`${name}: `);
  if (!aboutCase && !message.startsWith(`${name}, `)) return message;
  let rest = message.slice(name.length + 2);
  const colon = rest.indexOf(": ");
  if (!aboutCase && colon !== -1) {
    const place = rest.slice(0, colon);
    // A bare "id" is the case's own id. A file's or a question's id comes after its name.
    const where = place === "id" ? "case id" : place.split(" > ").map(friendlyStep).join(", ");
    rest = where + rest.slice(colon);
  }
  for (const [pattern, words] of WORDS) rest = rest.replace(pattern, words);
  return capital(rest);
}

export function runCheck(built: BuiltCase, config: GameConfig): CheckResult {
  try {
    const report = validateCase(built.json, config);
    const caseId = typeof built.json.id === "string" ? built.json.id : "";
    return {
      errors: [...built.problems, ...report.errors.map((message) => wordForForm(message, caseId))],
      warnings: report.warnings.map((message) => wordForForm(message, caseId)),
      crashed: false,
    };
  } catch {
    return { errors: [], warnings: [], crashed: true };
  }
}
