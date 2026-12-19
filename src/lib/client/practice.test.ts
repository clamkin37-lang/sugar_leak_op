import { describe, expect, it } from "vitest";
import {
  CLAIMS,
  CLUE,
  DELIVERY_NOTE,
  LAST_STEP,
  NO_ROOM,
  NO_TRAY,
  PHOTO,
  PRACTICE_CASE,
  PRACTICE_DONE_KEY,
  RECEIPT,
  ROOM_OPTIONS,
  STEPS,
  TRAY_OPTIONS,
  checkCompare,
  checkReport,
  checkReveal,
  checkSearch,
  initialPractice,
  normalizeQuery,
  practiceReducer,
  stopStatus,
} from "./practice";
import type { PracticeAction, PracticeState } from "./practice";

const play = (actions: PracticeAction[], from: PracticeState = initialPractice) =>
  actions.reduce(practiceReducer, from);

/** The right moves for each step, without the Next that follows. */
const SOLVE: PracticeAction[][] = [
  [{ type: "collect" }],
  [{ type: "setQuery", value: "Tray 9" }, { type: "search" }],
  [{ type: "setTray", value: "Tray 9" }, { type: "reveal" }],
  [{ type: "togglePick", id: "runner" }, { type: "togglePick", id: "receipt" }, { type: "confirm" }],
  [{ type: "setRoom", value: "Oven room" }, { type: "report" }],
];

const NEXT: PracticeAction = { type: "next" };

/** Solves steps 1 to count and presses Next after each, so the player stands on step count + 1. */
const solveThrough = (count: number) => play(SOLVE.slice(0, count).flatMap((moves) => [...moves, NEXT]));

describe("the search", () => {
  it("lowercases and drops spaces, underscores and hyphens", () => {
    expect(normalizeQuery("TRAY-9")).toBe("tray9");
    expect(normalizeQuery("  tray _ 9 ")).toBe("tray9");
    expect(normalizeQuery("")).toBe("");
  });

  it("accepts every spelling of the clue", () => {
    for (const query of ["Tray 9", "tray 9", "Tray9", "tray_9", "TRAY-9", "  Tray  9  ", "tRaY\t9"]) {
      expect(checkSearch(query), query).toBe(true);
    }
  });

  it("rejects anything else", () => {
    for (const query of ["", " ", "tray", "9", "Tray 6", "Tray 12", "tray 99", "tray nine", "Tray 9.", "crown"]) {
      expect(checkSearch(query), query).toBe(false);
    }
  });
});

describe("the answers", () => {
  it("reveals only with the right tray", () => {
    expect(TRAY_OPTIONS.filter(checkReveal)).toEqual(["Tray 9"]);
    expect(checkReveal("")).toBe(false);
  });

  it("takes the two statements in either order and nothing else", () => {
    expect(checkCompare(["runner", "receipt"])).toBe(true);
    expect(checkCompare(["receipt", "runner"])).toBe(true);
    expect(checkCompare([])).toBe(false);
    expect(checkCompare(["runner"])).toBe(false);
    expect(checkCompare(["receipt"])).toBe(false);
    expect(checkCompare(["runner", "runner"])).toBe(false);
    expect(checkCompare(["runner", "receipt", "runner"])).toBe(false);
  });

  it("reports only the oven room", () => {
    expect(ROOM_OPTIONS.filter(checkReport)).toEqual(["Oven room"]);
    expect(checkReport("")).toBe(false);
  });
});

describe("the script", () => {
  it("has five steps and offers the right answer in each list", () => {
    expect(STEPS.map((step) => step.name)).toEqual(["Collect", "Search", "Reveal", "Compare", "Report"]);
    expect(LAST_STEP).toBe(4);
    expect(TRAY_OPTIONS).toEqual(["Tray 6", "Tray 9", "Tray 12"]);
    expect(ROOM_OPTIONS).toEqual(["Lobby", "Oven room", "Loading dock"]);
    expect(CLAIMS.map((claim) => claim.id)).toEqual(["runner", "receipt"]);
    expect(DELIVERY_NOTE.before + CLUE + DELIVERY_NOTE.after).toBe(
      "One prize cupcake on Tray 9, with a gold crown on top.",
    );
    expect(CLUE + RECEIPT.rest).toBe(STEPS[2].success);
    expect(CLAIMS[1].text).toBe(STEPS[2].success);
    expect(PRACTICE_DONE_KEY).toBe("osl.practice.done");
  });

  it("uses no em dashes, en dashes or curly quotes", () => {
    const words = [
      PRACTICE_CASE,
      NO_TRAY,
      NO_ROOM,
      PHOTO.description,
      ...Object.values(DELIVERY_NOTE),
      ...Object.values(RECEIPT),
      ...STEPS.flatMap((step) => Object.values(step)),
      ...CLAIMS.flatMap((claim) => Object.values(claim)),
    ];
    for (const text of words) expect(text).not.toMatch(/[\u2013\u2014\u2018\u2019\u201c\u201d]/);
  });
});

