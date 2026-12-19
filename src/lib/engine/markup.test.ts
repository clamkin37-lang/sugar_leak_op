import { describe, it, expect } from "vitest";
import { parseMarkup, summarizeMarkup, toPlainText } from "./markup";
import type { Rich } from "./types";

/** Parses text that is expected to be clean, and fails the test if it is not. */
function clean(input: string): Rich {
  const parsed = parseMarkup(input);
  expect(parsed.issues).toEqual([]);
  return parsed.segments;
}

function issuesOf(input: string): string[] {
  return parseMarkup(input).issues.map((issue) => issue.message);
}

describe("parseMarkup: plain text", () => {
  it("returns one text segment", () => {
    expect(clean("Nothing sweet here.")).toEqual([{ k: "text", v: "Nothing sweet here." }]);
  });

  it("returns nothing for an empty string", () => {
    expect(parseMarkup("")).toEqual({ segments: [], issues: [] });
  });

  it("keeps line breaks", () => {
    expect(clean("Line one.\nLine two.")).toEqual([{ k: "text", v: "Line one.\nLine two." }]);
  });

  it("leaves single brackets and braces alone", () => {
    expect(clean("See [1] and {maybe} and a [note].")).toEqual([
      { k: "text", v: "See [1] and {maybe} and a [note]." },
    ]);
  });
});

describe("parseMarkup: tokens", () => {
  it("parses a token", () => {
    expect(clean("Ask [[Chef Mint]] about it.")).toEqual([
      { k: "text", v: "Ask " },
      { k: "token", v: "Chef Mint" },
      { k: "text", v: " about it." },
    ]);
  });

  it("parses tokens next to each other and at the edges", () => {
    expect(clean("[[2:18 PM]][[Room 4B]]")).toEqual([
      { k: "token", v: "2:18 PM" },
      { k: "token", v: "Room 4B" },
    ]);
  });

  it("trims a token and collapses its spaces", () => {
    expect(clean("[[  Chef   Mint ]]")).toEqual([{ k: "token", v: "Chef Mint" }]);
    expect(clean("[[Chef\nMint]]")).toEqual([{ k: "token", v: "Chef Mint" }]);
  });

  it("keeps capitals, so a codename token is not mistaken for a glitch tag", () => {
    expect(clean("[[PROJECT JAWBREAKER]]")).toEqual([{ k: "token", v: "PROJECT JAWBREAKER" }]);
  });

  it("reports an empty token and drops it", () => {
    const parsed = parseMarkup("Before [[ ]] after");
    expect(parsed.segments).toEqual([{ k: "text", v: "Before  after" }]);
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].message).toMatch(/Empty token/);
  });

  it("reports a token with brackets inside and keeps it as text", () => {
    const parsed = parseMarkup("[[Chef [STATIC] Mint]]");
    expect(parsed.segments).toEqual([{ k: "text", v: "[[Chef [STATIC] Mint]]" }]);
    expect(parsed.issues[0].message).toMatch(/brackets inside/);
  });
});

describe("parseMarkup: redactions", () => {
  it("parses a redaction with no text", () => {
    expect(clean("Signed, [REDACTED:r1].")).toEqual([
      { k: "text", v: "Signed, " },
      { k: "redaction", id: "r1" },
      { k: "text", v: "." },
    ]);
  });

  it("allows dashes, underscores and spaces around the id", () => {
    expect(clean("[REDACTED:sender_1]")).toEqual([{ k: "redaction", id: "sender_1" }]);
    expect(clean("[REDACTED:who-2]")).toEqual([{ k: "redaction", id: "who-2" }]);
    expect(clean("[REDACTED: r1 ]")).toEqual([{ k: "redaction", id: "r1" }]);
  });

  it("allows the same redaction twice", () => {
    expect(clean("[REDACTED:r1] and [REDACTED:r1]")).toEqual([
      { k: "redaction", id: "r1" },
      { k: "text", v: " and " },
      { k: "redaction", id: "r1" },
    ]);
  });

  it("reports a redaction without an id and keeps it as text", () => {
    for (const input of ["[REDACTED]", "[REDACTED:]", "[REDACTED:two words]", "[REDACTED:-r1]"]) {
      const parsed = parseMarkup(input);
      expect(parsed.segments).toEqual([{ k: "text", v: input }]);
      expect(parsed.issues).toHaveLength(1);
      expect(parsed.issues[0].message).toMatch(/needs an id/);
    }
  });

  it("does not treat lowercase as a redaction", () => {
    expect(clean("[redacted:r1]")).toEqual([{ k: "text", v: "[redacted:r1]" }]);
  });
});

