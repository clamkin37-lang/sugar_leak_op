import { describe, it, expect } from "vitest";
import { richTextsOf, toPublicFile, toRich } from "./public";
import { fileSchema } from "./schema";
import type { CaseFile } from "./schema";

const email = fileSchema.parse({
  id: "FW_OVERRIDE_1015",
  type: "email",
  title: "FW: Override",
  timestamp: "10:15 PM",
  locked: true,
  unlockKeywords: ["OVERRIDE", "SOUR_DUST"],
  watermark: "CONFIDENTIAL / STICKY FINGERS ONLY",
  from: "[REDACTED:sender]",
  to: "[[Facilities]]",
  subject: "Thermostat [[OVERRIDE]]",
  body: "{{c1|Set the [[East Vault]] to melt before midnight}}. Tell [REDACTED:r2] nothing.",
});

const chat = fileSchema.parse({
  id: "CHAT_BREAKROOM_02",
  type: "chat",
  title: "Breakroom chat",
  timestamp: "1:05 PM",
  channel: "#breakroom",
  messages: [
    { author: "Chef Mint", time: "1:05 PM", text: "{{c2|I stayed in the [[lobby]]}}" },
    { author: "Nougat", time: "1:06 PM", text: "Sure you did, [REDACTED:r3]." },
  ],
});

const cctv = fileSchema.parse({
  id: "CCTV_HALL_01",
  type: "cctv",
  title: "Hall camera",
  timestamp: "2:18 PM",
  camera: "CAM 01",
  image: "/evidence/cctv-hall-01.jpg",
  caption: "{{c3|[[Chef Mint]] leaves the breakroom}} with [REDACTED:r7].",
});

const voicemail = fileSchema.parse({
  id: "VM_882",
  type: "voicemail",
  title: "Voicemail 882",
  timestamp: "11:02 PM",
  from: "[[Lord Truffle]]",
  to: "[REDACTED:r4]",
  duration: "0:41",
  transcript: "You would not dare [LOUD CRUNCHING SOUND] [STATIC]",
  audio: "/evidence/vm-882.mp3",
});

const log = fileSchema.parse({
  id: "LOG_BADGE_04",
  type: "log",
  title: "Badge log",
  timestamp: "10:12 PM",
  columns: ["Time", "Who"],
  rows: [
    ["10:12 PM", "[REDACTED:r5]"],
    ["10:40 PM", "{{c4|[[Nougat]] swiped out}}"],
  ],
});

const memo = fileSchema.parse({
  id: "MEMO_FRIDGE_03",
  type: "memo",
  title: "Fridge memo",
  timestamp: "2:30 PM",
  body: "The fridge is off limits. Signed, [REDACTED:r6].",
});

const everyFile: CaseFile[] = [email, chat, cctv, voicemail, log, memo];

// Answers a player has not earned. None may ever show up in a public file.
const SECRET_ANSWERS = [
  "Madame Praline",
  "Baron Brittle",
  "Gummy Gus",
  "Dame Dragee",
  "Sir Sherbet",
  "Count Caramel",
  "Miss Marzipan",
];
const allRevealed = {
  sender: SECRET_ANSWERS[0],
  r2: SECRET_ANSWERS[1],
  r3: SECRET_ANSWERS[2],
  r4: SECRET_ANSWERS[3],
  r5: SECRET_ANSWERS[4],
  r6: SECRET_ANSWERS[5],
  r7: SECRET_ANSWERS[6],
};

describe("richTextsOf", () => {
  it("lists every markup field of an email", () => {
    expect(richTextsOf(email).map((entry) => entry.where)).toEqual(["from", "to", "subject", "body"]);
    expect(richTextsOf(email)[0].text).toBe("[REDACTED:sender]");
  });

  it("lists each chat message, numbered from 1", () => {
    expect(richTextsOf(chat)).toEqual([
      { where: "message 1", text: "{{c2|I stayed in the [[lobby]]}}" },
      { where: "message 2", text: "Sure you did, [REDACTED:r3]." },
    ]);
  });

  it("lists the caption of a cctv still", () => {
    expect(richTextsOf(cctv).map((entry) => entry.where)).toEqual(["caption"]);
  });

  it("lists from, to and transcript of a voicemail", () => {
    expect(richTextsOf(voicemail).map((entry) => entry.where)).toEqual(["from", "to", "transcript"]);
  });

  it("lists every log cell, numbered from 1", () => {
    expect(richTextsOf(log).map((entry) => entry.where)).toEqual([
      "row 1, column 1",
      "row 1, column 2",
      "row 2, column 1",
      "row 2, column 2",
    ]);
  });

  it("lists the body of a memo", () => {
    expect(richTextsOf(memo)).toEqual([{ where: "body", text: memo.type === "memo" ? memo.body : "" }]);
  });
});

