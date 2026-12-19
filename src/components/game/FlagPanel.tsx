"use client";

import { useId, useState } from "react";
import { clock } from "@/lib/client/files";
import { useGame, type ClaimPick } from "./GameProvider";
import { findClaim } from "./claims";
import styles from "./FlagPanel.module.css";

/**
 * Seconds a wrong pair costs. Mirrors penalties.contradiction in content/config.json,
 * which the API does not send to the browser.
 */
const WRONG_PAIR_SEC = 30;

/** One pair as a key that reads the same whichever statement was picked first. */
function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

/** The pair that was sent for checking, and where the run stood at that moment. */
type Sent = { key: string; guesses: number; pairs: number; requiredFound: number };

/** The pair the last check confirmed. `optional` is true when the case does not turn on it. */
type Found = { optional: boolean };

/** A small drawn check. Mint never stands alone: it comes with this mark and a word. */
function Check() {
  return (
    <svg className={styles.check} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}

/**
 * Compare evidence: the two picked statements, the controls to change them and the
 * button that sends the pair. Shown while comparison is on and the case is still open.
 *
 * The provider holds the picks in the order they were made. Which one is shown as A
 * is kept here, so "Swap" and "Change A" never have to touch the run.
 */
export function FlagPanel() {
  const { run, game, flagMode, picks, busy, pickClaim, clearPicks, submitFlag, setFlagMode } = useGame();
  const headingId = useId();
  const helpId = useId();
  // True when the first pick in the list is shown as B.
  const [flipped, setFlipped] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  // Every pair the server has turned down in this visit to the panel. Sending one again could only cost more time.
  const [rejected, setRejected] = useState<string[]>([]);
  const [found, setFound] = useState<Found | null>(null);

  const key = picks.length === 2 ? pairKey(picks[0].id, picks[1].id) : "";

  if (sent !== null && !busy && run) {
    // The check has come back. A right pair is on the run now. A wrong one left a guess and nothing else.
    setSent(null);
    if (run.contradictions.length > sent.pairs) {
      setFound({ optional: run.progress.contradictions.found === sent.requiredFound });
    } else if (run.guesses.length > sent.guesses && key === sent.key && !rejected.includes(sent.key)) {
      setRejected([...rejected, sent.key]);
    }
  }
  // A new pick starts the next comparison. An empty panel starts again from A.
  if (found !== null && picks.length > 0) setFound(null);
  if (flipped && picks.length === 0) setFlipped(false);

  if (!run || !game || run.solved || !flagMode) return null;

  const slotA: ClaimPick | undefined = flipped ? picks[1] : picks[0];
  const slotB: ClaimPick | undefined = flipped ? picks[0] : picks[1];
  const slots = [
    { letter: "A", pick: slotA },
    { letter: "B", pick: slotB },
  ] as const;
  const { found: requiredFound, required } = run.progress.contradictions;
  const pairsFound = run.contradictions.length;
  const turnedDown = key !== "" && rejected.includes(key);
  const cost = clock(WRONG_PAIR_SEC);
  const timeOf = (pick: ClaimPick) => game.files.find((file) => file.id === pick.fileId)?.timestamp ?? "";

  function confirm() {
    if (!run || key === "" || busy || turnedDown) return;
    setSent({
      key,
      guesses: run.guesses.length,
      pairs: run.contradictions.length,
      requiredFound: run.progress.contradictions.found,
    });
    void submitFlag();
  }

  /** Takes one statement out and keeps the other in its place. It never costs time. */
  function change(letter: "A" | "B") {
    const drop = letter === "A" ? slotA : slotB;
    if (!drop) return;
    // The provider takes a statement out when it is picked a second time.
    pickClaim(drop);
    // The one that stays is first in the list now. After "Change A" that one is B.
    setFlipped(letter === "A");
  }

  const confirmed = found !== null && picks.length === 0;

  return (
    <section className={`panel ${styles.flag}`} aria-labelledby={headingId}>
      <div className="panel-head">
        <h2 id={headingId} className={styles.heading}>
          Compare evidence
        </h2>
      </div>
      <div className={`panel-body ${styles.body}`}>
        {confirmed ? (
          <div className={`notice notice-good ${styles.outcome}`}>
            <p className={styles.outcomeHead}>
              <Check /> Contradiction found.
            </p>
            <p>
              {found.optional ? "It is real, but the case does not turn on it. " : null}
              Contradictions {requiredFound} of {required}.{" "}
              {run.canAccuse ? "That is every one the report needs." : "Choose a first statement to find the next one."}
            </p>
          </div>
        ) : null}

        {picks.length === 0 ? (
          <>
            {confirmed ? null : (
              <p className={styles.prompt}>
                <strong>Pick two details that disagree.</strong> Choose the first statement.
              </p>
            )}
            {run.canAccuse ? (
              <div className={`btn-row ${styles.controls}`}>
                <button type="button" className="btn btn-primary" onClick={() => setFlagMode(false)}>
                  Open the report
                </button>
                {confirmed ? null : <span className={styles.help}>Every required contradiction is found.</span>}
              </div>
            ) : null}
          </>
        ) : (
          <>
            <ol className={picks.length === 2 ? `${styles.slots} ${styles.pair}` : styles.slots}>
              {slots.map(({ letter, pick }) =>
                pick ? (
                  <li key={letter} className={styles.slot}>
                    <span className={styles.letter} aria-hidden="true">
                      {letter}
                    </span>
                    <div className={styles.picked}>
                      <p className={styles.source}>
                        <span className="visually-hidden">Statement {letter}, from </span>
                        <strong>{pick.fileTitle}</strong> <span className={styles.time}>{timeOf(pick)}</span>
                      </p>
                      <p className={styles.statement}>
                        <q>{pick.text.replace(/\s+/g, " ").trim()}</q>
                      </p>
                    </div>
                  </li>
                ) : null,
              )}
            </ol>

            {picks.length === 1 ? (
              <>
                <p className={styles.prompt}>
                  <strong>Now find a detail that disagrees.</strong> It can be in the same record or in another one.
                </p>
                <div className={`btn-row ${styles.controls}`}>
                  <button type="button" className="btn" onClick={clearPicks}>
                    Clear
                  </button>
                </div>
              </>
            ) : (
              <>
                {turnedDown ? (
                  <div className={`notice notice-bad ${styles.outcome}`}>
                    <p>
                      These details could both be true. Try another comparison. That pair cost {cost}. Changing a
                      statement is free.
                    </p>
                  </div>
                ) : null}
                <div className={`btn-row ${styles.controls}`}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || turnedDown}
                    aria-describedby={helpId}
                    onClick={confirm}
                  >
                    Confirm contradiction
                  </button>
                  <button type="button" className="btn" onClick={() => setFlipped(!flipped)}>
                    Swap
                  </button>
                  <button type="button" className="btn" onClick={() => change("A")}>
                    Change A
                  </button>
                  <button type="button" className="btn" onClick={() => change("B")}>
                    Change B
                  </button>
                  <button type="button" className="btn" onClick={clearPicks}>
                    Clear
                  </button>
                </div>
                <p id={helpId} className={styles.help}>
                  Could both be true? Confirm only if the records conflict. A wrong pair costs {cost}.
                </p>
              </>
            )}
          </>
        )}

        {/* Folded until asked for. Left open, a few pairs would push the records a screen further down on a phone. */}
        {pairsFound > 0 ? (
          <details className={styles.confirmed}>
            <summary className={styles.summary}>
              Found so far: {pairsFound} {pairsFound === 1 ? "pair" : "pairs"}
            </summary>
            <ol className={`small ${styles.pairs}`}>
              {run.contradictions.map((pair) => (
                <li key={pair.join("|")}>
                  {pair.map((claimId) => {
                    const claim = findClaim(game.files, claimId);
                    return (
                      <span key={claimId} className={styles.line}>
                        {claim ? (
                          <>
                            <strong>{claim.fileTitle}:</strong> <q>{claim.text}</q>
                          </>
                        ) : (
                          `Statement ${claimId}`
                        )}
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
