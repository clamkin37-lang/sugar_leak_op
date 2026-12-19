"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clock } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import styles from "./Hints.module.css";

/**
 * The candy trace each hint is named after, in the order they are revealed, and the seconds
 * a hint costs. Both mirror content/config.json (hintTraces and penalties.hint), which the
 * API does not send to the browser.
 */
const TRACES = ["Sticky fingerprint", "Cinnamon smudge", "Popping candy fizz"];
const HINT_SEC = 60;

/** Where keyboard focus should go after the next render, so it is never left on a button that is gone. */
type FocusMove = { to: "prompt" } | { to: "ask" } | { to: "result"; hintsBefore: number };

/**
 * Up to three nudges per case. Each one costs time, so revealing one takes a second click.
 */
export function Hints() {
  const { run, game, busy, takeHint } = useGame();
  const headingId = useId();
  const [confirming, setConfirming] = useState(false);
  const askRef = useRef<HTMLButtonElement>(null);
  const promptRef = useRef<HTMLParagraphElement>(null);
  const newestRef = useRef<HTMLLIElement>(null);
  const focusMove = useRef<FocusMove | null>(null);

  const revealed = game?.hints ?? [];

  useEffect(() => {
    const move = focusMove.current;
    if (move === null) return;
    focusMove.current = null;
    if (move.to === "prompt") promptRef.current?.focus();
    else if (move.to === "result" && revealed.length > move.hintsBefore) newestRef.current?.focus();
    else askRef.current?.focus();
  });

  if (!run || !game || run.solved || run.hintsTotal <= 0) return null;

  const total = run.hintsTotal;
  const remaining = Math.max(0, total - revealed.length);

  function ask() {
    focusMove.current = { to: "prompt" };
    setConfirming(true);
  }

  function cancel() {
    focusMove.current = { to: "ask" };
    setConfirming(false);
  }

  async function revealNext() {
    if (busy) return;
    const hintsBefore = revealed.length;
    await takeHint();
    // Lands on the new hint, or back on the reveal button when the request did not go through.
    focusMove.current = { to: "result", hintsBefore };
    setConfirming(false);
  }

  return (
    <section className={styles.hints} aria-labelledby={headingId}>
      <h2 id={headingId}>Hints</h2>

      {revealed.length > 0 ? (
        <ol className={styles.list}>
          {revealed.map((hint, index) => {
            const newest = index === revealed.length - 1;
            return (
              <li key={index} ref={newest ? newestRef : undefined} tabIndex={newest ? -1 : undefined}>
                <strong>{TRACES[index] ?? `Trace ${index + 1}`}:</strong> {hint}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="muted">No hints revealed yet.</p>
      )}

      {remaining === 0 ? (
        <p className="muted">No hints left.</p>
      ) : confirming ? (
        <div className="btn-row">
          <p ref={promptRef} id={`${headingId}-prompt`} tabIndex={-1} className={styles.prompt}>
            Reveal it? This costs {clock(HINT_SEC)}.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            aria-describedby={`${headingId}-prompt`}
            onClick={() => void revealNext()}
          >
            Yes, reveal
          </button>
          <button type="button" className="btn" onClick={cancel}>
            No
          </button>
        </div>
      ) : (
        <div className="btn-row">
          <button ref={askRef} type="button" className="btn" onClick={ask}>
            Reveal hint {revealed.length + 1} of {total}
          </button>
          <span className="muted small">Each hint costs {clock(HINT_SEC)}.</span>
        </div>
      )}
    </section>
  );
}