describe("toRich", () => {
  it("leaves unsolved redactions without text", () => {
    expect(toRich("Signed, [REDACTED:r1].", {})).toEqual([
      { k: "text", v: "Signed, " },
      { k: "redaction", id: "r1" },
      { k: "text", v: "." },
    ]);
  });

  it("fills a solved redaction", () => {
    expect(toRich("Signed, [REDACTED:r1].", { r1: "Lord Truffle" })[1]).toEqual({
      k: "redaction",
      id: "r1",
      v: "Lord Truffle",
    });
  });

  it("fills a solved redaction inside a claim", () => {
    expect(toRich("{{c1|It was [REDACTED:r1]}} or [REDACTED:r2]", { r1: "Chef Mint" })).toEqual([
      {
        k: "claim",
        id: "c1",
        c: [
          { k: "text", v: "It was " },
          { k: "redaction", id: "r1", v: "Chef Mint" },
        ],
      },
      { k: "text", v: " or " },
      { k: "redaction", id: "r2" },
    ]);
  });

  it("fills every copy of the same redaction", () => {
    const rich = toRich("[REDACTED:r1] and [REDACTED:r1]", { r1: "Nougat" });
    expect(rich.filter((seg) => seg.k === "redaction")).toEqual([
      { k: "redaction", id: "r1", v: "Nougat" },
      { k: "redaction", id: "r1", v: "Nougat" },
    ]);
  });

  it("does not fill from Object.prototype", () => {
    expect(toRich("[REDACTED:constructor] [REDACTED:toString]", {})).toEqual([
      { k: "redaction", id: "constructor" },
      { k: "text", v: " " },
      { k: "redaction", id: "toString" },
    ]);
  });

  it("leaves tokens and glitch tags as they are", () => {
    expect(toRich("[[Chef Mint]] [STATIC]", { r1: "x" })).toEqual([
      { k: "token", v: "Chef Mint" },
      { k: "text", v: " " },
      { k: "glitch", v: "STATIC" },
    ]);
  });
});

