import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import rawConfig from "../content/config.json";
import rawSchedule from "../content/schedule.json";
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

async function loadCases(): Promise<unknown[] | null> {
  try {
    // Loaded here, not at the top, so a broken JSON file gets a plain message instead of a stack trace.
    const { rawCases } = await import("../content/cases/index");
    return rawCases;
  } catch (error) {
    console.log("\nERROR    Could not load the case files listed in content/cases/index.ts.");
    console.log("         A file is missing, or one is not valid JSON (look for a missing or extra comma, quote or bracket).");
    const details = error instanceof Error ? error.message : String(error);
    console.log(`         Details: ${details.split("\n")[0]}`);
    return null;
  }
}

async function main(): Promise<void> {
  console.log("check-cases: checking content/");
  const rawCases = await loadCases();
  if (rawCases === null) {
    console.log("\nSummary: the case files could not be loaded. Fix the error above and run this again.");
    process.exitCode = 1;
    return;
  }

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
