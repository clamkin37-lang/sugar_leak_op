import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real `check-cases` script, the way `npm run check-cases` does, on
 * throwaway copies of the content with one thing broken in each. The files in
 * this repo are never touched.
 *
 * Nothing here leans on what the content says, only on it being valid JSON,
 * so editing a case or the schedule cannot break this test.
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TSX = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");

type Outcome = { code: number; output: string };

const sandboxes: string[] = [];

/** The first case file in the folder, whatever it is called. */
const A_CASE_FILE = readdirSync(join(ROOT, "content", "cases"))
  .filter((name) => name.endsWith(".json"))
  .sort()[0];

/**
 * A copy of what the script reads, with node_modules linked in so its imports
 * resolve. The public folder is left out: without it the script only adds
 * "photo not here yet" warnings.
 */
function sandbox(): string {
  const dir = mkdtempSync(join(tmpdir(), "check-cases-"));
  sandboxes.push(dir);
  for (const part of [join("scripts", "check-cases.ts"), "content", join("src", "lib", "engine")]) {
    cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  }
  // "junction" only matters on Windows, where it needs no special rights.
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"), "junction");
  return dir;
}

/** Puts a stray comma right after the first brace, which breaks any JSON file on its first line. */
function addStrayComma(dir: string, ...file: string[]): void {
  const path = join(dir, ...file);
  writeFileSync(path, readFileSync(path, "utf8").replace("{", "{,"));
}

/** Schedules a case that does not exist, under a tier that does. */
function scheduleMissingCase(dir: string): void {
  const config = JSON.parse(readFileSync(join(dir, "content", "config.json"), "utf8")) as { tiers: { id: string }[] };
  const schedule = { "2026-12-19": { [config.tiers[0].id]: "no-such-case" } };
  writeFileSync(join(dir, "content", "schedule.json"), JSON.stringify(schedule, null, 2));
}

function run(dir: string): Promise<Outcome> {
  return new Promise((resolve) => {
    const args = [TSX, "--conditions=react-server", join("scripts", "check-cases.ts")];
    execFile(process.execPath, args, { cwd: dir }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      resolve({ code, output: `${stdout}${stderr}` });
    });
  });
}

const scenarios = {
  clean: () => {},
  scheduleTypo: (dir: string) => addStrayComma(dir, "content", "schedule.json"),
  configTypo: (dir: string) => addStrayComma(dir, "content", "config.json"),
  caseTypo: (dir: string) => addStrayComma(dir, "content", "cases", A_CASE_FILE),
  missingFile: (dir: string) => rmSync(join(dir, "content", "schedule.json")),
  wrongCase: scheduleMissingCase,
};

const outcomes = {} as Record<keyof typeof scenarios, Outcome>;

beforeAll(async () => {
  // All at once: each run starts its own Node process.
  await Promise.all(
    Object.entries(scenarios).map(async ([name, breakIt]) => {
      const dir = sandbox();
      breakIt(dir);
      outcomes[name as keyof typeof scenarios] = await run(dir);
    }),
  );
}, 120_000);

afterAll(() => {
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true });
});

/** A stack trace, or the name of a raw JavaScript error, has no place in output written for Chase. */
function expectPlain(output: string): void {
  expect(output).not.toMatch(/^\s+at .+:\d+:\d+\)?$/m);
  expect(output).not.toContain("SyntaxError");
  expect(output).not.toContain("node:internal");
  expect(output).not.toContain("Transform failed");
}

describe("npm run check-cases", () => {
  it("passes the content in this repo", () => {
    expect(outcomes.clean.output).toMatch(/Summary: \d+ cases? checked, 0 errors, \d+ warnings?\. Good to go\./);
    expect(outcomes.clean.code).toBe(0);
  });

  it.each([
    ["scheduleTypo", "schedule.json"],
    ["configTypo", "config.json"],
    ["caseTypo", A_CASE_FILE],
    ["missingFile", "schedule.json"],
  ] as const)("explains a file it cannot load in plain words and fails the build (%s)", (name, file) => {
    const { code, output } = outcomes[name];
    expect(code).toBe(1);
    expect(output).toContain("ERROR    Could not load the content files.");
    expect(output).toContain("Summary: the content files could not be loaded. Fix the error above and run this again.");
    // The one detail line names the broken file.
    const details = output.split("\n").filter((line) => line.includes("Details:"));
    expect(details).toHaveLength(1);
    expect(details[0]).toContain(file);
    expectPlain(output);
  });

  it("says where a JSON typo is", () => {
    // The stray comma is the second character of the first line.
    expect(outcomes.scheduleTypo.output).toMatch(/Details: content\/schedule\.json: .+\(line 1 column 2\)/);
    expect(outcomes.configTypo.output).toMatch(/Details: content\/config\.json: .+\(line 1 column 2\)/);
  });

  it("says plainly when a file is missing", () => {
    expect(outcomes.missingFile.output).toContain("Details: content/schedule.json is missing.");
  });

  it("reports a content mistake as an error and fails the build", () => {
    const { code, output } = outcomes.wrongCase;
    expect(code).toBe(1);
    expect(output).toMatch(
      /ERROR {4}Schedule \(content\/schedule\.json\), 2026-12-19 > [a-z0-9-]+: case "no-such-case" does not exist\./,
    );
    expect(output).toContain("Fix the errors above, then run this again.");
    expectPlain(output);
  });
});
