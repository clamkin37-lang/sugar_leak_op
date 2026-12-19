"use client";

import { useId } from "react";
import { clock } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import { findClaim, oneLine } from "./claims";
import styles from "./FlagPanel.module.css";

/**
 * Seconds a wrong pair costs. Mirrors penalties.contradiction in content/config.json,
 * which the API does not send to the browser.
 */
const WRONG_PAIR_SEC = 30;

const SLOTS = [0, 1] as const;

/**
 * The two slots for flagging a contradiction and the button that sends the pair.
 * Shown while flag mode is on and the case is still open. Whether the pair was
 * right is reported through the shared notice, like every other guess.
 */
export function FlagPanel() {
  const { run, game, flagMode, picks, busy, pickClaim, submitFlag, setFlagMode } = useGame();
  const headingId = useId();
  const costId = useId();

  if (!run || !game || run.solved || !flagMode) return null;

  const confirmed = run.contradictions.length;

  return (
    <section className={`panel ${styles.flag}`} aria-labelledby={headingId}>
      <div className="panel-head">
        <h2 id={headingId} className={styles.heading}>
          Flag a contradiction
        </h2>
      </div>
      <div className={`panel-body ${styles.body}`}>
        <p>
          Pick two statements that cannot both be true. They can be in the same file or in two different files.
        </p>

        <ol className={styles.slots}>
          {SLOTS.map((slot) => {
            const pick = picks[slot];
            return (
              <li key={slot} className={styles.slot}>
                {pick ? (
                  <div className={styles.picked}>
                    <div className={styles.statement}>
                      <span className={styles.source}>{pick.fileTitle}:</span> <q>{oneLine(pick.text)}</q>
                    </div>
                    <button type="button" className={`btn-link ${styles.remove}`} onClick={() => pickClaim(pick)}>
                      Remove<span className="visually-hidden"> statement {slot + 1}</span>
                    </button>
                  </div>
                ) : (
                  <span className="muted">Not picked yet</span>
                )}
              </li>
            );
          })}
        </ol>

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={picks.length !== 2 || busy}
            aria-describedby={costId}
            onClick={() => void submitFlag()}
          >
            Flag these two
          </button>
          <button type="button" className="btn" onClick={() => setFlagMode(false)}>
            Cancel
          </button>
          <span id={costId} className="muted small">
            A wrong pair costs {clock(WRONG_PAIR_SEC)}.
          </span>
        </div>

        {/* Folded until asked for. Left open, a few pairs would push the files a screen further down on a phone. */}
        {confirmed > 0 ? (
          <details className={styles.confirmed}>
            <summary className={styles.summary}>
              Confirmed so far: {confirmed} {confirmed === 1 ? "pair" : "pairs"}
            </summary>
            <ol className={`small ${styles.pairs}`}>
              {run.contradictions.map((pair) => (
                <li key={pair.join("|")}>
                  {pair.map((claimId) => {
                    const claim = findClaim(game.files, claimId);
                    return (
                      <span key={claimId} className={styles.line}>
                        {claim ? <q>{claim.text}</q> : `Statement ${claimId}`}
                      </span>
                    );
                  })}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
    </section>
  );
}
