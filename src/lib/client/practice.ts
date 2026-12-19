/**
 * Practice with Pip: a one-minute guided mystery, "The missing crown", that
 * walks a new player through the five moves of the real game. It shares
 * nothing with the daily cases: no timer, no penalties, no server, no board.
 * Everything here is pure, so the rules can be tested without a browser.
 */

/** The one thing practice keeps in the browser: "1" once the player has reached the end. */
export const PRACTICE_DONE_KEY = "osl.practice.done";

export const PRACTICE_CASE = "The missing crown";

/** The clue the whole practice turns on. */
export const CLUE = "Tray 9";

export type PracticeStep = {
  /** The move, as it reads on the progress row and in the step heading. */
  name: string;
  /** What Pip says. It stays on screen for the whole step. */
  line: string;
  success: string;
  retry: string;
};

export const STEPS: readonly PracticeStep[] = [
  {
    name: "Collect",
    line: "A cupcake lost its crown! Tap the tray number.",
    success: "1 clue saved.",
    retry: "Look for the number after Tray.",
  },
  {
    name: "Search",
    line: "Where did that tray go? Search Tray 9.",
    success: "Oven room receipt unlocked.",
    retry: "Use the tray number saved in your notebook.",
  },
  {
    name: "Reveal",
    line: "Which tray number fits this black bar?",
    success: "Tray 9 reached the oven room at two.",
    retry: "Check which tray carried the prize cupcake.",
  },
  {
    name: "Compare",
    line: "The runner says Tray 9 never left the lobby. Can both records be true?",
    success: "The receipt puts Tray 9 in another room.",
    retry: "Use the runner's statement and the receipt for the same tray.",
  },
  {
    name: "Report",
    line: "Where did the crown go? Check the oven room photo.",
    success: "Crown recovered. The cupcake can go to the judges.",
    retry: "Look for the gold crown beside the oven.",
  },
];

export const LAST_STEP = STEPS.length - 1;

/** The delivery note, split around the clue so the clue can be a button. */
export const DELIVERY_NOTE = {
  title: "Delivery note",
  before: "One prize cupcake on ",
  after: ", with a gold crown on top.",
};

/** The receipt. A black bar covers the tray number until step 3. */
export const RECEIPT = {
  title: "Oven room receipt",
  rest: " reached the oven room at two.",
};

export const TRAY_OPTIONS: readonly string[] = ["Tray 6", "Tray 9", "Tray 12"];

export const CLAIMS: readonly { id: string; source: string; text: string }[] = [
  { id: "runner", source: "Runner's statement", text: "Tray 9 never left the lobby." },
  { id: "receipt", source: "Oven room receipt", text: "Tray 9 reached the oven room at two." },
];

export const PHOTO = {
  src: "/art/practice-oven.jpg",
  width: 1200,
  height: 800,
  description:
    "A gold crown sits on the counter beside a pink oven. A frosted cupcake rests on a tray to its right.",
};

export const ROOM_OPTIONS: readonly string[] = ["Lobby", "Oven room", "Loading dock"];
const ROOM_ANSWER = "Oven room";

export const NO_TRAY = "Choose a tray number first.";
export const NO_ROOM = "Choose a room first.";

/** Lowercase, then drop spaces, underscores and hyphens: "TRAY-9", "tray_9" and "Tray 9" are one search. */
export function normalizeQuery(raw: string): string {
  return raw.toLowerCase().replace(/[\s_-]/g, "");
}

export function checkSearch(raw: string): boolean {
  return normalizeQuery(raw) === normalizeQuery(CLUE);
}

export function checkReveal(choice: string): boolean {
  return choice === CLUE;
}

/** The two statements, in either order. Nothing else is a contradiction here. */
export function checkCompare(picked: readonly string[]): boolean {
  return picked.length === CLAIMS.length && CLAIMS.every((claim) => picked.includes(claim.id));
}

export function checkReport(choice: string): boolean {
  return choice === ROOM_ANSWER;
}

/** Where the keyboard focus goes after a change: the step heading, the Next button, the ending, or the field to fix. */
export type FocusTarget = "heading" | "next" | "end" | "field";

export type PracticeState = {
  /** The step on screen, 0 to 4. */
  step: number;
  /** Which steps the player has finished. */
  solved: readonly boolean[];
  query: string;
  tray: string;
  /** Statement ids in the order they were picked: the first is A, the second is B. */
  picked: readonly string[];
  room: string;
  /** What to try after a wrong answer on this step. Null when there is nothing to fix. */
  problem: string | null;
  /** True once Skip was used on the last step. */
  ended: boolean;
  /** The latest result, read out once by a screen reader. A new id is a new announcement. */
  announcement: { id: number; text: string } | null;
  /** A new object here means: move the focus now. */
  focus: { id: number; target: FocusTarget } | null;
  /** Counts changes, to number the announcements and focus moves. */
  tick: number;
};

