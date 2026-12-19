import type { Metadata } from "next";
import Link from "next/link";
import { clock } from "@/lib/client/files";
import type { GameConfig } from "@/lib/engine/schema";
import { getConfig } from "@/lib/server/content";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "How to play",
  description:
    "The rules of Operation Sugar Leak: the archive, searching, clue tokens, redactions, contradictions, the accusation, the clock, the leaderboard and hints.",
};

function count(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** A length of time in words for a sentence, like "15 seconds", "1 minute" or "1 minute 30 seconds". */
function inWords(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return count(seconds, "second");
  return seconds === 0 ? count(minutes, "minute") : `${count(minutes, "minute")} ${count(seconds, "second")}`;
}

/** "a, b and c" */
function listInWords(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * The config lists badges best first, each good up to a rank. This turns that
 * into the rank range each badge covers, the same way the leaderboard hands them out.
 */
function badgeRows(badges: GameConfig["rankBadges"]): { ranks: string; label: string }[] {
  const rows: { ranks: string; label: string }[] = [];
  let from = 1;
  for (const badge of badges) {
    if (badge.maxRank === null || badge.maxRank < from) continue;
    rows.push({ ranks: badge.maxRank === from ? `${from}` : `${from} to ${badge.maxRank}`, label: badge.label });
    from = badge.maxRank + 1;
  }
  const rest = badges.find((badge) => badge.maxRank === null) ?? badges[badges.length - 1];
  rows.push({ ranks: rows.length === 0 ? "Everyone" : "Everyone else", label: rest.label });
  return rows;
}

export default function HowToPlayPage() {
  const config = getConfig();
  const { penalties } = config;
  const penaltyRows = [
    { what: "Wrong redaction", seconds: penalties.redaction },
    { what: "Wrong contradiction", seconds: penalties.contradiction },
    { what: "Wrong accusation", seconds: penalties.accusation },
    { what: "Hint", seconds: penalties.hint },
  ];
  const traces = listInWords(config.hintTraces.map(lowerFirst));

  return (
    <main className="container page">
      <div className={styles.text}>
        <h1>How to play</h1>
        <p>
          Each case is a small archive of leaked files from Sugarworks Industries, a candy company. Somebody in those
          files is lying. Find the lie, fill in what was blacked out, and name who did it before the clock runs out.
        </p>
        <p>Everyone gets the same cases each day. New ones open at midnight Eastern time.</p>

        <h2>The archive</h2>
        <p>
          A case starts with a briefing. Nothing opens, and the clock does not run, until you press &quot;Start the
          clock&quot;.
        </p>
        <p>
          The archive lists the files by type: emails, chat logs, CCTV stills, voicemails, logs and memos. Open a file
          to read it. Some files start sealed. The archive says how many are left, but not what they are.
        </p>

        <h2>Searching</h2>
        <p>
          Type a word you found in a file into the search box: a name, a codename, a room number. If it matches a
          sealed file&apos;s keyword exactly, that file is unlocked.
        </p>
        <p>
          Capital letters do not matter, and spaces, underscores and hyphens count as the same thing, so &quot;project
          jawbreaker&quot; matches PROJECT_JAWBREAKER. A search also lists the open files that mention the word. If
          nothing turns up, the answer is &quot;No results.&quot; Searching costs no time.
        </p>

        <h2>Clue tokens and the evidence tray</h2>
        <p>
          Important words in a file, such as names, times and codenames, are marked as clue tokens. They stand out a
          little from the text around them.
        </p>
        <p>
          Tap or click a token to add it to your evidence tray. The tray keeps what you collect, and it is where the
          answers to redactions come from.
        </p>

        <h2>Redactions</h2>
        <p>
          Some text is hidden under a black bar. Tap or click the bar, then pick the token from your tray that belongs
          under it.
        </p>
        <p>
          The guess is checked on the spot. A right guess reveals the text. A wrong guess costs{" "}
          {inWords(penalties.redaction)}.
        </p>

        <h2>Contradictions</h2>
        <p>
          Some statements in the files are marked as claims. Press &quot;Flag a contradiction&quot;, then pick two
          claims that cannot both be true. They can come from the same file or from different files.
        </p>
        <p>
          On a wide screen the two files show side by side. On a phone they stack. A right pair is recorded as
          progress. A wrong pair costs {inWords(penalties.contradiction)}.
        </p>

        <h2>The accusation</h2>
        <p>
          Once every required contradiction is flagged, the accusation form opens. It asks a few multiple-choice
          questions, such as who, how and when.
        </p>
        <p>
          Answer all of them correctly and the case is solved. A wrong accusation costs{" "}
          {inWords(penalties.accusation)}, and you are not told which answer was off.
        </p>

        <h2>The clock and melting</h2>
        <p>
          Each tier has a time limit. A case can set its own, and the list of{" "}
          <Link href="/">today&apos;s cases</Link> shows the limit that applies.
        </p>
        <div className={`table-wrap ${styles.narrow}`}>
          <table className="table">
            <caption className="visually-hidden">Time limit for each tier</caption>
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col" className="num">
                  Time limit
                </th>
              </tr>
            </thead>
            <tbody>
              {config.tiers.map((tier) => (
                <tr key={tier.id}>
                  <td>{tier.label}</td>
                  <td className="num">{clock(tier.timeLimitSec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Wrong guesses and hints cost time. Each penalty comes straight off the clock and is added to your final
          time.
        </p>
        <div className={`table-wrap ${styles.narrow}`}>
          <table className="table">
            <caption className="visually-hidden">Time penalties</caption>
            <thead>
              <tr>
                <th scope="col">What happened</th>
                <th scope="col" className="num">
                  Time lost
                </th>
              </tr>
            </thead>
            <tbody>
              {penaltyRows.map((penalty) => (
                <tr key={penalty.what}>
                  <td>{penalty.what}</td>
                  <td className="num">{clock(penalty.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The clock warns you when under a minute is left. When it reaches zero, the case melts. A melted run is
          unranked, so it stays off the leaderboard. You can keep investigating, or see the solution.
        </p>

        <h2>The leaderboard</h2>
        <p>
          There is one <Link href="/leaderboard">leaderboard</Link> per day for each tier. It ranks by final time: the
          time you took plus your penalties. The lowest time comes first.
        </p>
        <p>
          Solve a case inside its time limit and you can post your time under a nickname of 2 to 16 letters, numbers,
          spaces, underscores or hyphens. There is no login and nothing personal is stored. The board keeps one row per
          device, with the best time from that device.
        </p>
        <p>Each rank comes with a badge.</p>
        <div className={`table-wrap ${styles.narrow}`}>
          <table className="table">
            <caption className="visually-hidden">Badge for each rank</caption>
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Badge</th>
              </tr>
            </thead>
            <tbody>
              {badgeRows(config.rankBadges).map((row) => (
                <tr key={row.ranks}>
                  <td>{row.ranks}</td>
                  <td>{row.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>Hints</h2>
        <p>
          Each case has up to 3 hints, named after candy traces: {traces}. Each one gives a nudge and costs{" "}
          {inWords(penalties.hint)}. The first is the gentlest.
        </p>
      </div>
    </main>
  );
}
