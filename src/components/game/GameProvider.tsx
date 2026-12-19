"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiFailure } from "@/lib/client/api";
import { clock, fileMentions, fillRedaction } from "@/lib/client/files";
import { sfx } from "@/lib/client/sfx";
import { storage } from "@/lib/client/storage";
import type {
  CaseBriefing,
  LeaderboardEntry,
  PublicCase,
  PublicFile,
  PublicSolution,
  RunEnvelope,
  RunView,
  SolvedSummary,
} from "@/lib/engine/types";

/**
 * Holds one run of one case in the browser and talks to the API.
 * Screens read this through useGame() and never call the API themselves.
 */

export type TierInfo = { id: string; label: string; limitSec: number };

export type Notice = { id: number; kind: "good" | "bad" | "info"; text: string };

/** A claim the player has picked while flagging a contradiction. */
export type ClaimPick = { id: string; fileId: string; fileTitle: string; text: string };

export type SearchResult = {
  query: string;
  /** Files this search unlocked. */
  unlocked: PublicFile[];
  /** Ids of already open files whose text mentions the query. */
  mentions: string[];
};

export type GamePhase =
  /** Fetching today's case. */
  | "loading"
  /** No case for this tier today ("Coming soon") or an unknown tier. */
  | "unavailable"
  /** The briefing is showing and the clock has not started. */
  | "briefing"
  /** A run exists. It may be in progress, melted or solved (see run). */
  | "playing"
  /** The first load failed. `error` says why. */
  | "error";

export type GameState = {
  phase: GamePhase;
  error: string | null;
  gameName: string;
  date: string | null;
  dayNumber: number | null;
  /** True when the leaderboard is switched on for this deployment. */
  leaderboardOn: boolean;
  tier: TierInfo | null;
  briefing: CaseBriefing | null;
  game: PublicCase | null;
  run: RunView | null;
  /** Clue tokens collected into the evidence tray, in the order collected. */
  tray: string[];
  /** The file open in the viewer, or null for none. */
  openFileId: string | null;
  /** The second file shown beside the first while flagging a contradiction, or null. */
  compareFileId: string | null;
  /** Files unlocked during this page view, for a "New" label. */
  newFileIds: string[];
  /** True while the player is picking two claims to flag. */
  flagMode: boolean;
  picks: ClaimPick[];
  /** The redaction the player tapped and is choosing a token for. */
  pendingRedaction: string | null;
  lastSearch: SearchResult | null;
  /** The latest feedback line. Screens show it in a live region. */
  notice: Notice | null;
  /** True while a request is in flight. Disable submit buttons on it. */
  busy: boolean;
  /** Present once the case is solved. */
  summary: SolvedSummary | null;
  /** Present once the player has revealed the answer key. */
  solution: PublicSolution | null;
  /** This device's leaderboard row, once a time has been posted from this page. */
  scoreEntry: LeaderboardEntry | null;
  /** True when this device already posted a time for this day and tier (possibly on an earlier visit). */
  scorePosted: boolean;
};

export type GameActions = {
  /** Starts the clock and opens the evidence. */
  start: () => Promise<void>;
  openFile: (fileId: string | null) => void;
  /** Sets the second file for the side by side view used while flagging. */
  openCompareFile: (fileId: string | null) => void;
  /** Runs a search: unlocks files on an exact keyword and lists files that mention the text. */
  search: (query: string) => Promise<void>;
  clearSearch: () => void;
  addToken: (token: string) => void;
  removeToken: (token: string) => void;
  /** Opens or closes the token chooser for a redaction bar. */
  chooseRedaction: (redactionId: string | null) => void;
  /** Checks a guess for a redaction. Wrong guesses cost time. */
  fillRedaction: (redactionId: string, guess: string) => Promise<void>;
  setFlagMode: (on: boolean) => void;
  /** Picks or unpicks a claim while flagging. At most two are held. */
  pickClaim: (pick: ClaimPick) => void;
  clearPicks: () => void;
  /** Sends the two picked claims as a contradiction. Wrong pairs cost time. */
  submitFlag: () => Promise<void>;
  /** Files the accusation. `answers` maps question id to the chosen option. */
  accuse: (answers: Record<string, string>) => Promise<void>;
  takeHint: () => Promise<void>;
  /** Fetches the answer key. Only works once the case is solved or melted. */
  reveal: () => Promise<void>;
  /**
   * Posts the solved, ranked time to the leaderboard under a nickname.
   * Resolves to null on success, or to a short message saying what to fix.
   */
  submitScore: (nickname: string) => Promise<string | null>;
  dismissNotice: () => void;
};

