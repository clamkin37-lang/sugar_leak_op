import { describe, it, expect } from "vitest";
import { richTextsOf } from "./public";
import { fileSchema } from "./schema";
import type { GameConfig } from "./schema";
import { validateCase, validateContent } from "./validate";

const EM_DASH = "\u2014";
const PLAIN_ONLY = "markup does not work in this field. Type plain text here, with no [[ ]], {{ }} or [REDACTED].";

const config: GameConfig = {
  gameName: "Test Game",
  launchDate: "2026-12-19",
  tiers: [
    { id: "quick", label: "Quick to Melt", timeLimitSec: 300 },
    { id: "chewy", label: "Chewy", timeLimitSec: 600 },
  ],
  penalties: { redaction: 15, contradiction: 30, accusation: 60, hint: 30 },
  rankBadges: [{ maxRank: null, label: "Detective" }],
  hintTraces: ["Sticky fingerprint"],
  share: { right: "R", wrong: "W" },
};

/** A small case with nothing wrong: no errors and no warnings. */
function goodCase() {
  return {
    id: "test-tin",
    title: "The Test Tin",
    tier: "quick",
    briefing: "A tin of toffee is gone. Start with the breakroom chat.",
    files: [
      {
        id: "CHAT_01",
        type: "chat",
        title: "Breakroom chat",
        timestamp: "1:05 PM",
        locked: false,
        unlockKeywords: [] as string[],
        channel: "#breakroom",
        messages: [
          { author: "Chef Mint", time: "1:05 PM", text: "{{c1|I stayed in the lobby until 3:00 PM.}} Ask [[Chef Mint]]." },
          { author: "Dot", time: "1:06 PM", text: "Somebody pull the Project Jawbreaker memo." },
        ],
      },
      {
        id: "CCTV_01",
        type: "cctv",
        title: "Hall camera",
        timestamp: "2:18 PM",
        locked: false,
        unlockKeywords: [] as string[],
        camera: "CAM 2",
        image: "/evidence/cctv-01.jpg",
        caption: "{{c2|[REDACTED:r1] leaves the breakroom at 2:18 PM.}}",
      },
      {
        id: "MEMO_01",
        type: "memo",
        title: "Jawbreaker memo",
        timestamp: "9:00 AM",
        locked: true,
        unlockKeywords: ["PROJECT_JAWBREAKER"],
        body: "The tin sits in room [[B12]]. Badge code is GUMDROP 7.",
      },
    ],
    // A hint is plain text or a group, so the tests can swap in either.
    hints: ["Read the chat.", "Check the camera.", "Compare the times."] as (string | Record<string, string>)[],
    accusation: {
      questions: [{ id: "who", prompt: "Who took the tin?", options: ["Chef Mint", "Dot"] }],
    },
    solution: {
      contradictions: [{ claims: ["c1", "c2"], required: true }],
      redactions: { r1: ["Chef Mint"] } as Record<string, string[]>,
      accusation: { who: "Chef Mint" } as Record<string, string>,
    },
  };
}

type Fixture = ReturnType<typeof goodCase>;

/**
 * One plain file of each type, to add to the good case. None is locked and
 * none holds markup. No text repeats inside a file, so a test can find a
 * field by what it says.
 */
const oneOfEach = {
  email: {
    id: "MAIL_01",
    type: "email",
    title: "Order for one tin",
    timestamp: "8:00 AM",
    watermark: "KITCHEN COPY",
    from: "Dot",
    to: "Kitchen staff",
    subject: "Tin order",
    body: "One tin, as agreed.",
  },
  chat: {
    id: "CHAT_02",
    type: "chat",
    title: "Kitchen chat",
    timestamp: "8:05 AM",
    channel: "#kitchen",
    messages: [{ author: "Dot", time: "8:06 AM", text: "Order placed." }],
  },
  cctv: {
    id: "CCTV_02",
    type: "cctv",
    title: "Dock camera",
    timestamp: "8:10 AM",
    camera: "CAM 3",
    image: "/evidence/cctv-02.jpg",
    caption: "A cart at the dock.",
  },
  voicemail: {
    id: "VM_01",
    type: "voicemail",
    title: "Front desk voicemail",
    timestamp: "8:15 AM",
    from: "Unknown caller",
    to: "Front desk",
    duration: "0:14",
    audio: "/evidence/vm-01.mp3",
    transcript: "Leave the tin where it is.",
  },
  log: {
    id: "LOG_01",
    type: "log",
    title: "Supply log",
    timestamp: "9:30 AM",
    columns: ["Time", "Name"],
    rows: [["9:00 AM", "Dot"]],
  },
  memo: {
    id: "MEMO_09",
    type: "memo",
    title: "Kitchen memo",
    timestamp: "8:20 AM",
    body: "Count the tins every night.",
  },
};

