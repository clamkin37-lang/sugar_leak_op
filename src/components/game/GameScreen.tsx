"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { bootSound } from "@/lib/client/sound";
import { Archive } from "./Archive";
import { Briefing } from "./Briefing";
import { useGame } from "./GameProvider";
import { RedactionDnd } from "./RedactionDnd";
import styles from "./GameScreen.module.css";

/** Shows the right screen for the current phase of the game. */
export function GameScreen() {
  const { phase, error, tier } = useGame();
  const screenRef = useRef<HTMLDivElement>(null);
  const lastPhase = useRef(phase);

  // The sound player goes in while the briefing is still up, so the first sound of a run
  // (the folder on Start) is not lost. It stays silent until the first click, tap or key.
  useEffect(() => {
    bootSound();
  }, []);

  // Starting the clock swaps the briefing for the archive. Show the new screen from the top
  // and move keyboard focus to its heading, because the button that had focus is gone.
  useEffect(() => {
    const cameFrom = lastPhase.current;
    lastPhase.current = phase;
    if (cameFrom !== "briefing" || phase !== "playing") return;
    window.scrollTo(0, 0);
    screenRef.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [phase]);

  if (phase === "loading") {
    return <p>Pulling today&apos;s files.</p>;
  }

  if (phase === "error") {
    return (
      <>
        <h1>The archive did not open</h1>
        <div className="notice notice-bad" role="alert">
          <p>{error ?? "Something went wrong. Reload to try again."}</p>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload
            </button>
            <Link href="/" className={styles.back}>
              Back to today&apos;s cases
            </Link>
          </div>
        </div>
      </>
    );
  }

  if (phase === "unavailable") {
    if (!tier) {
      return (
        <>
          <h1>No case by that name</h1>
          <p>The archive has nothing filed at this address.</p>
          <p>
            <Link href="/" className={styles.back}>
              Back to today&apos;s cases
            </Link>
          </p>
        </>
      );
    }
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
        <h1>{tier.label}</h1>
        <p>Coming soon. This case is still being sealed.</p>
        <p>
          <Link href="/" className={styles.back}>
            Back to today&apos;s cases
          </Link>
        </p>
      </>
    );
  }

  // The play screen sits inside the drag and drop provider, so a token can be dragged from the
  // evidence tray onto a redaction bar. The provider adds no element of its own to the page.
  const playScreen = (
    <RedactionDnd>
      <Archive />
    </RedactionDnd>
  );
  return <div ref={screenRef}>{phase === "briefing" ? <Briefing /> : playScreen}</div>;
}