describe("a run through practice", () => {
  it("starts on step 1 with nothing done and no focus move", () => {
    expect(initialPractice.step).toBe(0);
    expect(initialPractice.solved).toEqual([false, false, false, false, false]);
    expect(initialPractice.focus).toBeNull();
    expect(initialPractice.announcement).toBeNull();
  });

  it("finishes with the right answers, one Next at a time", () => {
    const end = play(SOLVE.flatMap((moves, index) => (index < LAST_STEP ? [...moves, NEXT] : moves)));
    expect(end.step).toBe(LAST_STEP);
    expect(end.solved).toEqual([true, true, true, true, true]);
    expect(end.problem).toBeNull();
    expect(end.announcement?.text).toBe("Crown recovered. The cupcake can go to the judges.");
    expect(end.focus?.target).toBe("end");
    expect(end.picked).toEqual(["runner", "receipt"]);
  });

  it("never moves on by itself", () => {
    const solved = play(SOLVE[0]);
    expect(solved.step).toBe(0);
    expect(solved.solved[0]).toBe(true);
    expect(solved.announcement?.text).toBe("1 clue saved.");
    expect(solved.focus?.target).toBe("next");
    expect(play([NEXT], solved).step).toBe(1);
  });

  it("does not let Next pass an unfinished step", () => {
    expect(play([NEXT])).toBe(initialPractice);
    const onSearch = solveThrough(1);
    expect(play([NEXT], onSearch)).toBe(onSearch);
  });

  it("gives a nudge and another try after a wrong search", () => {
    const onSearch = solveThrough(1);
    const wrong = play([{ type: "setQuery", value: "Tray 6" }, { type: "search" }], onSearch);
    expect(wrong.step).toBe(1);
    expect(wrong.solved[1]).toBe(false);
    expect(wrong.problem).toBe("Use the tray number saved in your notebook.");
    expect(wrong.announcement?.text).toBe(wrong.problem);
    expect(wrong.query).toBe("Tray 6");

    const right = play([{ type: "setQuery", value: "tray_9" }, { type: "search" }], wrong);
    expect(right.solved[1]).toBe(true);
    expect(right.problem).toBeNull();
    expect(right.announcement?.text).toBe("Oven room receipt unlocked.");
  });

  it("sends the focus to the field when the search is empty", () => {
    const empty = play([{ type: "search" }], solveThrough(1));
    expect(empty.problem).toBe("Use the tray number saved in your notebook.");
    expect(empty.focus?.target).toBe("field");
  });

  it("announces the same nudge again on a second wrong try", () => {
    const onSearch = solveThrough(1);
    const first = play([{ type: "setQuery", value: "nope" }, { type: "search" }], onSearch);
    const second = play([{ type: "search" }], first);
    expect(second.announcement?.text).toBe(first.announcement?.text);
    expect(second.announcement?.id).not.toBe(first.announcement?.id);
    // The focus stays on the button that was pressed.
    expect(second.focus).toBe(first.focus);
  });

  it("asks for a tray before it checks one, and keeps a wrong choice", () => {
    const onReveal = solveThrough(2);
    const none = play([{ type: "reveal" }], onReveal);
    expect(none.problem).toBe(NO_TRAY);
    expect(none.focus?.target).toBe("field");

    const wrong = play([{ type: "setTray", value: "Tray 12" }, { type: "reveal" }], none);
    expect(wrong.problem).toBe("Check which tray carried the prize cupcake.");
    expect(wrong.tray).toBe("Tray 12");
    expect(wrong.solved[2]).toBe(false);

    const right = play([{ type: "setTray", value: "Tray 9" }, { type: "reveal" }], wrong);
    expect(right.solved[2]).toBe(true);
    expect(right.announcement?.text).toBe("Tray 9 reached the oven room at two.");
  });

  it("needs both statements, keeps them as A and B, and takes either order", () => {
    const onCompare = solveThrough(3);
    const one = play([{ type: "togglePick", id: "receipt" }, { type: "confirm" }], onCompare);
    expect(one.problem).toBe("Use the runner's statement and the receipt for the same tray.");
    expect(one.picked).toEqual(["receipt"]);

    const both = play([{ type: "togglePick", id: "runner" }], one);
    expect(both.picked).toEqual(["receipt", "runner"]);
    expect(play([{ type: "togglePick", id: "receipt" }], both).picked).toEqual(["runner"]);
    expect(play([{ type: "togglePick", id: "nobody" }], both)).toBe(both);

    const confirmed = play([{ type: "confirm" }], both);
    expect(confirmed.solved[3]).toBe(true);
    expect(confirmed.picked).toEqual(["receipt", "runner"]);
    expect(confirmed.announcement?.text).toBe("The receipt puts Tray 9 in another room.");
  });

  it("asks for a room before it checks one, and keeps a wrong choice", () => {
    const onReport = solveThrough(4);
    const none = play([{ type: "report" }], onReport);
    expect(none.problem).toBe(NO_ROOM);
    expect(none.focus?.target).toBe("field");

    const wrong = play([{ type: "setRoom", value: "Lobby" }, { type: "report" }], none);
    expect(wrong.problem).toBe("Look for the gold crown beside the oven.");
    expect(wrong.room).toBe("Lobby");
    expect(wrong.solved[4]).toBe(false);
    expect(wrong.ended).toBe(false);
  });

  it("ignores answers that belong to another step or to a finished one", () => {
    expect(play([{ type: "search" }, { type: "reveal" }, { type: "confirm" }, { type: "report" }])).toBe(
      initialPractice,
    );
    const solved = play(SOLVE[0]);
    expect(play([{ type: "collect" }], solved)).toBe(solved);
  });
});