export type GameContextValue = GameState & GameActions & { clockOffsetMs: number };

const GameContext = createContext<GameContextValue | null>(null);

const INITIAL: GameState = {
  phase: "loading",
  error: null,
  gameName: "Operation Sugar Leak",
  date: null,
  dayNumber: null,
  leaderboardOn: false,
  tier: null,
  briefing: null,
  game: null,
  run: null,
  tray: [],
  openFileId: null,
  compareFileId: null,
  newFileIds: [],
  flagMode: false,
  picks: [],
  pendingRedaction: null,
  lastSearch: null,
  notice: null,
  busy: false,
  summary: null,
  solution: null,
  scoreEntry: null,
  scorePosted: false,
};

function penaltyNote(seconds: number): string {
  return seconds > 0 ? ` That costs ${clock(seconds)}.` : "";
}

export function GameProvider({ tierId, children }: { tierId: string; children: React.ReactNode }) {
  const [state, setState] = useState<GameState>(INITIAL);
  const stateRef = useRef(state);
  const tokenRef = useRef<string | null>(null);
  const offsetRef = useRef(0);
  const noticeId = useRef(0);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const patch = useCallback((changes: Partial<GameState> | ((prev: GameState) => Partial<GameState>)) => {
    setState((prev) => ({ ...prev, ...(typeof changes === "function" ? changes(prev) : changes) }));
  }, []);

  const notify = useCallback((kind: Notice["kind"], text: string): Notice => {
    noticeId.current += 1;
    return { id: noticeId.current, kind, text };
  }, []);

  /** Takes the token, run and server time from any run response. */
  const absorb = useCallback((envelope: RunEnvelope): { run: RunView } => {
    tokenRef.current = envelope.token;
    offsetRef.current = envelope.now - Date.now();
    setClockOffsetMs(offsetRef.current);
    const current = stateRef.current;
    if (current.date && current.tier) storage.setRunToken(current.date, current.tier.id, envelope.token);
    return { run: envelope.run };
  }, []);

  // First load: find today's case for this tier, then resume a saved run or show the briefing.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const today = await api.today();
        if (cancelled) return;
        const tier = today.tiers.find((entry) => entry.id === tierId);
        const base = {
          gameName: today.gameName,
          date: today.date,
          dayNumber: today.dayNumber,
          leaderboardOn: today.leaderboard,
        };
        if (!tier || !tier.case) {
          setState({
            ...INITIAL,
            ...base,
            phase: "unavailable",
            tier: tier ? { id: tier.id, label: tier.label, limitSec: tier.limitSec } : null,
          });
          return;
        }
        const tierInfo: TierInfo = { id: tier.id, label: tier.label, limitSec: tier.limitSec };
        const saved = storage.getRunToken(today.date, tier.id);
        if (saved) {
          try {
            const resumed = await api.resume(tier.case.id, saved);
            if (cancelled) return;
            tokenRef.current = resumed.token;
            offsetRef.current = resumed.now - Date.now();
            setClockOffsetMs(offsetRef.current);
            setState({
              ...INITIAL,
              ...base,
              phase: "playing",
              tier: tierInfo,
              game: resumed.case,
              run: resumed.run,
              tray: storage.getTray(today.date, tier.id),
              summary: resumed.run.solved ? storage.getSummary(today.date, tier.id) : null,
              scorePosted: storage.getSubmitted(today.date, tier.id),
            });
            return;
          } catch {
            // The saved ticket is stale (new day, new case or new signing key). Start clean.
            storage.setRunToken(today.date, tier.id, null);
          }
        }
        const briefing = await api.briefing(tier.case.id);
        if (cancelled) return;
        setState({ ...INITIAL, ...base, phase: "briefing", tier: tierInfo, briefing });
      } catch (error) {
        if (cancelled) return;
        setState({
          ...INITIAL,
          phase: "error",
          error: error instanceof ApiFailure ? error.message : "Something went wrong. Reload to try again.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tierId]);

  /** Runs one API call with the busy flag and shared error handling. */
  const run = useCallback(
    async (work: (ctx: { caseId: string; token: string }) => Promise<Partial<GameState>>) => {
      const current = stateRef.current;
      const token = tokenRef.current;
      if (!current.game || !token || current.busy) return;
      patch({ busy: true });
      try {
        const changes = await work({ caseId: current.game.id, token });
        patch({ ...changes, busy: false });
      } catch (error) {
        if (error instanceof ApiFailure && (error.code === "bad_token" || error.code === "wrong_case")) {
          // The ticket no longer verifies. Send the player back to the briefing.
          if (current.date && current.tier) storage.setRunToken(current.date, current.tier.id, null);
          window.location.reload();
          return;
        }
        const text = error instanceof ApiFailure ? error.message : "Something went wrong. Try again.";
        patch({ busy: false, notice: notify("bad", text) });
      }
    },
    [notify, patch],
  );

  const start = useCallback(async () => {
    const current = stateRef.current;
    if (!current.tier || current.busy || current.phase !== "briefing") return;
    patch({ busy: true });
    try {
      const started = await api.start(current.tier.id);
      const { run: view } = absorb(started);
      if (current.date) storage.setTray(current.date, current.tier.id, []);
      sfx.play("folder-open");
      patch({ busy: false, phase: "playing", game: started.case, run: view, tray: [], notice: null });
    } catch (error) {
      const text = error instanceof ApiFailure ? error.message : "Something went wrong. Try again.";
      patch({ busy: false, notice: notify("bad", text) });
    }
  }, [absorb, notify, patch]);

  const openFile = useCallback(
    (fileId: string | null) => {
      if (fileId && fileId !== stateRef.current.openFileId) sfx.play("paper-shuffle");
      patch((prev) => ({
        openFileId: fileId,
        pendingRedaction: null,
        newFileIds: fileId ? prev.newFileIds.filter((id) => id !== fileId) : prev.newFileIds,
      }));
    },
    [patch],
  );

  const openCompareFile = useCallback(
    (fileId: string | null) => {
      if (fileId && fileId !== stateRef.current.compareFileId) sfx.play("paper-shuffle");
      patch((prev) => ({
        compareFileId: fileId,
        newFileIds: fileId ? prev.newFileIds.filter((id) => id !== fileId) : prev.newFileIds,
      }));
    },
    [patch],
  );

  const search = useCallback(
    async (query: string) => {
      const text = query.trim();
      if (text === "") return;
      sfx.play("search-type");
      await run(async ({ caseId, token }) => {
        const before = stateRef.current.game?.files ?? [];
        const result = await api.search(caseId, token, text);
        const { run: view } = absorb(result);
        const mentions = before.filter((file) => fileMentions(file, text)).map((file) => file.id);
        const game = stateRef.current.game;
        if (result.unlocked.length > 0) sfx.play("folder-open");
        const notice =
          result.unlocked.length > 0
            ? notify(
                "good",
                result.unlocked.length === 1
                  ? `New file unlocked: ${result.unlocked[0].title}.`
                  : `${result.unlocked.length} new files unlocked.`,
              )
            : mentions.length > 0
              ? notify("info", `Nothing new. "${text}" is mentioned in ${mentions.length === 1 ? "1 open file" : `${mentions.length} open files`}.`)
              : notify("info", "No results.");
        return {
          run: view,
          game: game ? { ...game, files: [...game.files, ...result.unlocked], lockedCount: result.lockedCount } : game,
          newFileIds: [...stateRef.current.newFileIds, ...result.unlocked.map((file) => file.id)],
          lastSearch: { query: text, unlocked: result.unlocked, mentions },
          notice,
        };
      });
    },
    [absorb, notify, run],
  );

  const clearSearch = useCallback(() => patch({ lastSearch: null }), [patch]);

  const saveTray = useCallback((tray: string[]) => {
    const current = stateRef.current;
    if (current.date && current.tier) storage.setTray(current.date, current.tier.id, tray);
  }, []);

  const addToken = useCallback(
    (token: string) => {
      const current = stateRef.current;
      if (current.tray.includes(token)) {
        patch({ notice: notify("info", `"${token}" is already in your evidence tray.`) });
        return;
      }
      const tray = [...current.tray, token];
      saveTray(tray);
      patch({ tray, notice: notify("info", `Added "${token}" to your evidence tray.`) });
    },
    [notify, patch, saveTray],
  );

  const removeToken = useCallback(
    (token: string) => {
      const tray = stateRef.current.tray.filter((item) => item !== token);
      saveTray(tray);
      patch({ tray });
    },
    [patch, saveTray],
  );

  const chooseRedaction = useCallback(
    (redactionId: string | null) => patch({ pendingRedaction: redactionId }),
    [patch],
  );

  const fillRedactionAction = useCallback(
    async (redactionId: string, guess: string) => {
      await run(async ({ caseId, token }) => {
        const result = await api.redaction(caseId, token, redactionId, guess);
        const { run: view } = absorb(result);
        const game = stateRef.current.game;
        if (result.result === "wrong") {
          sfx.play("flag-wrong");
          return {
            run: view,
            pendingRedaction: null,
            notice: notify("bad", `"${guess}" does not fit under that bar.${penaltyNote(result.addedPenaltySec)}`),
          };
        }
        sfx.play("redaction-reveal");
        const reveal = result.reveal ?? guess;
        return {
          run: view,
          pendingRedaction: null,
          game: game ? { ...game, files: fillRedaction(game.files, redactionId, reveal) } : game,
          notice: notify("good", `Redaction lifted: ${reveal}.`),
        };
      });
    },
    [absorb, notify, run],
  );

  const setFlagMode = useCallback(
    (on: boolean) =>
      patch((prev) => ({
        flagMode: on,
        picks: [],
        pendingRedaction: null,
        compareFileId: on ? prev.compareFileId : null,
      })),
    [patch],
  );

  const pickClaim = useCallback(
    (pick: ClaimPick) => {
      patch((prev) => {
        if (prev.picks.some((item) => item.id === pick.id)) {
          return { picks: prev.picks.filter((item) => item.id !== pick.id) };
        }
        // A third pick replaces the second, so the first choice stays put.
        const kept = prev.picks.length >= 2 ? prev.picks.slice(0, 1) : prev.picks;
        return { picks: [...kept, pick] };
      });
    },
    [patch],
  );

  const clearPicks = useCallback(() => patch({ picks: [] }), [patch]);

  const submitFlag = useCallback(async () => {
    const picks = stateRef.current.picks;
    if (picks.length !== 2) return;
    await run(async ({ caseId, token }) => {
      const foundBefore = stateRef.current.run?.progress.contradictions.found ?? 0;
      const result = await api.contradiction(caseId, token, picks[0].id, picks[1].id);
      const { run: view } = absorb(result);
      if (result.result === "wrong") {
        sfx.play("flag-wrong");
        return {
          run: view,
          picks: [],
          notice: notify("bad", `Those two statements can both be true.${penaltyNote(result.addedPenaltySec)}`),
        };
      }
      if (result.result === "already") {
        return { run: view, picks: [], notice: notify("info", "You already flagged that pair.") };
      }
      sfx.play("flag-correct");
      // The API says whether the pair was required. If a server leaves that out, a right pair
      // that does not move the count of required contradictions is one the case does not turn on.
      const optional =
        result.required === undefined ? view.progress.contradictions.found === foundBefore : result.required === false;
      const text = optional
        ? "Good catch. That is a real contradiction, but the case does not turn on it."
        : view.canAccuse
          ? "Contradiction confirmed. You have enough to file your accusation."
          : "Contradiction confirmed. Keep digging.";
      return { run: view, picks: [], flagMode: !view.canAccuse && stateRef.current.flagMode, notice: notify("good", text) };
    });
  }, [absorb, notify, run]);

  const accuse = useCallback(
    async (answers: Record<string, string>) => {
      await run(async ({ caseId, token }) => {
        const result = await api.accuse(caseId, token, answers);
        const { run: view } = absorb(result);
        if (result.result === "wrong" || !result.summary) {
          sfx.play("flag-wrong");
          return {
            run: view,
            notice: notify("bad", `The accusation does not hold up.${penaltyNote(result.addedPenaltySec)}`),
          };
        }
        sfx.play("case-solved");
        const current = stateRef.current;
        if (current.date && current.tier) storage.setSummary(current.date, current.tier.id, result.summary);
        return {
          run: view,
          summary: result.summary,
          flagMode: false,
          picks: [],
          game: current.game ? { ...current.game, closing: result.summary.closing } : current.game,
          notice: notify("good", "Case solved."),
        };
      });
    },
    [absorb, notify, run],
  );

  const takeHint = useCallback(async () => {
    await run(async ({ caseId, token }) => {
      const result = await api.hint(caseId, token);
      const { run: view } = absorb(result);
      const game = stateRef.current.game;
      return {
        run: view,
        game: game ? { ...game, hints: result.hints } : game,
        notice: notify("info", `Hint revealed.${penaltyNote(result.addedPenaltySec)}`),
      };
    });
  }, [absorb, notify, run]);

  const reveal = useCallback(async () => {
    await run(async ({ caseId, token }) => {
      const result = await api.reveal(caseId, token);
      const { run: view } = absorb(result);
      return { run: view, solution: result.solution };
    });
  }, [absorb, run]);

  const submitScore = useCallback(
    async (nickname: string): Promise<string | null> => {
      const current = stateRef.current;
      const token = tokenRef.current;
      if (!token || !current.run?.solved) return "Solve the case first.";
      if (current.busy) return "One moment. Still working on the last request.";
      patch({ busy: true });
      try {
        const result = await api.score(token, nickname, storage.getDeviceId());
        storage.setNickname(result.entry.nickname);
        if (current.date && current.tier) storage.setSubmitted(current.date, current.tier.id);
        patch({ busy: false, scoreEntry: result.entry, scorePosted: true });
        return null;
      } catch (error) {
        patch({ busy: false });
        return error instanceof ApiFailure ? error.message : "Something went wrong. Try again.";
      }
    },
    [patch],
  );

  const dismissNotice = useCallback(() => patch({ notice: null }), [patch]);

  const value = useMemo<GameContextValue>(
    () => ({
      ...state,
      clockOffsetMs,
      start,
      openFile,
      openCompareFile,
      search,
      clearSearch,
      addToken,
      removeToken,
      chooseRedaction,
      fillRedaction: fillRedactionAction,
      setFlagMode,
      pickClaim,
      clearPicks,
      submitFlag,
      accuse,
      takeHint,
      reveal,
      submitScore,
      dismissNotice,
    }),
    [
      state,
      clockOffsetMs,
      start,
      openFile,
      openCompareFile,
      search,
      clearSearch,
      addToken,
      removeToken,
      chooseRedaction,
      fillRedactionAction,
      setFlagMode,
      pickClaim,
      clearPicks,
      submitFlag,
      accuse,
      takeHint,
      reveal,
      submitScore,
      dismissNotice,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

/** The current run and the actions on it. Must be used under GameProvider. */
export function useGame(): GameContextValue {
  const value = useContext(GameContext);
  if (!value) throw new Error("useGame must be used inside GameProvider");
  return value;
}

export type ClockView = {
  /** Whole seconds left, never below 0. Frozen once the case is solved. */
  remainingSec: number;
  /** True once the clock has hit zero on an unsolved run, or the solve came in over the limit. */
  melted: boolean;
  /** True in the last 60 seconds of a live run. */
  warning: boolean;
  /** True in the last 30 seconds of a live run. */
  final: boolean;
  /** True while the clock is actually counting down. */
  running: boolean;
};

/** The run and second the tick sound last played for, shared by every caller of useClock. */
let lastTickPlayed = "";

/** A live countdown computed from server time. Re-renders about four times a second while running. */
export function useClock(): ClockView {
  const { run, clockOffsetMs, phase } = useGame();
  const [now, setNow] = useState(() => Date.now());
  const live = phase === "playing" && run !== null && !run.solved;

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [live]);

  // The half-minute tick. It fires once per second and says nothing about any clue.
  const remainingMs = run
    ? run.limitSec * 1000 - (now + clockOffsetMs - run.startedAt) - run.penaltySec * 1000
    : 0;
  const liveRemaining = Math.max(0, Math.ceil(remainingMs / 1000));
  const startedAt = run ? run.startedAt : 0;
  useEffect(() => {
    if (!live || liveRemaining > 30 || liveRemaining <= 0) return;
    // Several components may read the clock at once. The shared mark keeps it to one tick a second.
    const tick = `${startedAt}:${liveRemaining}`;
    if (lastTickPlayed === tick) return;
    lastTickPlayed = tick;
    sfx.play("tick");
  }, [live, liveRemaining, startedAt]);

  if (!run) return { remainingSec: 0, melted: false, warning: false, final: false, running: false };
  if (run.solved) {
    return { remainingSec: run.remainingSec, melted: run.melted, warning: false, final: false, running: false };
  }
  const melted = run.melted || remainingMs <= 0;
  return {
    remainingSec: melted ? 0 : liveRemaining,
    melted,
    warning: !melted && liveRemaining <= 60,
    final: !melted && liveRemaining <= 30,
    running: !melted,
  };
}
