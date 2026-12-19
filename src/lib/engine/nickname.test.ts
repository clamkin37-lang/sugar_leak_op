import { describe, expect, it } from "vitest";
import { cleanNickname, isUuid } from "./nickname";

const FORMAT = "Pick a name with 2 to 16 letters, numbers, spaces, _ or -.";
const BLOCKED = "Pick a different name.";

const ok = (nickname: string) => ({ ok: true, nickname });
const badFormat = { ok: false, message: FORMAT };
const blocked = { ok: false, message: BLOCKED };

describe("cleanNickname format", () => {
  it("accepts plain names as typed", () => {
    for (const name of ["Chase", "Ron", "Nyla", "Chef Mint", "sour_dust", "Lord-Truffle", "agent 47", "X9", "42"]) {
      expect(cleanNickname(name)).toEqual(ok(name));
    }
  });

  it("trims the ends and collapses runs of spaces", () => {
    expect(cleanNickname("  Chef Mint  ")).toEqual(ok("Chef Mint"));
    expect(cleanNickname("Chef     Mint")).toEqual(ok("Chef Mint"));
    expect(cleanNickname("\tGumdrop\n")).toEqual(ok("Gumdrop"));
    expect(cleanNickname("  a   b   c  ")).toEqual(ok("a b c"));
  });

  it("keeps case, underscores and hyphens", () => {
    expect(cleanNickname("xX_Sugar-Rush_Xx")).toEqual(ok("xX_Sugar-Rush_Xx"));
  });

  it("checks length after tidying", () => {
    expect(cleanNickname("ab")).toEqual(ok("ab"));
    expect(cleanNickname("a")).toEqual(badFormat);
    expect(cleanNickname(" a ")).toEqual(badFormat);
    expect(cleanNickname("a".repeat(16))).toEqual(ok("a".repeat(16)));
    expect(cleanNickname("a".repeat(17))).toEqual(badFormat);
    // 18 characters as typed, 16 once the extra spaces go.
    expect(cleanNickname(" Peppermint  Sleut ")).toEqual(ok("Peppermint Sleut"));
    expect(cleanNickname("Peppermint Sleuth")).toEqual(badFormat);
  });

  it("rejects empty and blank names", () => {
    expect(cleanNickname("")).toEqual(badFormat);
    expect(cleanNickname("      ")).toEqual(badFormat);
  });

  it("rejects names with no letter or number", () => {
    expect(cleanNickname("--")).toEqual(badFormat);
    expect(cleanNickname("_ - _")).toEqual(badFormat);
  });

  it("rejects characters outside the allowed set", () => {
    const bad = [
      "Chef.Mint",
      "chef@mint",
      "ca$h",
      "Mint!",
      "<b>hi</b>",
      "a'b",
      'a"b',
      "a/b",
      "tab\there",
      "new\nline",
      "René",
      "Zoë",
      "candy🍬",
      "Мятный",
      "ａｂｃ",
      "a\u00a0b",
      "a\u200bb",
    ];
    for (const name of bad) {
      expect(cleanNickname(name)).toEqual(badFormat);
    }
  });

  it("rejects anything that is not a string", () => {
    for (const value of [undefined, null, 42, true, {}, [], ["Chase"], { nickname: "Chase" }]) {
      expect(cleanNickname(value)).toEqual(badFormat);
    }
  });
});