describe("toPublicFile", () => {
  it("builds an email", () => {
    expect(toPublicFile(email, {})).toEqual({
      id: "FW_OVERRIDE_1015",
      title: "FW: Override",
      timestamp: "10:15 PM",
      watermark: "CONFIDENTIAL / STICKY FINGERS ONLY",
      type: "email",
      from: [{ k: "redaction", id: "sender" }],
      to: [{ k: "token", v: "Facilities" }],
      subject: [
        { k: "text", v: "Thermostat " },
        { k: "token", v: "OVERRIDE" },
      ],
      body: [
        {
          k: "claim",
          id: "c1",
          c: [
            { k: "text", v: "Set the " },
            { k: "token", v: "East Vault" },
            { k: "text", v: " to melt before midnight" },
          ],
        },
        { k: "text", v: ". Tell " },
        { k: "redaction", id: "r2" },
        { k: "text", v: " nothing." },
      ],
    });
  });

  it("builds a chat", () => {
    expect(toPublicFile(chat, {})).toEqual({
      id: "CHAT_BREAKROOM_02",
      title: "Breakroom chat",
      timestamp: "1:05 PM",
      type: "chat",
      channel: "#breakroom",
      messages: [
        {
          author: "Chef Mint",
          time: "1:05 PM",
          text: [
            {
              k: "claim",
              id: "c2",
              c: [
                { k: "text", v: "I stayed in the " },
                { k: "token", v: "lobby" },
              ],
            },
          ],
        },
        {
          author: "Nougat",
          time: "1:06 PM",
          text: [
            { k: "text", v: "Sure you did, " },
            { k: "redaction", id: "r3" },
            { k: "text", v: "." },
          ],
        },
      ],
    });
  });

  it("builds a cctv still", () => {
    expect(toPublicFile(cctv, {})).toEqual({
      id: "CCTV_HALL_01",
      title: "Hall camera",
      timestamp: "2:18 PM",
      type: "cctv",
      camera: "CAM 01",
      image: "/evidence/cctv-hall-01.jpg",
      caption: [
        {
          k: "claim",
          id: "c3",
          c: [
            { k: "token", v: "Chef Mint" },
            { k: "text", v: " leaves the breakroom" },
          ],
        },
        { k: "text", v: " with " },
        { k: "redaction", id: "r7" },
        { k: "text", v: "." },
      ],
    });
  });

  it("builds a voicemail with glitch tags", () => {
    expect(toPublicFile(voicemail, {})).toEqual({
      id: "VM_882",
      title: "Voicemail 882",
      timestamp: "11:02 PM",
      type: "voicemail",
      from: [{ k: "token", v: "Lord Truffle" }],
      to: [{ k: "redaction", id: "r4" }],
      duration: "0:41",
      transcript: [
        { k: "text", v: "You would not dare " },
        { k: "glitch", v: "LOUD CRUNCHING SOUND" },
        { k: "text", v: " " },
        { k: "glitch", v: "STATIC" },
      ],
      audio: "/evidence/vm-882.mp3",
    });
  });

  it("builds a log with rich cells", () => {
    expect(toPublicFile(log, {})).toEqual({
      id: "LOG_BADGE_04",
      title: "Badge log",
      timestamp: "10:12 PM",
      type: "log",
      columns: ["Time", "Who"],
      rows: [
        [[{ k: "text", v: "10:12 PM" }], [{ k: "redaction", id: "r5" }]],
        [
          [{ k: "text", v: "10:40 PM" }],
          [
            {
              k: "claim",
              id: "c4",
              c: [
                { k: "token", v: "Nougat" },
                { k: "text", v: " swiped out" },
              ],
            },
          ],
        ],
      ],
    });
  });

  it("builds a memo", () => {
    expect(toPublicFile(memo, {})).toEqual({
      id: "MEMO_FRIDGE_03",
      title: "Fridge memo",
      timestamp: "2:30 PM",
      type: "memo",
      body: [
        { k: "text", v: "The fridge is off limits. Signed, " },
        { k: "redaction", id: "r6" },
        { k: "text", v: "." },
      ],
    });
  });

  it("leaves out optional fields that are not set", () => {
    const quiet = fileSchema.parse({
      id: "VM_001",
      type: "voicemail",
      title: "Voicemail 1",
      timestamp: "9:00 AM",
      from: "Nougat",
      to: "Chef Mint",
      duration: "0:05",
      transcript: "Call me.",
    });
    const pub = toPublicFile(quiet, {});
    expect("audio" in pub).toBe(false);
    expect("watermark" in pub).toBe(false);
  });

  it("never passes on unlock keywords or the locked flag, for any file type", () => {
    for (const file of everyFile) {
      const withSecrets: CaseFile = { ...file, locked: true, unlockKeywords: ["SUGAR_PLUM_PASSWORD"] };
      const pub = toPublicFile(withSecrets, {});
      expect("unlockKeywords" in pub).toBe(false);
      expect("locked" in pub).toBe(false);
      expect(JSON.stringify(pub)).not.toContain("SUGAR_PLUM_PASSWORD");
      expect(JSON.stringify(pub)).not.toContain("unlockKeywords");
    }
  });

  it("carries no text for unsolved redactions, for any file type", () => {
    for (const file of everyFile) {
      const json = JSON.stringify(toPublicFile(file, {}));
      expect(json).toContain('"k":"redaction"');
      expect(json).not.toMatch(/"k":"redaction","id":"[^"]+","v"/);
    }
  });

  it("fills solved redactions in every kind of field", () => {
    const json = everyFile.map((file) => JSON.stringify(toPublicFile(file, allRevealed))).join("\n");
    for (const answer of SECRET_ANSWERS) expect(json).toContain(`"v":"${answer}"`);
  });

  it("fills only the redactions that were solved", () => {
    const pub = toPublicFile(email, { sender: "Madame Praline" });
    expect(pub.type === "email" && pub.from).toEqual([{ k: "redaction", id: "sender", v: "Madame Praline" }]);
    expect(pub.type === "email" && pub.body[2]).toEqual({ k: "redaction", id: "r2" });
  });

  it("ignores revealed answers for redactions that are not in the file", () => {
    const json = JSON.stringify(toPublicFile(memo, { r1: "Captain Crunchbar", sender: "Madame Praline" }));
    expect(json).not.toContain("Captain Crunchbar");
    expect(json).not.toContain("Madame Praline");
  });

  it("does not change the file it is given", () => {
    for (const file of everyFile) {
      const copy = structuredClone(file);
      toPublicFile(file, allRevealed);
      expect(file).toEqual(copy);
    }
  });
});