/** Validates the good case after one change. */
function check(change: (raw: Fixture) => void) {
  const raw = goodCase();
  change(raw);
  return validateCase(raw, config);
}

function lockedMemo(id: string, keywords: string[], body: string): Fixture["files"][number] {
  return { id, type: "memo", title: "Sealed memo", timestamp: "9:30 AM", locked: true, unlockKeywords: keywords, body };
}

describe("validateCase", () => {
  it("passes a clean case with no errors or warnings", () => {
    const report = validateCase(goodCase(), config);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.caseId).toBe("test-tin");
    expect(report.data?.files).toHaveLength(3);
  });

  describe("1. shape", () => {
    it("names a misspelled field and the missing one, then stops", () => {
      const { title, ...rest } = goodCase();
      const report = validateCase({ ...rest, tittle: title, tier: "nope" }, config);
      expect(report.data).toBeNull();
      expect(report.caseId).toBe("test-tin");
      expect(report.errors).toEqual([
        'Case "test-tin", title: this field is missing. Add it.',
        'Case "test-tin": unknown field "tittle". Check the spelling.',
      ]);
    });

    it("gives a readable location inside a file", () => {
      const raw = goodCase();
      const report = validateCase(
        { ...raw, files: [raw.files[0], { ...raw.files[1], caption: "" }, { ...raw.files[2], colour: "red" }] },
        config,
      );
      expect(report.errors).toEqual([
        'Case "test-tin", files[1] (CCTV_01) > caption: this cannot be empty.',
        'Case "test-tin", files[2] (MEMO_01): unknown field "colour". Check the spelling.',
      ]);
    });

    it("explains wrong types, bad ids and unknown file types in plain words", () => {
      const raw = goodCase();
      const report = validateCase(
        {
          ...raw,
          id: "Test Tin",
          timeLimitSec: "300",
          files: [{ ...raw.files[0], type: "fax" }, { title: "No id or type" }],
          hints: ["a", "b", "c", "d"],
          solution: { ...raw.solution, redactions: { "r 1": ["Chef Mint"] } },
        },
        config,
      );
      expect(report.errors).toEqual([
        'Case "Test Tin", id: "Test Tin" is not valid here. Use lowercase letters, numbers and dashes, like "mint-ledger".',
        'Case "Test Tin", timeLimitSec: this should be a number, but it is text.',
        'Case "Test Tin", files[0] (CHAT_01) > type: "fax" is not a file type. Use one of: email, chat, cctv, voicemail, log, memo.',
        'Case "Test Tin", files[1] (item 2) > type: this file has no "type". Use one of: email, chat, cctv, voicemail, log, memo.',
        'Case "Test Tin", hints: a case can have at most 3 hints.',
        'Case "Test Tin", solution > redactions: "r 1" is not a valid name here. Use letters, numbers, dashes and underscores, like "c1".',
      ]);
    });

    it("never leaks raw zod wording", () => {
      const report = validateCase({ id: 7, files: "none", accusation: { questions: [] }, solution: null }, config);
      expect(report.caseId).toBeNull();
      expect(report.errors.length).toBeGreaterThan(3);
      for (const error of report.errors) {
        expect(error).toMatch(/^Case with no id/);
        expect(error).not.toMatch(/Invalid input|Too small|Too big|Unrecognized|expected/);
      }
    });

    it("handles input that is not an object", () => {
      expect(validateCase(null, config).errors).toEqual([
        "Case with no id: this should be a group in { }, but it is empty (null).",
      ]);
    });
  });

  it("2. rejects a tier that is not in the config", () => {
    const report = check((raw) => {
      raw.tier = "quik";
    });
    expect(report.errors).toEqual(['Case "test-tin", tier: "quik" is not a tier in the config. Use one of: quick, chewy.']);
  });

  describe("3. duplicates", () => {
    it("rejects two files with the same id", () => {
      const report = check((raw) => {
        raw.files.push({ ...lockedMemo("MEMO_01", [], "Spare copy."), locked: false });
      });
      expect(report.errors).toEqual([
        'Case "test-tin", file MEMO_01, id: more than one file uses this id. Give each file its own id.',
      ]);
    });

    it("rejects two questions with the same id", () => {
      const report = check((raw) => {
        raw.accusation.questions.push({ id: "who", prompt: "Who helped?", options: ["Chef Mint", "Dot"] });
      });
      expect(report.errors).toEqual([
        'Case "test-tin", accusation, question "who": more than one question uses this id. Give each question its own id.',
      ]);
    });

    it("rejects a repeated option inside one question", () => {
      const report = check((raw) => {
        raw.accusation.questions[0].options.push("dot");
      });
      expect(report.errors).toEqual([
        'Case "test-tin", accusation, question "who", options: "Dot" is listed more than once. Remove the copy.',
      ]);
    });
  });

  describe("4. markup", () => {
    it("reports a markup problem with its file and field", () => {
      const report = check((raw) => {
        raw.files[2].body = "The tin sits in room [[B12. Badge code is GUMDROP 7.";
      });
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(/^Case "test-tin", file MEMO_01, body: Stray or unclosed markup/);
    });

    it("names the chat message that has the problem", () => {
      const report = check((raw) => {
        const messages = raw.files[0].messages;
        if (messages) messages[1].text = "Pull the Project Jawbreaker memo. [REDACTED]";
      });
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(/^Case "test-tin", file CHAT_01, message 2: "\[REDACTED\]" needs an id/);
    });

    it("rejects every kind of markup in the briefing, which is shown as plain text", () => {
      for (const briefing of [
        "A tin of [[toffee]] is gone.",
        "{{c9|Nobody saw a thing.}}",
        "Ask [REDACTED:r9].",
        "A tin of toffee]] is gone.",
      ]) {
        const report = check((raw) => {
          raw.briefing = briefing;
        });
        expect(report.errors).toEqual([`Case "test-tin", briefing: ${PLAIN_ONLY}`]);
      }
    });

    it("rejects markup in the other plain fields and says where", () => {
      const report = check((raw) => {
        raw.title = "The [[Test]] Tin";
        raw.files[0].title = "Breakroom chat at [[1:05 PM]]";
        raw.files[0].timestamp = "{{c8|1:05 PM}}";
        raw.files[0].channel = "#[[breakroom]]";
        const messages = raw.files[0].messages;
        if (messages) {
          messages[0].author = "[[Chef Mint]]";
          messages[1].time = "[REDACTED:r1]";
        }
        raw.files[1].camera = "[[CAM 2]]";
        raw.files[2].unlockKeywords = ["PROJECT_JAWBREAKER", "[[Project Jawbreaker]]"];
        raw.hints[0] = "Ask [[Chef Mint]].";
        raw.accusation.questions[0].prompt = "Who took the [[tin]]?";
      });
      expect(report.errors).toEqual([
        `Case "test-tin", title: ${PLAIN_ONLY}`,
        `Case "test-tin", files[0] (CHAT_01) > title: ${PLAIN_ONLY}`,
        `Case "test-tin", files[0] (CHAT_01) > timestamp: ${PLAIN_ONLY}`,
        `Case "test-tin", files[0] (CHAT_01) > channel: ${PLAIN_ONLY}`,
        `Case "test-tin", files[0] (CHAT_01) > messages[0] (item 1) > author: ${PLAIN_ONLY}`,
        `Case "test-tin", files[0] (CHAT_01) > messages[1] (item 2) > time: ${PLAIN_ONLY}`,
        `Case "test-tin", files[1] (CCTV_01) > camera: ${PLAIN_ONLY}`,
        `Case "test-tin", files[2] (MEMO_01) > unlockKeywords[1]: ${PLAIN_ONLY}`,
        `Case "test-tin", hints[0]: ${PLAIN_ONLY}`,
        `Case "test-tin", accusation > questions[0] (who) > prompt: ${PLAIN_ONLY}`,
      ]);
    });

    it("rejects markup in the answer key, the closing line, watermarks, log headers and voicemail lengths", () => {
      const raw = goodCase();
      const report = validateCase(
        {
          ...raw,
          closing: "The [[tin]] is back.",
          files: [
            ...raw.files,
            { ...oneOfEach.log, watermark: "[[SEALED]]", columns: ["Time", "[[Name]]"] },
            { ...oneOfEach.voicemail, duration: "[[0:14]]" },
          ],
          solution: {
            ...raw.solution,
            contradictions: [{ claims: ["c1", "c2"], required: true, note: "See [[CCTV_01]]." }],
            explanation: "{{c1|He lied.}}",
          },
        },
        config,
      );
      expect(report.errors).toEqual([
        `Case "test-tin", files[3] (LOG_01) > watermark: ${PLAIN_ONLY}`,
        `Case "test-tin", files[3] (LOG_01) > columns[1]: ${PLAIN_ONLY}`,
        `Case "test-tin", files[4] (VM_01) > duration: ${PLAIN_ONLY}`,
        `Case "test-tin", solution > contradictions[0] (item 1) > note: ${PLAIN_ONLY}`,
        `Case "test-tin", solution > explanation: ${PLAIN_ONLY}`,
        `Case "test-tin", closing: ${PLAIN_ONLY}`,
      ]);
    });

    it("leaves all-caps square brackets alone in plain fields", () => {
      const report = check((raw) => {
        raw.briefing = "The line went dead. [STATIC] Start with the breakroom chat.";
        raw.files[1].camera = "[OFFLINE] CAM 2";
      });
      expect(report.errors).toEqual([]);
    });

    /** Every string in a value, however deep. */
    function stringsIn(value: unknown): string[] {
      if (typeof value === "string") return [value];
      if (typeof value !== "object" || value === null) return [];
      return Object.values(value).flatMap(stringsIn);
    }

    /** A copy with a change made to every string that passes the test. */
    function rewrite(value: unknown, wanted: (text: string) => boolean, change: (text: string) => string): unknown {
      if (typeof value === "string") return wanted(value) ? change(value) : value;
      if (Array.isArray(value)) return value.map((item) => rewrite(item, wanted, change));
      if (typeof value !== "object" || value === null) return value;
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, rewrite(inner, wanted, change)]));
    }

    // The validator keeps its own list of the fields the game parses. These two tests fail if that
    // list and richTextsOf (the game's list) ever disagree, in either direction.
    describe.each(Object.values(oneOfEach))("file type $type", (plain) => {
      const file = fileSchema.parse(plain);
      const parsed = new Set(richTextsOf(file).map((entry) => entry.text));
      // Fields that are checked by a pattern, or are not text players read.
      const fixed = new Set(["id", "type", "image", "audio"].map((key) => (plain as Record<string, unknown>)[key]));

      it("has no repeated text, so each field can be found by what it says", () => {
        const all = stringsIn(plain);
        expect(new Set(all).size).toBe(all.length);
      });

      it("accepts markup in every field the game parses", () => {
        const marked = rewrite(plain, (text) => parsed.has(text), (text) => `[[${text}]]`);
        const report = check((raw) => {
          raw.files.push(marked as (typeof raw.files)[number]);
        });
        expect(report.errors).toEqual([]);
      });

      it("rejects markup in every other field", () => {
        const others = stringsIn(plain).filter((text) => !parsed.has(text) && !fixed.has(text));
        expect(others.length).toBeGreaterThan(1);
        const marked = rewrite(plain, (text) => others.includes(text), (text) => `[[${text}]]`);
        const report = check((raw) => {
          raw.files.push(marked as (typeof raw.files)[number]);
        });
        expect(report.errors).toHaveLength(others.length);
        for (const error of report.errors) expect(error).toContain(PLAIN_ONLY);
      });
    });
  });

  describe("4b. log rows", () => {
    it("rejects a row with too few or too many cells and names the file and the row", () => {
      const report = check((raw) => {
        raw.files.push({
          ...oneOfEach.log,
          columns: ["Time", "Name", "Item"],
          rows: [["9:00 AM", "Dot", "Toffee"], ["9:05 AM", "Dot"], ["9:10 AM", "Dot", "Toffee", "extra"], [], ["9:20 AM"]],
        } as unknown as (typeof raw.files)[number]);
      });
      expect(report.errors).toEqual([
        'Case "test-tin", file LOG_01, row 2: this row has 2 cells, but the log has 3 columns. Give every row one cell per column. Use "" for an empty cell.',
        'Case "test-tin", file LOG_01, row 3: this row has 4 cells, but the log has 3 columns. Give every row one cell per column. Use "" for an empty cell.',
        'Case "test-tin", file LOG_01, row 4: this row has 0 cells, but the log has 3 columns. Give every row one cell per column. Use "" for an empty cell.',
        'Case "test-tin", file LOG_01, row 5: this row has 1 cell, but the log has 3 columns. Give every row one cell per column. Use "" for an empty cell.',
      ]);
    });

    it("accepts full rows, including rows with empty cells", () => {
      const report = check((raw) => {
        raw.files.push({
          ...oneOfEach.log,
          columns: ["Time", "Name", "Item"],
          rows: [
            ["9:00 AM", "Dot", "Toffee"],
            ["9:05 AM", "", ""],
          ],
        } as unknown as (typeof raw.files)[number]);
      });
      expect(report.errors).toEqual([]);
    });
  });

  it("5. rejects a claim id used twice in the case", () => {
    const report = check((raw) => {
      raw.files[2].body = "{{c1|The tin never left room [[B12]].}}";
    });
    expect(report.errors).toEqual([
      'Case "test-tin", claim "c1": this id is used 2 times (file CHAT_01, message 1; file MEMO_01, body). Give each claim its own id.',
    ]);
  });

  describe("6. redactions and their answers", () => {
    it("rejects a redaction with no answer", () => {
      const report = check((raw) => {
        raw.files[1].caption = "{{c2|[REDACTED:r1] leaves the breakroom with [REDACTED:r2].}}";
      });
      expect(report.errors).toEqual([
        'Case "test-tin", file CCTV_01, caption: redaction "r2" has no answer. Add it under solution.redactions.',
      ]);
    });

    it("rejects an answer for a redaction no file uses", () => {
      const report = check((raw) => {
        raw.solution.redactions.r7 = ["Chef Mint"];
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.redactions: "r7" is not used in any file. Add [REDACTED:r7] to a file or delete this answer.',
      ]);
    });
  });

  describe("7. contradictions", () => {
    it("rejects a claim id that is not in any file", () => {
      const report = check((raw) => {
        raw.solution.contradictions[0].claims = ["c1", "c5"];
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.contradictions, pair 1 ("c1" and "c5"): claim "c5" is not in any file. Mark it like {{c5|the statement}} or fix the id.',
      ]);
    });

    it("rejects a pair made of the same claim twice", () => {
      const report = check((raw) => {
        raw.solution.contradictions.push({ claims: ["c2", "c2"], required: false });
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.contradictions, pair 2 ("c2" and "c2"): both sides are the same claim. A contradiction needs two different claims.',
      ]);
    });

    it("rejects the same pair listed twice, in either order", () => {
      const report = check((raw) => {
        raw.solution.contradictions.push({ claims: ["c2", "c1"], required: false });
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.contradictions, pair 2 ("c2" and "c1"): this pair is listed more than once. Remove the copy.',
      ]);
    });
  });

  describe("8. locked files", () => {
    it("rejects a locked file with no unlock keyword", () => {
      const report = check((raw) => {
        raw.files[2].unlockKeywords = [];
      });
      expect(report.errors).toEqual([
        'Case "test-tin", file MEMO_01, unlockKeywords: this file is locked but has no unlock keyword. Add at least one.',
      ]);
    });

    it("warns when a file that is not locked has keywords", () => {
      const report = check((raw) => {
        raw.files[1].unlockKeywords = ["HALL"];
      });
      expect(report.errors).toEqual([]);
      expect(report.warnings).toEqual([
        'Case "test-tin", file CCTV_01, unlockKeywords: this file is not locked, so its keywords do nothing. Set "locked" to true or remove them.',
      ]);
    });

    it("rejects a locked file whose keywords appear nowhere players can read", () => {
      const report = check((raw) => {
        raw.files[2].unlockKeywords = ["SOUR_DUST", "OVERRIDE"];
      });
      expect(report.errors).toEqual([
        'Case "test-tin", file MEMO_01, unlockKeywords: none of its keywords ("SOUR_DUST", "OVERRIDE") appear in text players can reach, so this file can never be unlocked. Put one of them in the briefing or in a file players can open. A keyword has to be written out whole, not as part of a longer word.',
      ]);
    });

    it("does not count a keyword that only appears inside the locked file itself", () => {
      const report = check((raw) => {
        raw.files[2].unlockKeywords = ["GUMDROP 7"];
      });
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(/file MEMO_01, unlockKeywords: none of its keywords \("GUMDROP 7"\)/);
    });

    it("follows chains: a keyword inside one locked file can open the next", () => {
      const report = check((raw) => {
        raw.files.push(lockedMemo("MEMO_02", ["gumdrop-7"], "Nothing else to see."));
      });
      expect(report.errors).toEqual([]);
    });

    it("finds keywords in the briefing, titles, chat authors and log headers", () => {
      const report = check((raw) => {
        raw.briefing = "A tin of toffee is gone. Mind the sugar rush.";
        raw.files.push(
          { ...oneOfEach.log, columns: ["Time", "Badge holder"] } as unknown as (typeof raw.files)[number],
          lockedMemo("MEMO_A", ["SUGAR_RUSH"], "From the briefing."),
          lockedMemo("MEMO_B", ["hall camera"], "From a title."),
          lockedMemo("MEMO_C", ["DOT"], "From a chat author."),
          lockedMemo("MEMO_D", ["badge-holder"], "From a log header."),
        );
      });
      expect(report.errors).toEqual([]);
    });

    it("does not count a keyword that is only part of a longer word", () => {
      // The open files say "Jawbreaker", "breakroom" and "memo", never "jaw", "break" or "mem" on their own.
      const report = check((raw) => {
        raw.files[2].unlockKeywords = ["JAW", "MEM"];
        raw.files.push(lockedMemo("MEMO_02", ["BREAK", "PROJECT JAW"], "Nothing else to see."));
      });
      expect(report.errors).toHaveLength(2);
      expect(report.errors[0]).toMatch(/file MEMO_01, unlockKeywords: none of its keywords \("JAW", "MEM"\)/);
      expect(report.errors[1]).toMatch(/file MEMO_02, unlockKeywords: none of its keywords \("BREAK", "PROJECT JAW"\)/);
    });

    it("counts a keyword that sits next to punctuation, and one with punctuation in it", () => {
      const report = check((raw) => {
        const messages = raw.files[0].messages;
        if (messages) messages[1].text = "Pull the (Project Jawbreaker) memo for Dr. Dot's desk, room B-12, at 2:06 PM.";
        raw.files.push(
          lockedMemo("MEMO_02", ["Dr. Dot"], "A name with a period in it."),
          lockedMemo("MEMO_03", ["b 12"], "A hyphen typed as a space."),
          lockedMemo("MEMO_04", ["2:06 PM"], "A time."),
          lockedMemo("MEMO_05", ["#breakroom"], "The channel name."),
          lockedMemo("MEMO_06", ["DOT"], "A name before an apostrophe."),
        );
      });
      expect(report.errors).toEqual([]);
    });

    it("treats accented letters as part of a word", () => {
      const report = check((raw) => {
        const messages = raw.files[0].messages;
        if (messages) messages[1].text = "Somebody pull the Project Jawbreaker memo from the caf\u00e9.";
        raw.files.push(lockedMemo("MEMO_02", ["CAF"], "Not a whole word."));
      });
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(/file MEMO_02, unlockKeywords: none of its keywords \("CAF"\)/);
    });

    it("does not count text hidden behind a redaction", () => {
      const report = check((raw) => {
        raw.files[0].messages = [
          { author: "Chef Mint", time: "1:05 PM", text: "{{c1|I stayed in the lobby until 3:00 PM.}} Ask [[Chef Mint]]." },
          { author: "Dot", time: "1:06 PM", text: "Somebody pull the [REDACTED:r1] memo." },
        ];
        raw.files[2].unlockKeywords = ["CHEF MINT MEMO"];
      });
      expect(report.errors).toHaveLength(1);
      expect(report.errors[0]).toMatch(/file MEMO_01, unlockKeywords: none of its keywords/);
    });

    it("reports every file in a chain that never opens", () => {
      const report = check((raw) => {
        raw.files[2].unlockKeywords = ["NOWHERE"];
        raw.files.push(lockedMemo("MEMO_02", ["B12"], "Only reachable through MEMO_01."));
      });
      expect(report.errors).toHaveLength(2);
      expect(report.errors[0]).toMatch(/file MEMO_01, unlockKeywords: none of its keywords \("NOWHERE"\)/);
      expect(report.errors[1]).toMatch(/file MEMO_02, unlockKeywords: none of its keywords \("B12"\)/);
    });
  });

  it("9. rejects a redaction whose answers are never a token", () => {
    const report = check((raw) => {
      raw.solution.redactions.r1 = ["Lord Truffle", "Truffle"];
    });
    expect(report.errors).toEqual([
      'Case "test-tin", solution.redactions, "r1": none of its answers ("Lord Truffle", "Truffle") appear as a token in a file, so players could never pick it from the evidence tray. Mark it in a file, like [[Lord Truffle]].',
    ]);
  });

  it("9. does not count a token in the briefing, which never reaches the evidence tray", () => {
    const report = check((raw) => {
      raw.briefing = "A tin of toffee is gone. Ask [[Lord Truffle]].";
      raw.solution.redactions.r1 = ["Lord Truffle"];
    });
    expect(report.errors).toEqual([
      'Case "test-tin", solution.redactions, "r1": none of its answers ("Lord Truffle") appear as a token in a file, so players could never pick it from the evidence tray. Mark it in a file, like [[Lord Truffle]].',
      `Case "test-tin", briefing: ${PLAIN_ONLY}`,
    ]);
  });

  it("9. accepts an answer that matches a token ignoring capitals and spacing", () => {
    const report = check((raw) => {
      raw.solution.redactions.r1 = ["The Chef", "chef  mint"];
    });
    expect(report.errors).toEqual([]);
  });

  describe("10. accusation", () => {
    it("rejects a question with no answer", () => {
      const report = check((raw) => {
        raw.accusation.questions.push({ id: "when", prompt: "When?", options: ["1:05 PM", "2:18 PM"] });
      });
      expect(report.errors).toEqual(['Case "test-tin", solution.accusation: question "when" has no answer. Add it.']);
    });

    it("rejects an answer for a question that does not exist", () => {
      const report = check((raw) => {
        raw.solution.accusation.how = "Spatula";
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.accusation: "how" is not a question in this case. Fix the id or delete this answer.',
      ]);
    });

    it("rejects an answer that is not exactly one of the options", () => {
      const report = check((raw) => {
        raw.solution.accusation.who = "chef mint";
      });
      expect(report.errors).toEqual([
        'Case "test-tin", solution.accusation, "who": the answer "chef mint" is not one of the options ("Chef Mint", "Dot"). It must match one option exactly.',
      ]);
    });
  });

  it("11. rejects an em dash anywhere and says where", () => {
    const report = check((raw) => {
      raw.title = `The Test Tin ${EM_DASH} Part One`;
      raw.files[1].caption = `{{c2|[REDACTED:r1] leaves the breakroom ${EM_DASH} at 2:18 PM.}}`;
      raw.hints[2] = `Compare ${EM_DASH} the times.`;
    });
    expect(report.errors).toEqual([
      'Case "test-tin", title: there is an em dash (the long dash) here. Use a period, comma or colon instead.',
      'Case "test-tin", files[1] (CCTV_01) > caption: there is an em dash (the long dash) here. Use a period, comma or colon instead.',
      'Case "test-tin", hints[2]: there is an em dash (the long dash) here. Use a period, comma or colon instead.',
    ]);
  });

  describe("12. warnings", () => {
    it("warns about a draft", () => {
      const report = validateCase({ ...goodCase(), draft: true }, config);
      expect(report.errors).toEqual([]);
      expect(report.warnings).toEqual([
        'Case "test-tin": this case is marked as a draft. Set "draft" to false when the content is final.',
      ]);
    });

    it("warns when no contradiction is required", () => {
      const report = check((raw) => {
        raw.solution.contradictions[0].required = false;
      });
      expect(report.errors).toEqual([]);
      expect(report.warnings).toEqual([
        'Case "test-tin", solution.contradictions: there is no required contradiction, so the accusation is open from the start.',
      ]);
    });

    it("accepts a hint with a title and a picture next to plain text hints", () => {
      const report = check((raw) => {
        raw.hints = [{ text: "Read the chat.", title: "Read the claims", icon: "messages" }, { text: "Check the camera." }, "Compare the times."];
      });
      expect(report.errors).toEqual([]);
      expect(report.warnings).toEqual([]);
    });

    it("explains a hint of the wrong shape in plain words", () => {
      const report = check((raw) => {
        raw.hints = [{ text: "Read the chat.", icon: "magnifier" }, { title: "No text" }, "Compare the times."];
      });
      const shape =
        'a hint is text in quotes, or a group like { "text": "...", "title": "...", "icon": "clock" }. The text is required. The icon is one of: clock, messages, camera.';
      expect(report.errors).toEqual([
        `Case "test-tin", hints[0] (item 1): ${shape}`,
        `Case "test-tin", hints[1] (item 2): ${shape}`,
      ]);
    });

    it("checks the text and the title of a hint for markup and em dashes", () => {
      const report = check((raw) => {
        raw.hints = [{ text: "Ask [[Chef Mint]].", title: `Read ${EM_DASH} the claims` }, "Check the camera.", "Compare the times."];
      });
      expect(report.errors).toEqual([
        `Case "test-tin", hints[0] (item 1) > text: ${PLAIN_ONLY}`,
        'Case "test-tin", hints[0] (item 1) > title: there is an em dash (the long dash) here. Use a period, comma or colon instead.',
      ]);
    });

    it("warns about fewer than 3 hints", () => {
      const report = check((raw) => {
        raw.hints = ["Read the chat."];
      });
      expect(report.warnings).toEqual(['Case "test-tin", hints: there is 1 hint. Players expect 3.']);
    });

    it("warns about a time limit under a minute", () => {
      const report = validateCase({ ...goodCase(), timeLimitSec: 5 }, config);
      expect(report.errors).toEqual([]);
      expect(report.warnings).toEqual([
        'Case "test-tin", timeLimitSec: 5 is under one minute. The limit is in seconds, so 5 minutes is 300.',
      ]);
    });
  });
});

