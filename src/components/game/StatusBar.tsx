"use client";

import { Fragment } from "react";
import { SoundToggle } from "@/components/SoundToggle";
import { clock } from "@/lib/client/files";
import { useClock, useGame } from "./GameProvider";
import styles from "./StatusBar.module.css";

/**
 * Time left, progress in one sentence, the switch for comparison and the sound switch.
 * The archive pins it to the top of the window, together with the feedback line.
 *
 * This is the only part of the archive that redraws on every tick of the clock.
 * Keep it that way: every caller of useClock also plays its own tick sound.
 */
export function StatusBar() {
  const { run, flagMode, setFlagMode } = useGame();
  const { remainingSec, melted, warning } = useClock();
  if (!run) return null;

  const { contradictions, redactions, files } = run.progress;
  const progress: string[] = [];
  if (contradictions.required > 0) {
    progress.push(`Contradictions ${contradictions.found} of ${contradictions.required}.`);
  }
  if (redactions.total > 0) progress.push(`Redactions ${redactions.found} of ${redactions.total}.`);
  progress.push(`Records ${files.open} of ${files.total} open.`);
  if (run.penaltySec > 0) progress.push(`Penalties ${clock(run.penaltySec)}.`);

  // Said once each by screen readers: the last minute and the melt. Never every tick.
  const milestone = run.solved ? "" : melted ? "Time is up." : warning ? "Under a minute left." : "";

  return (
    <div className={styles.bar}>
      {run.solved ? (
        <p className={styles.time}>
          <span className={styles.label}>Solved in</span>
          <span className={`${styles.value} ${styles.good}`}>
            {clock(run.finalMs === null ? 0 : run.finalMs / 1000)}
          </span>
          {run.ranked === false ? <span className={styles.note}>Unranked run</span> : null}
        </p>
      ) : melted ? (
        <p className={styles.time}>
          <span className={`${styles.value} ${styles.bad}`}>Melted</span>
          <span className={`${styles.note} ${styles.bad}`}>Unranked run</span>
        </p>
      ) : (
        <p className={styles.time}>
          <span className={styles.label}>Time left</span>
          <span className={warning ? `${styles.value} ${styles.bad}` : styles.value} role="timer" aria-live="off">
            {clock(remainingSec)}
          </span>
          {warning ? <span className={`${styles.note} ${styles.bad}`}>Under a minute</span> : null}
        </p>
      )}

      <p className={styles.progress}>
        {progress.map((sentence) => (
          <Fragment key={sentence}>
            <span className={styles.sentence}>{sentence}</span>{" "}
          </Fragment>
        ))}
      </p>

      {run.solved ? null : (
        <button type="button" className={`btn ${styles.toggle}`} onClick={() => setFlagMode(!flagMode)}>
          {flagMode ? "Exit comparison" : "Compare evidence"}
        </button>
      )}

      {/* Says "Sound on" or "Sound off" in words. The choice is kept on this device. */}
      <span className={styles.sound}>
        <SoundToggle variant="link" />
      </span>

      <p className="visually-hidden" role="status" aria-live="polite">
        {milestone}
      </p>
    </div>
  );
}
