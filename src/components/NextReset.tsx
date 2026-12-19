"use client";

import { useSyncExternalStore } from "react";
import styles from "./NextReset.module.css";

const MINUTE_MS = 60_000;

/**
 * Wakes the countdown once a second. The value it reads is whole minutes,
 * so the sentence itself only re-renders when the minute changes.
 */
function subscribe(onTick: () => void): () => void {
  const timer = window.setInterval(onTick, 1000);
  return () => window.clearInterval(timer);
}

/** No countdown on the server or while the page hydrates, so the two always match. */
function serverSnapshot(): number | null {
  return null;
}

function count(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** Whole minutes as "11 hours 14 minutes", "2 hours" or "1 minute". */
function inWords(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return count(minutes, "minute");
  return minutes === 0 ? count(hours, "hour") : `${count(hours, "hour")} ${count(minutes, "minute")}`;
}

/**
 * "New cases open in 11 hours 14 minutes." `resetAt` is the next midnight in
 * New York, in ms since epoch. The line has no words on the server or before
 * the page has hydrated, because the countdown comes from the reader's own
 * clock. It keeps its height the whole time, so nothing below it jumps when
 * the words arrive.
 */
export function NextReset({ resetAt }: { resetAt: number }) {
  const minutesLeft = useSyncExternalStore(
    subscribe,
    // Rounded up, so the last minute reads "1 minute" and never "0 minutes".
    () => Math.max(0, Math.ceil((resetAt - Date.now()) / MINUTE_MS)),
    serverSnapshot,
  );

  let text = "";
  if (minutesLeft === 0) text = "New cases are open. Reload the page to see them.";
  else if (minutesLeft !== null) text = `New cases open in ${inWords(minutesLeft)}.`;

  return <p className={styles.line}>{text}</p>;
}
