"use client";

import { Fragment, useEffect, useId, useRef } from "react";
import type { PublicFile } from "@/lib/engine/types";
import { useGame } from "./GameProvider";
import { findClaim, findRedactionFile } from "./claims";
import styles from "./SolutionView.module.css";

/** Gives a heading focus, and scrolls it to the top of the window when it is hidden or far down the page. */
function bringIntoView(heading: HTMLElement): void {
  heading.focus({ preventScroll: true });
  // The scroll margin in the stylesheet is the room the pinned status strip takes.
  const clear = Number.parseFloat(window.getComputedStyle(heading).scrollMarginTop) || 0;
  const { top } = heading.getBoundingClientRect();
  if (top < clear || top > window.innerHeight / 2) heading.scrollIntoView({ block: "start" });
}

/** One side of a contradiction: the file it is in and the statement, quoted. */
function Statement({ files, claimId }: { files: PublicFile[]; claimId: string }) {
  const claim = findClaim(files, claimId);
  if (!claim) {
    // The file that holds it was never unlocked, so there is no text to quote.
    return <p>Statement {claimId}, in a file that is still sealed.</p>;
  }
  return (
    <p>
      <span className={styles.source}>{claim.fileTitle}:</span> <q>{claim.text}</q>
    </p>
  );
}

/**
 * The answer key: the explanation, every contradiction, what the black bars hid,
 * and the right answers to the accusation. Shown once the player asks for it.
 */
export function SolutionView() {
  const { solution, game } = useGame();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shown = solution !== null && game !== null;

  // The button that asked for the solution goes away, so reading continues from this heading.
  useEffect(() => {
    if (shown && headingRef.current) bringIntoView(headingRef.current);
  }, [shown]);

  if (!solution || !game) return null;

  const redactions = Object.entries(solution.redactions);
  const questions = game.accusation.questions.filter(
    (question) => typeof solution.accusation[question.id] === "string",
  );

  return (
    <section className={styles.solution} aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.heading}>
        The solution
      </h2>
      {solution.explanation ? <p className={styles.explanation}>{solution.explanation}</p> : null}

      {solution.contradictions.length > 0 ? (
        <>
          <h3>Contradictions</h3>
          <ol className={styles.pairs}>
            {solution.contradictions.map((entry) => (
              <li key={entry.claims.join("|")}>
                <Statement files={game.files} claimId={entry.claims[0]} />
                <Statement files={game.files} claimId={entry.claims[1]} />
                {entry.note || !entry.required ? (
                  <p>
                    {entry.required ? null : "Optional. "}
                    {entry.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      ) : null}

      {redactions.length > 0 ? (
        <>
          <h3>Redactions</h3>
          <ul>
            {redactions.map(([redactionId, text]) => {
              const file = findRedactionFile(game.files, redactionId);
              return (
                <li key={redactionId}>
                  <span className={styles.source}>{file ? file.fileTitle : "A sealed file"}:</span> {text}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {questions.length > 0 ? (
        <>
          <h3>Accusation</h3>
          <dl className={`facts ${styles.answers}`}>
            {questions.map((question) => (
              <Fragment key={question.id}>
                <dt>{question.prompt}</dt>
                <dd>{solution.accusation[question.id]}</dd>
              </Fragment>
            ))}
          </dl>
        </>
      ) : null}
    </section>
  );
}
