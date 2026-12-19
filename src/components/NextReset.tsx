"use client";

import { useSyncExternalStore } from "react";
import styles from "./NextReset.module.css";

/** Wakes the countdown once a second. */
function subscribe(onTick: () => void): () => void {
  const timer = window.setInterval(onTick, 1000);
  return () => window.clearInterval(timer);
}

/** No countdown on the server or while the page hydrates, so the two always match. */
function serverSnapshot(): number | null {
  return null;
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}

function count(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** Whole minutes as "11 hours 14 minutes", "2 hours" or "1 minute". For a screen reader. */
function inWords(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return count(minutes, "minute");
  return minutes === 0 ? count(hours, "hour") : `${count(hours, "hour")} ${count(minutes, "minute")}`;
}

/**
 * The time until the next cases open, as a clock: "09:46:12". `resetAt` is the
 * next midnight in New York, in ms since epoch. The digits come from the
 * reader's own clock, so the server and the first paint show a placeholder of
 * the same width and nothing next to it moves when the digits arrive. A screen
 * reader gets the time in words, to the minute, in place of the ticking digits.
 */
export function NextReset({ resetAt }: { resetAt: number }) {
  const secondsLeft = useSyncExternalStore(
    subscribe,
    // Rounded up, so the last second reads 00:00:01 and never a stale zero.
    () => Math.max(0, Math.ceil((resetAt - Date.now()) / 1000)),
    serverSnapshot,
  );

  if (secondsLeft === null) {
    return (
      <span className={styles.clock} aria-hidden="true">
        --:--:--
      </span>
    );
  }

  if (secondsLeft === 0) return <span className={styles.open}>Open now. Reload the page.</span>;

  const hours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;

  return (
    <>
      <span className={styles.clock} aria-hidden="true">
        {two(hours)}:{two(minutes)}:{two(seconds)}
      </span>
      <span className="visually-hidden">{inWords(Math.ceil(secondsLeft / 60))}</span>
    </>
  );
}
