"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clock } from "@/lib/client/files";
import type { PublicHint } from "@/lib/engine/types";
import { useClock, useGame } from "./GameProvider";
import styles from "./Hints.module.css";

/**
 * The candy trace a hint is named after when it has no title of its own, in the order
 * hints are revealed, and the seconds a hint costs. Both mirror content/config.json
 * (hintTraces and penalties.hint), which the API does not send to the browser.
 */
const TRACES = ["Sticky fingerprint", "Cinnamon smudge", "Popping candy fizz"];
const HINT_SEC = 30;

/** The picture for each kind of hint. It points at the kind of evidence to look at, never at an answer. */
const PICTURES: Record<NonNullable<PublicHint["icon"]>, { src: string; alt: string }> = {
  clock: { src: "/art/hint-clock.svg", alt: "Clock" },
  messages: { src: "/art/hint-messages.svg", alt: "Messages" },
  camera: { src: "/art/hint-camera.svg", alt: "Camera" },
};

/** Where keyboard focus should go after the next render, so it is never left on a button that is gone. */
type FocusMove = { to: "prompt" } | { to: "ask" } | { to: "result"; hintsBefore: number };

/**
 * Up to three nudges per case. Each new one costs time, so the panel says what the next
 * one will cost and what will be left before the player commits, and revealing takes a
 * second click. Hints already revealed stay on the page, and reading them again is free:
 * the cost is charged once, by the server, when a hint is first revealed.
 */
export function Hints() {
  const { run, game, busy, takeHint } = useGame();
  const { remainingSec, melted } = useClock();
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
    else if (askRef.current && !askRef.current.disabled) askRef.current.focus();
    else promptRef.current?.focus();
  });

  if (!run || !game || run.solved || run.hintsTotal <= 0) return null;

  const total = run.hintsTotal;
  const remaining = Math.max(0, total - revealed.length);
  const next = revealed.length + 1;
  // A hint that would use up the rest of the clock would end the ranked run, so it is held back.
  // Once the clock has run out the run is unranked anyway, and hints are open again.
  const tooShort = !melted && remainingSec <= HINT_SEC;
  const asking = confirming && !tooShort;

  const costLine = melted
    ? `Time is up, so this run is unranked. Hint ${next} still adds ${clock(HINT_SEC)} to your final time.`
    : tooShort
      ? `Not enough time left for a hint. Hint ${next} uses ${clock(HINT_SEC)} and you have ${clock(remainingSec)} left.`
      : `Hint ${next} will use ${clock(HINT_SEC)}. You will have ${clock(remainingSec - HINT_SEC)} left.`;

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
            const picture = hint.icon ? PICTURES[hint.icon] : undefined;
            const name = hint.title ?? TRACES[index] ?? `Trace ${index + 1}`;
            return (
              <li
                key={index}
                ref={newest ? newestRef : undefined}
                tabIndex={newest ? -1 : undefined}
                className={styles.item}
              >
                {picture ? (
                  // A plain img on purpose: a small pixel drawing that must not be resampled.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className={styles.picture} src={picture.src} alt={picture.alt} width={64} height={64} />
                ) : null}
                <div className={styles.body}>
                  <h3 className={styles.name}>
                    Hint {index + 1}: {name}
                  </h3>
                  <p className={styles.text}>{hint.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="muted">No hints revealed yet.</p>
      )}

      {remaining === 0 ? (
        <p className="muted">No hints left. Rereading is free.</p>
      ) : (
        <>
          <p ref={promptRef} id={`${headingId}-cost`} tabIndex={-1} className={styles.cost}>
            {costLine}
          </p>
          {asking ? (
            <div className="btn-row">
              <span className={styles.prompt}>Reveal hint {next}?</span>
              <button
                type="button"
                className="btn"
                disabled={busy}
                aria-describedby={`${headingId}-cost`}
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
              <button
                ref={askRef}
                type="button"
                className="btn"
                disabled={tooShort}
                aria-describedby={`${headingId}-cost`}
                onClick={ask}
              >
                Reveal hint {next} of {total}
              </button>
            </div>
          )}
          <p className={`muted small ${styles.free}`}>
            {revealed.length > 0 ? "Rereading is free." : "You pay once per hint. Rereading is free."}
          </p>
        </>
      )}
    </section>
  );
}