describe("validateContent", () => {
  const chewyCase = () => ({ ...goodCase(), id: "chewy-tin", tier: "chewy" });
  const schedule = { "2026-12-19": { quick: "test-tin", chewy: "chewy-tin" } };

  it("passes clean content", () => {
    const report = validateContent([goodCase(), chewyCase()], config, schedule);
    expect(report).toMatchObject({ ok: true, errors: [], warnings: [] });
    expect(report.cases.map((entry) => entry.caseId)).toEqual(["test-tin", "chewy-tin"]);
  });

  it("stops at a broken config and explains it plainly", () => {
    const { gameName, ...rest } = config;
    const report = validateContent(
      [goodCase()],
      { ...rest, gameNam: gameName, tiers: [{ id: "quick", label: "Quick to Melt", timeLimitSec: 0 }] },
      schedule,
    );
    expect(report.ok).toBe(false);
    expect(report.cases).toEqual([]);
    expect(report.errors).toEqual([
      "Config (content/config.json), gameName: this field is missing. Add it.",
      "Config (content/config.json), tiers[0] (quick) > timeLimitSec: this must be more than 0.",
      'Config (content/config.json): unknown field "gameNam". Check the spelling.',
    ]);
  });

  it("explains a schedule with a bad date or a bad entry", () => {
    const report = validateContent([goodCase(), chewyCase()], config, {
      "12/19": { quick: "test-tin" },
      "2026-12-20": "test-tin",
    });
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([
      'Schedule (content/schedule.json): "12/19" is not a valid name here. Use YYYY-MM-DD.',
      "Schedule (content/schedule.json), 2026-12-20: this should be a group in { }, but it is text.",
    ]);
  });

  it("is not ok when a case has errors, and keeps them in that case's report", () => {
    const report = validateContent([{ ...goodCase(), tier: "quik" }, chewyCase()], config, {});
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([]);
    expect(report.cases[0].errors).toHaveLength(1);
    expect(report.cases[1].errors).toEqual([]);
  });

  it("names a case with no id by its place in the list", () => {
    const { id, ...rest } = chewyCase();
    const report = validateContent([goodCase(), { ...rest, name: id }], config, {});
    expect(report.cases[1].errors).toEqual([
      "Case number 2 in the list (no id), id: this field is missing. Add it.",
      'Case number 2 in the list (no id): unknown field "name". Check the spelling.',
    ]);
  });

  it("rejects two cases with the same id", () => {
    const report = validateContent([goodCase(), goodCase(), chewyCase()], config, schedule);
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual(['Case "test-tin": more than one case uses this id. Give each case its own id.']);
  });

  it("rejects schedule entries with an unknown tier, an unknown case or the wrong tier", () => {
    const report = validateContent([goodCase(), chewyCase()], config, {
      "2026-12-19": { quick: "chewy-tin", chewy: "missing-tin" },
      "2026-12-20": { hard: "test-tin" },
    });
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([
      'Schedule (content/schedule.json), 2026-12-19 > quick: case "chewy-tin" belongs to tier "chewy", not "quick". Move it to the right tier.',
      'Schedule (content/schedule.json), 2026-12-19 > chewy: case "missing-tin" does not exist. Check the id against the files in content/cases.',
      'Schedule (content/schedule.json), 2026-12-20 > hard: "hard" is not a tier in the config. Use one of: quick, chewy.',
      'Schedule (content/schedule.json), 2026-12-20 > hard: case "test-tin" belongs to tier "quick", not "hard". Move it to the right tier.',
    ]);
  });

  it("warns about a tier with no case", () => {
    const report = validateContent([goodCase()], config, {});
    expect(report.ok).toBe(true);
    expect(report.warnings).toEqual([
      'Config (content/config.json), tier "chewy": no case uses this tier yet, so players will see "Coming soon".',
    ]);
  });
});
