"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { storage } from "@/lib/client/storage";
import styles from "./CaseFolder.module.css";

type Status = "available" | "progress" | "solved" | "soon";

const COPY: Record<Status, { word: string; button: string | null }> = {
  available: { word: "Available", button: "Open briefing" },
  progress: { word: "In progress", button: "Resume" },
  solved: { word: "Solved", button: "View result" },
  soon: { word: "Coming soon", button: null },
};

/* Each symbol is drawn on a 9 by 9 pixel grid, to sit with the sprites. A word always goes with it. */
const SYMBOL: Record<Status, string> = {
  // An empty ring.
  available: "M2 0h5v1H2zM1 1h1v1H1zM7 1h1v1H7zM0 2h1v5H0zM8 2h1v5H8zM1 7h1v1H1zM7 7h1v1H7zM2 8h5v1H2z",
  // The same ring, half full.
  progress:
    "M2 0h5v1H2zM1 1h1v1H1zM7 1h1v1H7zM0 2h1v5H0zM8 2h1v5H8zM1 7h1v1H1zM7 7h1v1H7zM2 8h5v1H2zM2 1h3v7H2zM1 2h1v5H1z",
  // A check.
  solved: "M7 1h2v1H7zM6 2h2v1H6zM5 3h2v1H5zM0 4h2v1H0zM4 4h2v1H4zM1 5h4v1H1zM2 6h2v1H2z",
  // Three dots.
  soon: "M0 4h2v2H0zM3.5 4h2v2h-2zM7 4h2v2H7z",
};

/** Saved progress changes in another tab, or while this page waits in the back and forward cache. */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

/** The server knows nothing about this browser, so every case starts out as available. */
function serverStatus(): Status {
  return "available";
}

function savedStatus(date: string, tierId: string): Status {
  if (storage.getSummary(date, tierId)) return "solved";
  if (storage.getRunToken(date, tierId)) return "progress";
  return "available";
}

type Props = {
  /** The game date, YYYY-MM-DD. Saved progress is kept per date and tier. */
  date: string;
  tierId: string;
  tierLabel: string;
  /** The time limit as a clock, like "5:00". */
  limit: string;
  /** The case title, or null when this tier has no case today. */
  title: string | null;
};

/**
 * One case folder in the lobby: the tier and its time limit on the tab, then
 * the case title, where this browser stands with it, and one button. The
 * status is read from saved progress after the page has hydrated, so the
 * server and the first paint always agree on "Available".
 */
export function CaseFolder({ date, tierId, tierLabel, limit, title }: Props) {
  const saved = useSyncExternalStore(subscribe, () => savedStatus(date, tierId), serverStatus);
  const status: Status = title === null ? "soon" : saved;
  const copy = COPY[status];

  return (
    <li className={styles.folder}>
      <p className={styles.tab}>
        {tierLabel} <span className={styles.limit}>{limit} limit</span>
      </p>
      <div className={styles.body}>
        {/* A decorative sprite, shown at four times its 16 by 14 pixels. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.sprite} src="/art/case-folder.svg" alt="" width={64} height={56} />
        <div className={styles.text}>
          <h3 className={title === null ? `${styles.title} ${styles.none}` : styles.title}>{title ?? "No case yet"}</h3>
          <p className={`${styles.state} ${styles[status]}`}>
            <svg className={styles.symbol} viewBox="0 0 9 9" aria-hidden="true" focusable="false">
              <path d={SYMBOL[status]} />
            </svg>
            {copy.word}
          </p>
        </div>
        {copy.button === null ? null : (
          <Link href={`/play/${tierId}`} className={`btn ${styles.button}`}>
            {copy.button}
            <span className="visually-hidden"> for {tierLabel}</span>
          </Link>
        )}
      </div>
    </li>
  );
}