describe("cleanNickname blocklist", () => {
  it("blocks listed words in any case", () => {
    for (const name of ["shit", "SHIT", "Fuck", "bitch", "Asshole", "ass", "Nazi", "kkk"]) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks the strongest words anywhere in the name", () => {
    const names = [
      "xXbitchXx",
      "superbitch99",
      "bigasshole",
      "motherfucker",
      "the_fuckers",
      "fuckyou2",
      "fuckthis",
      "FUCKTHIS",
      "fuckoff",
      "fucks",
      "fuckme",
      "fuckjudges",
      "ohfuck",
      "what the fuckk",
    ];
    for (const name of names) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks rude compounds of the short words", () => {
    const names = [
      "shitface",
      "SHITFACE",
      "ShitFace",
      "shithead",
      "shithole",
      "shitshow",
      "bullshit",
      "dipshit",
      "holyshit",
      "dickhead",
      "cuntface",
      "xXshitheadXx",
      "bullshit2026",
      "total_bullshit",
    ];
    for (const name of names) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks those words spread across separators", () => {
    const names = [
      "b i t c h",
      "b_i_t_c_h",
      "bit-ch",
      "ass hole",
      "fuck you",
      "f u c k off",
      "f_u_c_k_this",
      "fu-ck-it",
      "shit head",
      "s h i t face",
      "bull-shit",
    ];
    for (const name of names) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks short words as a whole word", () => {
    for (const name of ["big ass", "ass_man", "kiss my ass", "holy-shit", "FuckThis", "BigAss", "oh fuck", "fuck 2026"]) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks plurals and a few longer words as a whole word", () => {
    const names = ["sluts", "Nazis", "shits", "cunts", "dicks", "asshat", "asshats", "shitty", "big sluts", "The_Nazis", "sluts99"];
    for (const name of names) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks short words spelled out as the whole name", () => {
    for (const name of ["f u c k", "f_u_c_k", "s-h-i-t", "a s s"]) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("blocks short words with numbers stuck on", () => {
    for (const name of ["fuck123", "shit99", "2ass", "ass2", "69sex69"]) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("sees through basic leetspeak", () => {
    for (const name of ["sh1t", "5h17", "a55", "4ss", "b1tch", "b17ch", "fuck3r", "4ssh0l3", "c0ck", "big a55", "n4z1"]) {
      expect(cleanNickname(name)).toEqual(blocked);
    }
  });

  it("lets innocent names through that only contain a short word", () => {
    const fine = [
      "Scunthorpe",
      "Cassie",
      "Butterscotch",
      "Peacock",
      "Hancock",
      "Dickens",
      "Grape",
      "Assassin",
      "Class Clown",
      "Bassline",
      "Matsushita",
      "Essex",
      "Sussex",
      "Cumberland",
      "Titsworth",
      "Therapist",
      "Analyst",
      "Cocoa",
      "Sextant",
      "Passion Fruit",
      "Shiitake",
      "Glass Candy",
    ];
    for (const name of fine) {
      expect(cleanNickname(name)).toEqual(ok(name));
    }
  });

  it("lets real names through that hold a rude word inside them or across a space", () => {
    const fine = [
      "Yamashita",
      "Kinoshita",
      "Ishita",
      "Akshita",
      "Harshit",
      "Dikshit",
      "Harshit Tyagi",
      "Rakshit Shetty",
      "Slutsky",
      "Nazish",
      "Nazir",
      "Class Hat",
      "Charles Luther",
      "Miles Lutz",
      "Cockburn",
      "Dickinson",
      "Pumpkin Spice",
      "Torpedo",
      "Glass Slipper",
      "Bass Solos",
    ];
    for (const name of fine) {
      expect(cleanNickname(name)).toEqual(ok(name));
    }
  });

  it("lets the cast and candy names through", () => {
    const fine = [
      "Chef Mint",
      "Lord Truffle",
      "Sticky Fingers",
      "Jawbreaker",
      "Gobstopper",
      "Sour Dust",
      "Golden Truffle",
      "Peppermint Bark",
      "Candy Cane 2026",
      "Fudge",
      "Nougat",
    ];
    for (const name of fine) {
      expect(cleanNickname(name)).toEqual(ok(name));
    }
  });

  it("does not read plain numbers as leetspeak", () => {
    for (const name of ["455", "Agent 455", "Player 1", "1337", "007", "5417"]) {
      expect(cleanNickname(name)).toEqual(ok(name));
    }
  });

  it("checks the format before the blocklist", () => {
    // Too long and rude: the player hears about the format first.
    expect(cleanNickname("fuck".repeat(5))).toEqual(badFormat);
    expect(cleanNickname("@ss")).toEqual(badFormat);
  });
});

describe("isUuid", () => {
  it("accepts 8-4-4-4-12 hex UUIDs in any case", () => {
    expect(isUuid("3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f")).toBe(true);
    expect(isUuid("3F2B8C1E-7A4D-4E9B-9C1F-0A1B2C3D4E5F")).toBe(true);
    expect(isUuid("3f2b8c1e-7A4D-4e9b-9C1F-0a1b2c3d4e5f")).toBe(true);
    // Any version, including nil and v7.
    expect(isUuid("00000000-0000-0000-0000-000000000000")).toBe(true);
    expect(isUuid("ffffffff-ffff-ffff-ffff-ffffffffffff")).toBe(true);
    expect(isUuid("018f4e5a-7b3c-7d2e-8f1a-2b3c4d5e6f70")).toBe(true);
    expect(isUuid(globalThis.crypto.randomUUID())).toBe(true);
  });

  it("rejects near misses", () => {
    const bad = [
      "",
      "3f2b8c1e7a4d4e9b9c1f0a1b2c3d4e5f",
      "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5",
      "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f0",
      "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5g",
      "3f2b8c1e_7a4d_4e9b_9c1f_0a1b2c3d4e5f",
      "{3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f}",
      " 3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f",
      "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f\n",
      "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f; drop table scores",
      "3f2b-8c1e7a4d-4e9b-9c1f-0a1b2c3d4e5f",
    ];
    for (const value of bad) {
      expect(isUuid(value)).toBe(false);
    }
  });

  it("rejects anything that is not a string", () => {
    for (const value of [undefined, null, 0, 42, true, {}, [], ["3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f"]]) {
      expect(isUuid(value)).toBe(false);
    }
  });
});