describe("back, repeat, skip and replay", () => {
  it("skips to the next step without calling the skipped one done", () => {
    const skipped = play([{ type: "skip" }]);
    expect(skipped.step).toBe(1);
    expect(skipped.solved[0]).toBe(false);
    expect(skipped.focus?.target).toBe("heading");
    expect(stopStatus(skipped, 0)).toBe("skipped");
    expect(stopStatus(skipped, 1)).toBe("current");
    expect(stopStatus(skipped, 2)).toBe("later");
  });

  it("ends the practice when the last step is skipped", () => {
    const end = play(Array.from({ length: 5 }, (): PracticeAction => ({ type: "skip" })));
    expect(end.step).toBe(LAST_STEP);
    expect(end.ended).toBe(true);
    expect(end.solved).toEqual([false, false, false, false, false]);
    expect(end.focus?.target).toBe("end");
    // Back reopens it.
    const back = play([{ type: "back" }], end);
    expect(back.step).toBe(3);
    expect(back.ended).toBe(false);
  });

  it("goes back, and stops at step 1", () => {
    const onSearch = solveThrough(1);
    const back = play([{ type: "back" }], onSearch);
    expect(back.step).toBe(0);
    expect(back.solved[0]).toBe(true);
    expect(stopStatus(back, 0)).toBe("done");
    expect(play([{ type: "back" }], back)).toBe(back);
  });

  it("repeats only the step on screen", () => {
    const onReveal = play([{ type: "setTray", value: "Tray 6" }, { type: "reveal" }], solveThrough(2));
    const again = play([{ type: "repeat" }], onReveal);
    expect(again.step).toBe(2);
    expect(again.tray).toBe("");
    expect(again.problem).toBeNull();
    expect(again.solved).toEqual([true, true, false, false, false]);
    expect(again.focus?.target).toBe("heading");

    const undone = play([{ type: "repeat" }], play(SOLVE[0]));
    expect(undone.solved[0]).toBe(false);
    expect(undone.step).toBe(0);
  });

  it("clears the answer when a finished step is repeated", () => {
    const solved = play(SOLVE[4], solveThrough(4));
    expect(solved.solved[4]).toBe(true);
    const again = play([{ type: "repeat" }], solved);
    expect(again.solved[4]).toBe(false);
    expect(again.room).toBe("");
    expect(again.ended).toBe(false);
  });

  it("replays from step 1 with everything cleared", () => {
    const far = play([{ type: "setRoom", value: "Lobby" }, { type: "report" }], solveThrough(4));
    const fresh = play([{ type: "replay" }], far);
    expect({ ...fresh, focus: null, tick: 0 }).toEqual(initialPractice);
    expect(fresh.focus?.target).toBe("heading");
  });

  it("clears the nudge when the step changes", () => {
    const wrong = play([{ type: "setQuery", value: "nope" }, { type: "search" }], solveThrough(1));
    expect(wrong.problem).not.toBeNull();
    const moved = play([{ type: "skip" }], wrong);
    expect(moved.problem).toBeNull();
    expect(moved.announcement).toBeNull();
  });

  it("marks a finished step done even while it is on screen", () => {
    const solved = play(SOLVE[0]);
    expect(stopStatus(solved, 0)).toBe("done");
    expect(stopStatus(solved, 1)).toBe("later");
  });
});