export const initialPractice: PracticeState = {
  step: 0,
  solved: STEPS.map(() => false),
  query: "",
  tray: "",
  picked: [],
  room: "",
  problem: null,
  ended: false,
  announcement: null,
  focus: null,
  tick: 0,
};

export type PracticeAction =
  | { type: "collect" }
  | { type: "setQuery"; value: string }
  | { type: "search" }
  | { type: "setTray"; value: string }
  | { type: "reveal" }
  | { type: "togglePick"; id: string }
  | { type: "confirm" }
  | { type: "setRoom"; value: string }
  | { type: "report" }
  | { type: "next" }
  | { type: "back" }
  | { type: "repeat" }
  | { type: "skip" }
  | { type: "replay" };

/** The step on screen is done. Nothing moves on by itself: the player presses Next. */
function win(state: PracticeState): PracticeState {
  const tick = state.tick + 1;
  return {
    ...state,
    solved: state.solved.map((value, index) => (index === state.step ? true : value)),
    problem: null,
    announcement: { id: tick, text: STEPS[state.step].success },
    focus: { id: tick, target: state.step === LAST_STEP ? "end" : "next" },
    tick,
  };
}

/** A wrong or missing answer. It costs nothing: the player gets a nudge and another try. */
function miss(state: PracticeState, text: string, target?: FocusTarget): PracticeState {
  const tick = state.tick + 1;
  return {
    ...state,
    problem: text,
    announcement: { id: tick, text },
    focus: target ? { id: tick, target } : state.focus,
    tick,
  };
}

function goTo(state: PracticeState, step: number): PracticeState {
  const tick = state.tick + 1;
  return {
    ...state,
    step,
    problem: null,
    ended: false,
    announcement: null,
    focus: { id: tick, target: "heading" },
    tick,
  };
}

export function practiceReducer(state: PracticeState, action: PracticeAction): PracticeState {
  const done = state.solved[state.step];
  switch (action.type) {
    case "collect":
      return state.step === 0 && !done ? win(state) : state;

    case "setQuery":
      return state.step === 1 && !done ? { ...state, query: action.value } : state;

    case "search":
      if (state.step !== 1 || done) return state;
      if (checkSearch(state.query)) return win(state);
      return miss(state, STEPS[1].retry, normalizeQuery(state.query) === "" ? "field" : undefined);

    case "setTray":
      return state.step === 2 && !done ? { ...state, tray: action.value } : state;

    case "reveal":
      if (state.step !== 2 || done) return state;
      if (state.tray === "") return miss(state, NO_TRAY, "field");
      return checkReveal(state.tray) ? win(state) : miss(state, STEPS[2].retry);

    case "togglePick": {
      if (state.step !== 3 || done || !CLAIMS.some((claim) => claim.id === action.id)) return state;
      const picked = state.picked.includes(action.id)
        ? state.picked.filter((id) => id !== action.id)
        : [...state.picked, action.id];
      return { ...state, picked };
    }

    case "confirm":
      if (state.step !== 3 || done) return state;
      return checkCompare(state.picked) ? win(state) : miss(state, STEPS[3].retry);

    case "setRoom":
      return state.step === 4 && !done ? { ...state, room: action.value } : state;

    case "report":
      if (state.step !== 4 || done) return state;
      if (state.room === "") return miss(state, NO_ROOM, "field");
      return checkReport(state.room) ? win(state) : miss(state, STEPS[4].retry);

    case "next":
      return done && state.step < LAST_STEP ? goTo(state, state.step + 1) : state;

    case "back":
      return state.step > 0 ? goTo(state, state.step - 1) : state;

    case "skip": {
      if (state.step < LAST_STEP) return goTo(state, state.step + 1);
      const tick = state.tick + 1;
      return { ...state, ended: true, problem: null, announcement: null, focus: { id: tick, target: "end" }, tick };
    }

    case "repeat": {
      const cleared = [{}, { query: "" }, { tray: "" }, { picked: [] }, { room: "" }][state.step];
      const solved = state.solved.map((value, index) => (index === state.step ? false : value));
      return goTo({ ...state, ...cleared, solved }, state.step);
    }

    case "replay": {
      const tick = state.tick + 1;
      return { ...initialPractice, focus: { id: tick, target: "heading" }, tick };
    }
  }
}

export type StopStatus = "done" | "current" | "skipped" | "later";

/** How one stop on the progress row reads. A stop the player skipped is not called done. */
export function stopStatus(state: PracticeState, index: number): StopStatus {
  if (state.solved[index]) return "done";
  if (index === state.step) return "current";
  return index < state.step ? "skipped" : "later";
}
