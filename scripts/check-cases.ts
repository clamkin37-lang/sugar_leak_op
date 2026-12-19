import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CaseData } from "../src/lib/engine/schema";
import { validateContent } from "../src/lib/engine/validate";

/**
 * `npm run check-cases`: checks every case, the config and the schedule, and
 * prints what to fix in plain English. Exits with code 1 when there are errors,
 * which stops `npm run build` and keeps the last good deploy live.
 *
 * tsx does not know the "@/..." alias, so everything here uses relative imports.
 */

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));
const CONTENT_DIR = fileURLToPath(new URL("../content", import.meta.url));

/** Photos and audio that have not arrived yet. The game shows a placeholder for them. */
function missingAssets(data: CaseData): string[] {
  const out: string[] = [];
  for (const file of data.files) {
    const asset =
      file.type === "cctv"
        ? { field: "image", path: file.image }
        : file.type === "voicemail" && file.audio
          ? { field: "audio", path: file.audio }
          : null;
    if (asset && !existsSync(join(PUBLIC_DIR, asset.path))) {
      out.push(
        `Case "${data.id}", file ${file.id}, ${asset.field}: "${asset.path}" is not in the public folder yet. A placeholder will show until public${asset.path} is added.`,
      );
    }
  }
  // A hint's picture is a file too. The hint still reads fine without it, so this is a warning.
  data.hints.forEach((hint, i) => {
    if (typeof hint === "string" || hint.icon === undefined) return;
    const picture = `/art/hint-${hint.icon}.svg`;
    if (!existsSync(join(PUBLIC_DIR, picture))) {
      out.push(
        `Case "${data.id}", hint ${i + 1}, icon: the picture "${picture}" is not in the public folder. Add public${picture}, or the hint will show a broken picture.`,
      );
    }
  });
  return out;
}

function printSection(title: string, errors: string[], warnings: string[]): void {
  console.log(`\n${title}`);
  for (const error of errors) console.log(`  ERROR    ${error}`);
  for (const warning of warnings) console.log(`  WARNING  ${warning}`);
  if (errors.length === 0 && warnings.length === 0) console.log("  OK");
}

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

type RawContent = { rawCases: unknown[]; rawConfig: unknown; rawSchedule: unknown };

/** The one line of a load error that names the file and the spot in it. */
function loadErrorLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // For some files the loader puts a "Transform failed with 1 error:" line above the useful one.
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("Transform failed"));
  return lines[0] ?? "no details given";
}

/** A JSON syntax error with its line and column. Older Node versions only give a character position. */
function jsonErrorWithPlace(text: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const position = /position (\d+)/.exec(message);
  if (/line \d+ column \d+/.test(message) || !position) return message;
  const before = text.slice(0, Number(position[1]));
  return `${message} (line ${before.split("\n").length} column ${before.length - before.lastIndexOf("\n")})`;
}

/** Reads one JSON file in content/. A missing file or a typo in it throws an error that names the file. */
function readContentJson(name: string): unknown {
  const path = join(CONTENT_DIR, name);
  if (!existsSync(path)) throw new Error(`content/${name} is missing.`);
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`content/${name}: ${jsonErrorWithPlace(text, error)}`);
  }
}

async function loadContent(): Promise<RawContent | null> {
  try {
    // All three are loaded here, not imported at the top of the file, so a broken
    // JSON file gets a plain message instead of a stack trace.
    const rawConfig = readContentJson("config.json");
    const rawSchedule = readContentJson("schedule.json");
    const { rawCases } = await import("../content/cases/index");
    return { rawCases, rawConfig, rawSchedule };
  } catch (error) {
    console.log("\nERROR    Could not load the content files.");
    console.log("         These are content/config.json, content/schedule.json and the cases listed in content/cases/index.ts.");
    console.log("         A file is missing, or one is not valid JSON (look for a missing or extra comma, quote or bracket).");
    console.log(`         Details: ${loadErrorLine(error)}`);
    return null;
  }
}

async function main(): Promise<void> {
  console.log("check-cases: checking content/");
  const content = await loadContent();
  if (content === null) {
    console.log("\nSummary: the content files could not be loaded. Fix the error above and run this again.");
    process.exitCode = 1;
    return;
  }
  const { rawCases, rawConfig, rawSchedule } = content;

  const report = validateContent(rawCases, rawConfig, rawSchedule);
  let errorCount = report.errors.length;
  let warningCount = report.warnings.length;

  report.cases.forEach((entry, i) => {
    const warnings = entry.data ? [...entry.warnings, ...missingAssets(entry.data)] : entry.warnings;
    const title = entry.data?.title ? `: ${entry.data.title}` : "";
    printSection(`Case ${i + 1}, ${entry.caseId ? `"${entry.caseId}"` : "no id"}${title}`, entry.errors, warnings);
    errorCount += entry.errors.length;
    warningCount += warnings.length;
  });
  printSection("Config and schedule", report.errors, report.warnings);

  const verdict = errorCount > 0 ? "Fix the errors above, then run this again." : "Good to go.";
  console.log(
    `\nSummary: ${count(report.cases.length, "case")} checked, ${count(errorCount, "error")}, ${count(warningCount, "warning")}. ${verdict}`,
  );
  if (errorCount > 0) process.exitCode = 1;
}

void main();
