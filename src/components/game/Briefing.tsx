"use client";

import Link from "next/link";
import { useId } from "react";
import { clock } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import { NoticeBar } from "./NoticeBar";
import styles from "./Briefing.module.css";

/**
 * What each slip costs, in seconds. These mirror "penalties" in content/config.json.
 * The API does not send that part of the config to the browser, so they are repeated here.
 * A hint costs 0:30 from today (it was 1:00).
 */
const COSTS = [
  { what: "Wrong redaction", seconds: 15 },
  { what: "Wrong pair in a comparison", seconds: 30 },
  { what: "Wrong accusation", seconds: 60 },
  { what: "Each new hint", seconds: 30 },
];

/** The screen before the clock starts: the case, one button, then the rules for whoever wants them. */
export function Briefing() {
  const { briefing, tier, busy, start } = useGame();
  const startNoteId = useId();
  if (!briefing || !tier) return null;

  const paragraphs = briefing.briefing
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
  const records = briefing.fileCount === 1 ? "1 record" : `${briefing.fileCount} records`;

  return (
    <>
      <nav aria-label="Breadcrumb">
        <ol className="breadcrumb">
          <li>
            <Link href="/" className={styles.crumb}>
              Today&apos;s cases
            </Link>
          </li>
          <li aria-current="page">{tier.label}</li>
        </ol>
      </nav>

      <h1 className={styles.title}>{briefing.title}</h1>
      <p className={styles.facts}>
        {tier.label}. {clock(briefing.limitSec)} on the clock. {records} to start.
      </p>

      <div className={styles.text}>
        {paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>

      <NoticeBar />

      {/* The button comes right after the story, so it is on a phone screen without scrolling. */}
      <div className={`btn-row ${styles.actions}`}>
        <button
          type="button"
          className={`btn btn-primary ${styles.start}`}
          disabled={busy}
          aria-describedby={startNoteId}
          onClick={() => void start()}
        >
          Start timed case
        </button>
      </div>
      <p id={startNoteId} className={`hint-text ${styles.startNote}`}>
        The clock starts when you press it. One run per case per day on this device.
      </p>
      <p className={styles.practiceRow}>
        <Link href="/practice" prefetch={false} className={styles.practice}>
          Practice with Pip first
        </Link>
      </p>

      <div className={styles.text}>
        <h2>How it works</h2>
        <ol className={styles.steps}>
          <li>Open a record.</li>
          <li>Save a clue by tapping an underlined word.</li>
          <li>Search a saved clue to unseal locked records.</li>
          <li>Reveal a black bar with a saved clue (drag it or tap the bar).</li>
          <li>Compare two statements that disagree.</li>
          <li>File the report.</li>
        </ol>

        <details className={styles.rules}>
          <summary className={styles.rulesSummary}>Rules and time costs</summary>
          <ul className={styles.costs}>
            {COSTS.map((cost) => (
              <li key={cost.what}>
                {cost.what}: {clock(cost.seconds)}
              </li>
            ))}
            <li>Rereading a hint: free</li>
            <li>Changing a pick or leaving a comparison: free</li>
          </ul>
          <p>
            Every cost comes off the clock and is added to your final time. At zero the case melts and the run is
            unranked. You can keep reading or see the solution.
          </p>
        </details>

        <p>
          <Link href="/" className={styles.back}>
            Back to today&apos;s cases
          </Link>
        </p>
      </div>
    </>
  );
}
