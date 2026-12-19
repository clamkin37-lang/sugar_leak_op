import type { Metadata } from "next";
import Link from "next/link";
import { clock } from "@/lib/client/files";
import type { GameConfig } from "@/lib/engine/schema";
import { getConfig } from "@/lib/server/content";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "How to play",
  description:
    "The rules of Operation Sugar Leak: the evidence archive, saving and searching clues, black bars, comparing evidence, the report, hints, the clock and the leaderboard.",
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
  const costRows = [
    { what: "Wrong redaction", cost: clock(penalties.redaction) },
    { what: "Wrong pair in a comparison", cost: clock(penalties.contradiction) },
    { what: "Wrong accusation", cost: clock(penalties.accusation) },
    { what: "Each new hint", cost: clock(penalties.hint) },
    { what: "Rereading a hint", cost: "Free" },
    { what: "Searching, changing a pick, leaving a comparison", cost: "Free" },
  ];
  const traces = listInWords(config.hintTraces.map(lowerFirst));

  return (
    <main className="container page">
      <div className={styles.text}>
        <h1>How to play</h1>
        <p className={styles.first}>
          <Link href="/practice" prefetch={false}>
            Practice with Pip
          </Link>{" "}
          to try every move with no clock.
        </p>
        <p>
          Each case is a small archive of leaked records from Sugarworks Industries, a candy company. Somebody in those
          records is lying. Find the lie and file the report before the clock runs out. Everyone gets the same cases
          each day. New ones open at midnight Eastern time.
        </p>

        <h2>The moves</h2>
        <ol className={styles.moves}>
          <li>
            <strong>Open a record.</strong> The evidence archive lists them by type. Some start sealed, and the archive
            says how many. Nothing opens, and the clock does not run, until you press &quot;Start timed case&quot;.
          </li>
          <li>
            <strong>Save a clue.</strong> Tap an underlined word. It goes into your evidence tray.
          </li>
          <li>
            <strong>Search a saved clue.</strong> An exact match unseals a locked record. Capital letters do not
            matter, and spaces, underscores and hyphens count as the same thing. Searching is free.
          </li>
          <li>
            <strong>Reveal a black bar.</strong> Drag a saved clue onto the bar, or tap the bar and pick the clue. A
            wrong clue costs {inWords(penalties.redaction)}.
          </li>
          <li>
            <strong>Compare evidence.</strong> Press &quot;Compare evidence&quot;. Outlined sentences can be compared.
            Pick two details that disagree, from one record or from two, then press &quot;Confirm contradiction&quot;.
            Swapping, changing or clearing a pick is free, and so is leaving. A wrong pair costs{" "}
            {inWords(penalties.contradiction)}.
          </li>
          <li>
            <strong>File the report.</strong> It opens once every required contradiction is found. Answer a few
            questions, such as who, how and when. A wrong accusation costs {inWords(penalties.accusation)}, and you are
            not told which answer was off.
          </li>
        </ol>

        <h2>Hints</h2>
        <p>
          Each case has up to {config.hintTraces.length} hints, named after candy traces: {traces}. Each one comes with
          a picture and a nudge, and the first is the gentlest. A new hint costs {inWords(penalties.hint)}. Rereading a
          hint is free.
        </p>

        <h2>Notes board and sound</h2>
        <p>
          The notes board sits under the case. Pin clues, statements and records, and join them with string. It is
          saved on this device and never changes the case.
        </p>
        <p>
          The sound switch is in the bar at the top of a case and says &quot;Sound on&quot; or &quot;Sound off&quot;.
          Your choice is kept on this device. No sound ever points at an answer.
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
        <p>Every cost comes straight off the clock and is added to your final time.</p>
        <div className={`table-wrap ${styles.costs}`}>
          <table className="table">
            <caption className="visually-hidden">Time costs</caption>
            <thead>
              <tr>
                <th scope="col">What happened</th>
                <th scope="col" className="num">
                  Time cost
                </th>
              </tr>
            </thead>
            <tbody>
              {costRows.map((row) => (
                <tr key={row.what}>
                  <td>{row.what}</td>
                  <td className="num">{row.cost}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The clock warns you when under a minute is left. At zero the case melts. A melted run is unranked, so it stays
          off the leaderboard. You can keep investigating, or see the solution.
        </p>

        <h2>The leaderboard</h2>
        <p>
          There is one <Link href="/leaderboard">leaderboard</Link> per day for each tier. It ranks by final time: the
          time you took plus your time costs. The lowest time comes first.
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
      </div>
    </main>
  );
}
