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
 */
const PENALTIES = [
  { what: "Wrong redaction", seconds: 15 },
  { what: "Wrong contradiction", seconds: 30 },
  { what: "Wrong accusation", seconds: 60 },
  { what: "Hint", seconds: 60 },
];

/** The screen before the clock starts: the case, the rules and one button. */
export function Briefing() {
  const { briefing, tier, dayNumber, busy, start } = useGame();
  const startNoteId = useId();
  if (!briefing || !tier) return null;

  const paragraphs = briefing.briefing
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");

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

      <h1>{briefing.title}</h1>

      <dl className="facts">
        <dt>Tier</dt>
        <dd>{tier.label}</dd>
        <dt>Time limit</dt>
        <dd>{clock(briefing.limitSec)}</dd>
        <dt>Files</dt>
        <dd>{briefing.fileCount}</dd>
        {dayNumber !== null ? (
          <>
            <dt>Day number</dt>
            <dd>{dayNumber}</dd>
          </>
        ) : null}
      </dl>

      <div className={styles.text}>
        {briefing.draft ? (
          <div className="notice">
            <p>Draft case. The story text may still change.</p>
          </div>
        ) : null}

        {paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>

      <NoticeBar />

      {/* The button comes before the rules, so it is on screen without scrolling. */}
      <div className={`btn-row ${styles.actions}`}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          aria-describedby={startNoteId}
          onClick={() => void start()}
        >
          Start the clock
        </button>
        <Link href="/" className={styles.back}>
          Back to today&apos;s cases
        </Link>
      </div>
      <p id={startNoteId} className={`hint-text ${styles.startNote}`}>
        The clock starts when you press the button. At zero the case melts and the run is unranked.
      </p>

      <div className={styles.text}>
        <h2>How it works</h2>
        <ol>
          <li>Read the files. Tap names, times and codenames to collect them.</li>
          <li>Search exact words to unlock sealed files.</li>
          <li>Tap a black bar and pick the token that belongs under it.</li>
          <li>Flag two statements that cannot both be true.</li>
          <li>When every required contradiction is flagged, file your accusation.</li>
        </ol>

        <p>Wrong guesses and hints take time off the clock.</p>
        <div className={`table-wrap ${styles.penalties}`}>
          <table className="table">
            <caption className="visually-hidden">Time penalties</caption>
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col" className="num">
                  Penalty
                </th>
              </tr>
            </thead>
            <tbody>
              {PENALTIES.map((penalty) => (
                <tr key={penalty.what}>
                  <td>{penalty.what}</td>
                  <td className="num">{clock(penalty.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
