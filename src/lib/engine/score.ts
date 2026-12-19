import { viewRun } from "./game";
import type { CaseData, GameConfig } from "./schema";
import type { RunState, SolvedSummary } from "./types";

/**
 * Final times, badges and the copyable share text.
 */

/** Formats milliseconds as minutes and seconds, like "3:42". Whole seconds, rounded down. */
export function formatClock(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** One emoji per scored guess, in order. Letters other than "R" and "W" are skipped. */
export function emojiRow(guesses: string, share: { right: string; wrong: string }): string {
  let row = "";
  for (const letter of guesses) {
    if (letter === "R") row += share.right;
    else if (letter === "W") row += share.wrong;
  }
  return row;
}

/** The badge label for a leaderboard rank (1 is best). */
export function badgeFor(rank: number, badges: GameConfig["rankBadges"]): string {
  const earned = badges.find((badge) => badge.maxRank !== null && badge.maxRank >= rank);
  if (earned) return earned.label;
  const everyoneElse = badges.find((badge) => badge.maxRank === null);
  return (everyoneElse ?? badges[badges.length - 1]).label;
}

/** Wordle-style result: three lines, no link. */
export function buildShareText(input: {
  gameName: string;
  dayNumber: number;
  tierLabel: string;
  finalMs: number;
  penaltySec: number;
  ranked: boolean;
  guesses: string;
  share: { right: string; wrong: string };
}): string {
  const how = input.ranked ? "solved in" : "solved after the melt in";
  const penalties = input.penaltySec > 0 ? ` (+${formatClock(input.penaltySec * 1000)} in penalties)` : "";
  return [
    `${input.gameName} #${input.dayNumber}`,
    `${input.tierLabel}: ${how} ${formatClock(input.finalMs)}${penalties}`,
    emojiRow(input.guesses, input.share),
  ].join("\n");
}

/** The solved screen's numbers and share text. Throws when the run is not solved. */
export function buildSummary(c: CaseData, config: GameConfig, state: RunState, dayNumber: number): SolvedSummary {
  if (state.solvedAt === null) throw new Error("This run is not solved yet, so it has no summary.");
  const tier = config.tiers.find((entry) => entry.id === c.tier);
  if (!tier) throw new Error(`Case "${c.id}" uses tier "${c.tier}", which is not in the config.`);
  // viewRun owns the timing rules, so the summary can never disagree with the run view.
  const view = viewRun(c, config, state, state.solvedAt);
  const elapsedMs = view.elapsedMs ?? 0;
  const finalMs = view.finalMs ?? 0;
  const ranked = view.ranked ?? false;
  return {
    elapsedMs,
    penaltySec: state.penaltySec,
    finalMs,
    ranked,
    shareText: buildShareText({
      gameName: config.gameName,
      dayNumber,
      tierLabel: tier.label,
      finalMs,
      penaltySec: state.penaltySec,
      ranked,
      guesses: state.guesses,
      share: config.share,
    }),
    ...(c.closing ? { closing: c.closing } : {}),
  };
}