describe("parseMarkup: glitch tags", () => {
  it("parses the tags from the brief", () => {
    expect(clean("[STATIC]")).toEqual([{ k: "glitch", v: "STATIC" }]);
    expect(clean("[UNINTELLIGIBLE]")).toEqual([{ k: "glitch", v: "UNINTELLIGIBLE" }]);
    expect(clean("[CRUNCHING SOUND]")).toEqual([{ k: "glitch", v: "CRUNCHING SOUND" }]);
    expect(clean("[LOUD CRUNCHING SOUND]")).toEqual([{ k: "glitch", v: "LOUD CRUNCHING SOUND" }]);
  });

  it("parses a tag in the middle of a transcript", () => {
    expect(clean("You cannot [STATIC] the vault [LOUD CRUNCHING SOUND] wait")).toEqual([
      { k: "text", v: "You cannot " },
      { k: "glitch", v: "STATIC" },
      { k: "text", v: " the vault " },
      { k: "glitch", v: "LOUD CRUNCHING SOUND" },
      { k: "text", v: " wait" },
    ]);
  });

  it("collapses repeated spaces inside a tag", () => {
    expect(clean("[LOUD   CRUNCHING SOUND]")).toEqual([{ k: "glitch", v: "LOUD CRUNCHING SOUND" }]);
  });

  it("needs capital letters only", () => {
    for (const input of ["[Static]", "[STATIC 2]", "[A]", "[ STATIC ]", "[STATIC!]"]) {
      expect(clean(input)).toEqual([{ k: "text", v: input }]);
    }
  });
});

describe("parseMarkup: claims", () => {
  it("parses a plain claim", () => {
    expect(clean("{{c1|I was in the lobby the whole time}}")).toEqual([
      { k: "claim", id: "c1", c: [{ k: "text", v: "I was in the lobby the whole time" }] },
    ]);
  });

  it("parses a claim with text around it", () => {
    expect(clean("He said: {{c1|I never left}}. Sure.")).toEqual([
      { k: "text", v: "He said: " },
      { k: "claim", id: "c1", c: [{ k: "text", v: "I never left" }] },
      { k: "text", v: ". Sure." },
    ]);
  });

  it("parses tokens, redactions and glitch tags inside a claim", () => {
    expect(clean("{{c2|[[Chef Mint]] met [REDACTED:r1] at [[2:18 PM]] [STATIC] by the fridge}}")).toEqual([
      {
        k: "claim",
        id: "c2",
        c: [
          { k: "token", v: "Chef Mint" },
          { k: "text", v: " met " },
          { k: "redaction", id: "r1" },
          { k: "text", v: " at " },
          { k: "token", v: "2:18 PM" },
          { k: "text", v: " " },
          { k: "glitch", v: "STATIC" },
          { k: "text", v: " by the fridge" },
        ],
      },
    ]);
  });

  it("parses several claims in one field", () => {
    const segments = clean("{{c1|First}} and {{c2|Second}}");
    expect(segments.map((seg) => (seg.k === "claim" ? seg.id : seg.k))).toEqual(["c1", "text", "c2"]);
  });

  it("trims the id and keeps bars inside the statement", () => {
    expect(clean("{{ c1 |left | right}}")).toEqual([
      { k: "claim", id: "c1", c: [{ k: "text", v: "left | right" }] },
    ]);
  });

  it("lets a claim run over a line break", () => {
    expect(clean("{{c1|Line one.\nLine two.}}")).toEqual([
      { k: "claim", id: "c1", c: [{ k: "text", v: "Line one.\nLine two." }] },
    ]);
  });

  it("reports a claim with no bar and keeps its words as text", () => {
    const parsed = parseMarkup("{{I was in the lobby}}");
    expect(parsed.segments).toEqual([{ k: "text", v: "I was in the lobby" }]);
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].message).toMatch(/needs an id and a bar/);
  });

  it("reports a claim with a bad id and keeps the statement as text", () => {
    const parsed = parseMarkup("{{claim one|I was in the lobby}}");
    expect(parsed.segments).toEqual([{ k: "text", v: "I was in the lobby" }]);
    expect(parsed.issues[0].message).toMatch(/needs an id and a bar/);
  });

  it("reports an empty claim and drops it", () => {
    const parsed = parseMarkup("Then {{c1| }} nothing.");
    expect(parsed.segments).toEqual([{ k: "text", v: "Then  nothing." }]);
    expect(parsed.issues[0].message).toMatch(/Claim "c1" is empty/);
  });

  it("reports a claim inside a claim", () => {
    const messages = issuesOf("{{c1|outer {{c2|inner}} tail}}");
    expect(messages.some((message) => /cannot nest/.test(message))).toBe(true);
  });
});

