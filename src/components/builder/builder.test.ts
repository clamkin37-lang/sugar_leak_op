import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { caseSchema, configSchema, FILE_TYPES } from "@/lib/engine/schema";
import { validateCase } from "@/lib/engine/validate";
import { runCheck, wordForForm } from "./check";
import {
  blankDraft,
  buildCase,
  caseToDraft,
  copyFile,
  formatCaseJson,
  isBlank,
  newFile,
  nextMarkupIds,
  reviveDraft,
  type Draft,
} from "./draft";
import { EXAMPLE_CASE } from "./example";
import { planMarkup } from "./markup-insert";

/**
 * The builder's promise is that what it writes is a case file the game takes.
 * These tests load the real cases, send them through the builder and back,
 * and compare. The files are read from disk here, never imported.
 */

const content = (name: string) => readFileSync(new URL(`../../../content/${name}`, import.meta.url), "utf8");
const config = configSchema.parse(JSON.parse(content("config.json")));

describe("real cases through the builder", () => {
  for (const id of ["mint-ledger", "vault-cover-up"]) {
    it(`${id} comes back as the same file`, () => {
      const original = JSON.parse(content(`cases/${id}.json`)) as Record<string, unknown>;
      const { draft, notes } = caseToDraft(original, config, "seed");
      expect(notes).toEqual([]);

      const built = buildCase(draft);
      expect(built.problems).toEqual([]);
      const back = JSON.parse(formatCaseJson(built.json)) as unknown;

      expect(back).toEqual(original);
      // Same keys in the same order, so a diff of the file stays quiet.
      expect(JSON.stringify(back)).toBe(JSON.stringify(original));
      expect(caseSchema.parse(back)).toEqual(caseSchema.parse(original));
      expect(runCheck(built, config).errors).toEqual([]);
    });

    it(`${id} survives a save in the browser`, () => {
      const { draft } = caseToDraft(JSON.parse(content(`cases/${id}.json`)) as Record<string, unknown>, config, "seed");
      expect(reviveDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    });
  }

  it("keeps optional fields in the schema's order", () => {
    const original = JSON.parse(content("cases/mint-ledger.json")) as Record<string, unknown>;
    const ordered: Record<string, unknown> = {};
    for (const key of ["id", "title", "tier"]) ordered[key] = original[key];
    ordered.timeLimitSec = 420;
    for (const key of ["briefing", "draft", "files", "hints", "accusation", "solution", "closing"]) {
      ordered[key] = original[key];
    }
    const back = JSON.parse(formatCaseJson(buildCase(caseToDraft(ordered, config, "seed").draft).json)) as unknown;
    expect(JSON.stringify(back)).toBe(JSON.stringify(ordered));
  });

  it("writes log rows on one line each and short lists inline", () => {
    const original = JSON.parse(content("cases/mint-ledger.json")) as Record<string, unknown>;
    const text = formatCaseJson(buildCase(caseToDraft(original, config, "seed").draft).json);
    // Read the expected lines from the case file itself, so editing the story does not break this test.
    const files = original.files as Array<{ type: string; locked?: boolean; unlockKeywords?: string[]; rows?: string[][] }>;
    const inline = (list: string[]) => list.map((item) => JSON.stringify(item)).join(", ");
    const sealed = files.find((file) => file.locked === true);
    const log = files.find((file) => file.type === "log");
    expect(sealed?.unlockKeywords?.length).toBeGreaterThan(0);
    expect(log?.rows?.length).toBeGreaterThan(0);
    expect(text).toContain(`\n      "unlockKeywords": [${inline(sealed?.unlockKeywords ?? [])}],`);
    expect(text).toContain(`\n        [${inline(log?.rows?.[0] ?? [])}],`);
    expect(text).toContain('\n      "locked": false,\n      "unlockKeywords": [],');
    expect(text.startsWith('{\n  "id": "mint-ledger",')).toBe(true);
  });
});

describe("starting points", () => {
  it("a blank draft is blank and fails the check in plain words", () => {
    const blank = blankDraft(config);
    expect(isBlank(blank)).toBe(true);
    const result = runCheck(buildCase(blank), config);
    expect(result.crashed).toBe(false);
    expect(result.errors).toContain("Title: this cannot be empty.");
    expect(result.errors).toContain("Files: a case needs at least one file.");
  });

  it("the example case has no errors", () => {
    const { draft, notes } = caseToDraft(EXAMPLE_CASE, config, "seed");
    expect(notes).toEqual([]);
    expect(runCheck(buildCase(draft), config).errors).toEqual([]);
  });

  it("every file template is valid as inserted", () => {
    const used = new Set<string>();
    const files = FILE_TYPES.map((type, i) => {
      const file = newFile(type, used, `seed${i}`);
      used.add(file.id);
      return file;
    });
    expect(files.map((file) => file.id)).toEqual(["EMAIL_01", "CHAT_01", "CCTV_01", "VM_01", "LOG_01", "MEMO_01"]);
    const draft: Draft = {
      ...blankDraft(config),
      id: "templates",
      title: "Templates",
      briefing: "A briefing.",
      files,
      questions: [
        {
          key: "q",
          id: "who",
          prompt: "Who?",
          options: [
            { key: "a", text: "Chef Mint" },
            { key: "b", text: "Penny Peppermint" },
          ],
          answerKey: "a",
        },
      ],
    };
    expect(validateCase(buildCase(draft).json, config).errors).toEqual([]);
    // A second file of the same type gets the next number.
    expect(newFile("memo", used, "again").id).toBe("MEMO_02");
  });

  it("a copied file gets its own id and fresh claim ids", () => {
    const memo = newFile("memo", new Set(), "seed");
    if (memo.type !== "memo") throw new Error("expected a memo");
    const original = { ...memo, body: "{{c1|One.}} and {{c2|Two.}} [REDACTED:r1]" };
    const draft: Draft = {
      ...blankDraft(config),
      files: [original],
      // c3 is still spoken for by a contradiction, so the copy must not reuse it.
      pairs: [{ key: "p", a: "c1", b: "c3", required: true, note: "" }],
    };
    const copy = copyFile(original, draft, "copy");
    expect(copy.id).toBe("MEMO_01_COPY");
    expect(copy.key).not.toBe(original.key);
    expect(copy.type === "memo" && copy.body).toBe("{{c4|One.}} and {{c5|Two.}} [REDACTED:r1]");
  });
});

describe("loading a case that is not quite right", () => {
  const odd = {
    id: 42,
    title: "Odd",
    tier: "spicy",
    timeLimitSec: "soon",
    extra: true,
    files: [
      "nope",
      { id: "FAX_01", type: "fax", title: "A fax" },
      {
        id: "MEMO_01",
        type: "memo",
        title: "T",
        timestamp: "now",
        locked: false,
        unlockKeywords: ["a, b"],
        unlockKeyword: ["typo"],
        body: "[[A]] {{c1|x}} [REDACTED:r1]",
      },
      {
        id: "LOG_01",
        type: "log",
        title: "L",
        timestamp: "now",
        locked: true,
        unlockKeywords: ["A"],
        columns: ["One", "Two"],
        rows: [["1", "2", "3"], "bad", ["only"]],
      },
    ],
    hints: ["1", "2", "3", "4"],
    accusation: { questions: [{ id: "who", prompt: "Who?", options: ["A", "B"] }, "junk"] },
    solution: {
      contradictions: [{ claims: ["c1"] }, null],
      redactions: { r1: ["A"], r9: ["ghost"], constructor: ["x"] },
      accusation: { who: "Z", when: "noon" },
    },
  };

  it("keeps the title and the picture of a hint written as a group", () => {
    const hints = [{ text: "First", title: "Look at the times", icon: "clock" }, "Second", { text: "Third", icon: "camera" }];
    const { draft } = caseToDraft({ ...odd, hints }, config, "seed");
    expect(draft.hints).toEqual(["First", "Second", "Third"]);
    expect(reviveDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    expect(buildCase(draft).json.hints).toEqual(hints);

    // Editing the text keeps the title and the picture. Clearing the text drops the whole hint.
    const edited = buildCase({ ...draft, hints: ["First, reworded", "", "Third"] }).json.hints;
    expect(edited).toEqual([{ text: "First, reworded", title: "Look at the times", icon: "clock" }, { text: "Third", icon: "camera" }]);
  });

  it("keeps what it can and says what it could not", () => {
    const { draft, notes } = caseToDraft(odd, config, "seed");
    expect(draft.files.map((file) => file.id)).toEqual(["MEMO_01", "LOG_01"]);
    expect(draft.hints).toEqual(["1", "2", "3"]);
    expect(draft.timeLimit).toBe("soon");
    expect(reviveDraft(JSON.parse(JSON.stringify(draft)))).not.toBeNull();
    const all = notes.join("\n");
    for (const piece of ['"extra"', "File 1 is not", "FAX_01", '"unlockKeyword"', "a comma", "3 hints", '"who"', '"when"', '"r9"']) {
      expect(all).toContain(piece);
    }
  });

  it("still checks and writes without throwing", () => {
    const built = buildCase(caseToDraft(odd, config, "seed").draft);
    const result = runCheck(built, config);
    expect(result.crashed).toBe(false);
    expect(result.errors).toContain("Solution, contradiction 1: pick two claims, or remove this contradiction.");
    expect(result.errors).toContain("Time limit: this should be a number, but it is text.");
    expect(JSON.parse(formatCaseJson(built.json))).toEqual(JSON.parse(JSON.stringify(built.json)));
  });
});

describe("next claim and redaction ids", () => {
  it("skips ids that are in a file or still in the solution", () => {
    const { draft } = caseToDraft(JSON.parse(content("cases/mint-ledger.json")) as Record<string, unknown>, config, "seed");
    const { index } = buildCase(draft);
    expect(nextMarkupIds(draft, index)).toEqual({ claim: "c9", redaction: "r2" });
    const withLeftovers: Draft = {
      ...draft,
      pairs: [...draft.pairs, { key: "p", a: "c9", b: "c10", required: true, note: "" }],
      redactionAnswers: { ...draft.redactionAnswers, r2: "Penny Peppermint" },
    };
    expect(nextMarkupIds(withLeftovers, index)).toEqual({ claim: "c11", redaction: "r3" });
  });
});

describe("the markup buttons", () => {
  const ids = { claim: "c3", redaction: "r2" };

  it("wraps the selection and keeps edge spaces outside", () => {
    expect(planMarkup("say hello there ", 4, 16, "token", ids)).toMatchObject({ start: 4, end: 15, insert: "[[hello there]]" });
    expect(planMarkup("He lied.", 0, 8, "claim", ids)).toMatchObject({ insert: "{{c3|He lied.}}", selectStart: 15, selectEnd: 15 });
    expect(planMarkup("a [[b]] c", 2, 7, "token", ids).insert).toBe("[[b]]");
  });

  it("leaves a word to type over when nothing is selected", () => {
    expect(planMarkup("abc", 3, 3, "token", ids)).toMatchObject({ insert: "[[clue]]", selectStart: 5, selectEnd: 9 });
    expect(planMarkup("abc", 1, 1, "claim", ids)).toMatchObject({ insert: "{{c3|statement}}", selectStart: 6, selectEnd: 15 });
  });

  it("blacks words out and remembers them as the answer", () => {
    const edit = planMarkup("by [[Chef Mint]] now", 3, 16, "redaction", ids);
    expect(edit).toMatchObject({ start: 3, end: 16, insert: "[REDACTED:r2]", redaction: { id: "r2", answer: "Chef Mint" } });
    expect(planMarkup("abc", 3, 3, "redaction", ids).redaction).toBeUndefined();
  });

  it("makes glitch tags from words, or inserts [STATIC]", () => {
    expect(planMarkup("loud crunching sound!", 0, 21, "glitch", ids)).toMatchObject({ start: 0, end: 21, insert: "[LOUD CRUNCHING SOUND]" });
    expect(planMarkup("abc", 3, 3, "glitch", ids)).toMatchObject({ start: 3, end: 3, insert: "[STATIC]" });
    // Text that cannot be a tag is left alone and the tag goes after it.
    expect(planMarkup("12:05", 0, 5, "glitch", ids)).toMatchObject({ start: 5, end: 5, insert: "[STATIC]" });
  });
});

describe("check messages in form words", () => {
  const cases: [string, string][] = [
    ['Case "x", files[2] (CCTV_HALL_01) > caption: this cannot be empty.', "File CCTV_HALL_01, caption: this cannot be empty."],
    ['Case "x", files[0] () > id: "" is not valid here.', 'File 1, id: "" is not valid here.'],
    ['Case "x", id: "" is not valid here.', 'Case id: "" is not valid here.'],
    ['Case "x", files[1] (CHAT_X) > messages[0] (item 1) > text: this cannot be empty.', "File CHAT_X, message 1, text: this cannot be empty."],
    ['Case "x", accusation > questions[0] (who) > options[2]: this cannot be empty.', 'Accusation, question "who", option 3: this cannot be empty.'],
    ['Case "x", files[3] (LOG) > rows[2][1]: there is an em dash (the long dash) here.', "File LOG, row 3, cell 2: there is an em dash (the long dash) here."],
    ['Case "x", timeLimitSec: this should be a number, but it is text.', "Time limit: this should be a number, but it is text."],
    ['Case "x": this case is marked as a draft. Set "draft" to false when the content is final.', "This case is marked as a draft. Uncheck the draft box when the content is final."],
    ['Case "x", file CCTV_01, caption: redaction "r1" has no answer. Add it under solution.redactions.', 'File CCTV_01, caption: redaction "r1" has no answer. Add it under the redaction answers.'],
    ["A line in a shape nobody expected.", "A line in a shape nobody expected."],
  ];
  for (const [from, to] of cases) {
    it(to, () => expect(wordForForm(from, "x")).toBe(to));
  }
});