describe("parseMarkup: stray markup", () => {
  it("reports unclosed or unopened brackets and braces", () => {
    for (const input of [
      "Ask [[Chef Mint about it",
      "Ask Chef Mint]] about it",
      "{{c1|I was in the lobby",
      "I was in the lobby}}",
    ]) {
      const messages = issuesOf(input);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatch(/Stray or unclosed markup/);
    }
  });

  it("names the spot so the writer can find it", () => {
    expect(issuesOf("Ask [[Chef Mint about it")[0]).toContain("[[Chef Mint about it");
  });

  it("still parses the good markup around a problem", () => {
    const parsed = parseMarkup("[[Nougat]] saw [[Chef Mint at [STATIC]");
    expect(parsed.issues.length).toBeGreaterThan(0);
    expect(parsed.segments[0]).toEqual({ k: "token", v: "Nougat" });
    expect(parsed.segments[parsed.segments.length - 1]).toEqual({ k: "glitch", v: "STATIC" });
  });

  it("never throws, whatever it is given", () => {
    for (const input of ["[[", "]]", "{{", "}}", "{{|}}", "[[]]", "{{c1|}}", "[[[[a]]]]", "{{{{c1|x}}}}", "{{c1|x [[y}} z]]"]) {
      expect(() => parseMarkup(input)).not.toThrow();
      expect(parseMarkup(input).issues.length).toBeGreaterThan(0);
    }
  });

  it("does not turn a redaction with a missing bracket into a redaction", () => {
    const parsed = parseMarkup("Signed, [REDACTED:r1 and gone");
    expect(parsed.segments).toEqual([{ k: "text", v: "Signed, [REDACTED:r1 and gone" }]);
  });

  it("reports a bracketed tag that starts with REDACTED instead of calling it a glitch tag", () => {
    const parsed = parseMarkup("[REDACTED NAME]");
    expect(parsed.segments).toEqual([{ k: "text", v: "[REDACTED NAME]" }]);
    expect(parsed.issues[0].message).toMatch(/needs an id/);
  });

  it("gives the same result when called twice", () => {
    const input = "{{c1|[[Chef Mint]] left}} then [STATIC] and [REDACTED:r1]";
    expect(parseMarkup(input)).toEqual(parseMarkup(input));
  });
});

describe("toPlainText", () => {
  it("flattens tokens, claims and glitch tags", () => {
    const segments = clean("{{c1|[[Chef Mint]] left at [[2:18 PM]]}} then [STATIC] silence");
    expect(toPlainText(segments)).toBe("Chef Mint left at 2:18 PM then [STATIC] silence");
  });

  it("hides unsolved redactions, in and out of claims", () => {
    const segments = clean("Signed, [REDACTED:r1]. {{c1|It was [REDACTED:r2] all along}}");
    expect(toPlainText(segments)).toBe("Signed, . It was  all along");
  });

  it("shows a redaction once it carries its text", () => {
    const segments: Rich = [
      { k: "text", v: "Signed, " },
      { k: "redaction", id: "r1", v: "Lord Truffle" },
      { k: "claim", id: "c1", c: [{ k: "redaction", id: "r2", v: "Chef Mint" }, { k: "text", v: " did it" }] },
      { k: "redaction", id: "r3" },
    ];
    expect(toPlainText(segments)).toBe("Signed, Lord TruffleChef Mint did it");
  });

  it("is empty for no segments", () => {
    expect(toPlainText([])).toBe("");
  });
});

describe("summarizeMarkup", () => {
  it("lists tokens once, claims in order and every redaction", () => {
    const segments = clean(
      "[[Chef Mint]] and [REDACTED:r1]. {{c1|[[Chef Mint]] saw [[Nougat]] near [REDACTED:r2]}} {{c2|Then [REDACTED:r1] left}}",
    );
    expect(summarizeMarkup(segments)).toEqual({
      tokens: ["Chef Mint", "Nougat"],
      claims: [
        { id: "c1", text: "Chef Mint saw Nougat near " },
        { id: "c2", text: "Then  left" },
      ],
      redactions: ["r1", "r2", "r1"],
    });
  });

  it("is empty for plain text", () => {
    expect(summarizeMarkup(clean("Just words."))).toEqual({ tokens: [], claims: [], redactions: [] });
  });
});
