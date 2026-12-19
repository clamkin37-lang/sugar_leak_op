"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useReducer, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import {
  CLAIMS,
  CLUE,
  DELIVERY_NOTE,
  LAST_STEP,
  PHOTO,
  PRACTICE_CASE,
  PRACTICE_DONE_KEY,
  RECEIPT,
  ROOM_OPTIONS,
  STEPS,
  TRAY_OPTIONS,
  initialPractice,
  practiceReducer,
  stopStatus,
} from "@/lib/client/practice";
import type { PracticeAction, PracticeState } from "@/lib/client/practice";
import styles from "./PracticeGame.module.css";

/**
 * Practice with Pip. Five small steps on a made-up mystery, one for each move
 * of the real game. Nothing here is timed, scored or sent anywhere. The rules
 * live in lib/client/practice.ts. This file only draws them.
 */

type StepProps = {
  state: PracticeState;
  dispatch: (action: PracticeAction) => void;
  solved: boolean;
};

/** What the green note says once a step is done. Step 1 shows its result in the notebook instead. */
const DONE_NOTES: readonly (string | null)[] = [
  null,
  STEPS[1].success,
  "Revealed.",
  `Confirmed. ${STEPS[3].success}`,
  STEPS[4].success,
];

/** A check mark in the text color. It always sits next to a word. */
function Check() {
  return (
    <svg className={styles.icon} viewBox="0 0 12 12" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M1.5 6.5 4.5 9.5 10.5 2.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
    </svg>
  );
}

function Lock() {
  return (
    <svg className={styles.icon} viewBox="0 0 12 12" width="14" height="14" aria-hidden="true" focusable="false">
      <rect x="2" y="5.5" width="8" height="5.5" fill="currentColor" />
      <path d="M4 5.5V3.6a2 2 0 0 1 4 0v1.9" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/** The black bar over a hidden word. It says nothing about what is under it. */
function Bar() {
  return (
    <span className={styles.bar}>
      <span className="visually-hidden">black bar</span>
    </span>
  );
}

/** The clue once it is saved or revealed: green, with a check and the words. */
function Kept() {
  return (
    <mark className={styles.kept}>
      <Check />
      {CLUE}
    </mark>
  );
}

function Record({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.record}>
      <h3 className={styles.recordTitle}>{title}</h3>
      {children}
    </div>
  );
}

/** The player's saved clues. With onUse, the clue is a button that fills the search field. */
function Notebook({ saved, onUse }: { saved: boolean; onUse?: () => void }) {
  return (
    <div className={styles.notebook}>
      <h3 className={styles.recordTitle}>Notebook</h3>
      {saved ? (
        <>
          <p className={styles.savedLine}>
            <Check />
            {STEPS[0].success}
          </p>
          <ul className={styles.clues}>
            <li>
              {onUse ? (
                <button
                  type="button"
                  className={styles.clue}
                  aria-label={`${CLUE}, put it in the search field`}
                  onClick={onUse}
                >
                  {CLUE}
                </button>
              ) : (
                <span className={styles.clueText}>{CLUE}</span>
              )}
            </li>
          </ul>
        </>
      ) : (
        <p className={styles.empty}>No clues saved yet.</p>
      )}
    </div>
  );
}

function CollectStep({ dispatch, solved }: StepProps) {
  return (
    <>
      <Record title={DELIVERY_NOTE.title}>
        <p className={styles.recordText}>
          {DELIVERY_NOTE.before}
          {solved ? (
            <Kept />
          ) : (
            <button
              type="button"
              className={styles.token}
              aria-label={`${CLUE}, save this clue`}
              onClick={() => dispatch({ type: "collect" })}
            >
              {CLUE}
            </button>
          )}
          {DELIVERY_NOTE.after}
        </p>
      </Record>
      <Notebook saved={solved} />
    </>
  );
}

function SearchStep({ state, dispatch, solved }: StepProps) {
  const fieldId = useId();
  return (
    <>
      <Notebook saved onUse={solved ? undefined : () => dispatch({ type: "setQuery", value: CLUE })} />
      {!solved && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            dispatch({ type: "search" });
          }}
        >
          <label className="label" htmlFor={fieldId}>
            Search the files
          </label>
          <div className={styles.row}>
            <input
              id={fieldId}
              data-focus="field"
              className={`input ${styles.tap}`}
              type="text"
              value={state.query}
              onChange={(event) => dispatch({ type: "setQuery", value: event.target.value })}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            <button type="submit" className={`btn btn-primary ${styles.tap}`}>
              Search
            </button>
          </div>
        </form>
      )}
      <Record title={RECEIPT.title}>
        {solved ? (
          <p className={styles.recordText}>
            <Bar />
            {RECEIPT.rest}
          </p>
        ) : (
          <p className={styles.locked}>
            <Lock />
            Locked. Search to open this file.
          </p>
        )}
      </Record>
    </>
  );
}

function RevealStep({ state, dispatch, solved }: StepProps) {
  const fieldId = useId();
  return (
    <>
      <Record title={RECEIPT.title}>
        <p className={styles.recordText}>
          {solved ? <Kept /> : <Bar />}
          {RECEIPT.rest}
        </p>
      </Record>
      {!solved && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            dispatch({ type: "reveal" });
          }}
        >
          <label className="label" htmlFor={fieldId}>
            {STEPS[2].line}
          </label>
          <div className={styles.row}>
            <select
              id={fieldId}
              data-focus="field"
              className={`select ${styles.tap}`}
              value={state.tray}
              onChange={(event) => dispatch({ type: "setTray", value: event.target.value })}
            >
              <option value="" disabled>
                Choose a tray
              </option>
              {TRAY_OPTIONS.map((tray) => (
                <option key={tray} value={tray}>
                  {tray}
                </option>
              ))}
            </select>
            <button type="submit" className={`btn btn-primary ${styles.tap}`}>
              Reveal
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function CompareStep({ state, dispatch, solved }: StepProps) {
  return (
    <>
      <p className={styles.ask}>Pick both statements, then confirm.</p>
      <div className={styles.claims}>
        {CLAIMS.map((claim) => {
          const order = state.picked.indexOf(claim.id);
          const picked = order !== -1;
          const className = `${styles.claim} ${picked ? styles.claimOn : ""}`;
          const body = (
            <>
              <span className={styles.claimSource}>{claim.source}</span>
              <span className={styles.claimText}>{claim.text}</span>
              {picked && (
                <span className={styles.claimMark}>
                  <Check />
                  Statement {order === 0 ? "A" : "B"}
                </span>
              )}
            </>
          );
          return solved ? (
            <div key={claim.id} className={className}>
              {body}
            </div>
          ) : (
            <button
              key={claim.id}
              type="button"
              className={className}
              aria-pressed={picked}
              onClick={() => dispatch({ type: "togglePick", id: claim.id })}
            >
              {body}
            </button>
          );
        })}
      </div>
      {!solved && (
        <button
          type="button"
          className={`btn btn-primary ${styles.tap} ${styles.act}`}
          onClick={() => dispatch({ type: "confirm" })}
        >
          Confirm contradiction
        </button>
      )}
    </>
  );
}

function ReportStep({ state, dispatch, solved }: StepProps) {
  const groupName = useId();
  return (
    <>
      <figure className={styles.photo}>
        <Image
          className={styles.photoImage}
          src={PHOTO.src}
          alt="Oven room photo"
          width={PHOTO.width}
          height={PHOTO.height}
          unoptimized
        />
        <figcaption>{PHOTO.description}</figcaption>
      </figure>
      {!solved && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            dispatch({ type: "report" });
          }}
        >
          <fieldset className={styles.rooms}>
            <legend>Where did the crown go?</legend>
            {ROOM_OPTIONS.map((room, index) => (
              <label key={room} className={`choice ${styles.room}`}>
                <input
                  type="radio"
                  name={groupName}
                  value={room}
                  checked={state.room === room}
                  onChange={() => dispatch({ type: "setRoom", value: room })}
                  data-focus={index === 0 ? "field" : undefined}
                />
                <span>{room}</span>
              </label>
            ))}
          </fieldset>
          <button type="submit" className={`btn btn-primary ${styles.tap}`}>
            Submit report
          </button>
        </form>
      )}
    </>
  );
}

/** Holding Enter on the button that solved a step must not also press Next. */
function ignoreHeldKey(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
}

export function PracticeGame() {
  const [state, dispatch] = useReducer(practiceReducer, initialPractice);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  const { step, focus } = state;
  const info = STEPS[step];
  const solved = state.solved[step];
  const atEnd = step === LAST_STEP && (solved || state.ended);
  const doneNote = DONE_NOTES[step];
  const stepProps: StepProps = { state, dispatch, solved };

  // Move the keyboard focus where the last change asked: the new step's heading, Next, the ending, or a missing field.
  useEffect(() => {
    if (!focus) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-focus="${focus.target}"]`)?.focus();
  }, [focus]);

  // The only thing practice stores: that this browser has reached the end once.
  useEffect(() => {
    if (!atEnd) return;
    try {
      window.localStorage.setItem(PRACTICE_DONE_KEY, "1");
    } catch {
      // Storage is blocked or full. Practice works the same without it.
    }
  }, [atEnd]);

  return (
    <div className={styles.root} ref={rootRef}>
      <ol className={styles.bridge} aria-label="Practice steps">
        {STEPS.map((stop, index) => {
          const status = stopStatus(state, index);
          const here = index === step;
          return (
            <li
              key={stop.name}
              className={`${styles.stop} ${styles[status]} ${here ? styles.here : ""}`}
              aria-current={here ? "step" : undefined}
            >
              <span className={styles.stopNumber}>
                <span className="visually-hidden">Step </span>
                {index + 1}
              </span>
              <span className={styles.stopName}>{stop.name}</span>
              {status === "done" && (
                <span className={styles.stopDone}>
                  <Check />
                  <span className={styles.stopWord}>Done</span>
                </span>
              )}
              {status === "skipped" && <span className="visually-hidden">Skipped</span>}
            </li>
          );
        })}
      </ol>

      <section aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.heading} tabIndex={-1} data-focus="heading">
          Step {step + 1}: {info.name}
        </h2>

        <div className={styles.pip}>
          <Image className={styles.sprite} src="/art/pip.svg" alt="" width={100} height={90} unoptimized />
          <div className={styles.bubble}>
            <p className={styles.speaker}>
              Pip, {step + 1} of {STEPS.length}
            </p>
            <p className={styles.line}>{info.line}</p>
          </div>
        </div>

        <div className={styles.sheet}>
          <p className={styles.caseName}>Practice case: {PRACTICE_CASE}</p>

          {step === 0 && <CollectStep {...stepProps} />}
          {step === 1 && <SearchStep {...stepProps} />}
          {step === 2 && <RevealStep {...stepProps} />}
          {step === 3 && <CompareStep {...stepProps} />}
          {step === 4 && <ReportStep {...stepProps} />}

          {solved && doneNote && (
            <p className={`notice notice-good ${styles.note}`}>
              <Check />
              <span>{doneNote}</span>
            </p>
          )}
          {!solved && state.problem && (
            <p className={`notice notice-bad ${styles.note}`}>
              <span>
                <strong>Not yet.</strong> {state.problem}
              </span>
            </p>
          )}

          {solved && step < LAST_STEP && (
            <button
              type="button"
              className={`btn btn-primary ${styles.tap}`}
              data-focus="next"
              onClick={() => dispatch({ type: "next" })}
              onKeyDown={ignoreHeldKey}
            >
              Next
            </button>
          )}

          {atEnd && (
            <div className={styles.end}>
              <h3 className={styles.endTitle} tabIndex={-1} data-focus="end">
                {solved ? "Practice complete" : "Practice ended"}
              </h3>
              <p>
                {solved
                  ? "Those are the five moves. The daily cases use the same ones, on a timer."
                  : "You skipped the last step. Nothing here counts."}
              </p>
              <div className="btn-row">
                <Link href="/" className={`btn ${solved ? "btn-primary" : ""} ${styles.tap}`}>
                  Return to Play
                </Link>
                <button type="button" className={`btn ${styles.tap}`} onClick={() => dispatch({ type: "replay" })}>
                  Replay practice
                </button>
                <Link href="/how-to-play" prefetch={false} className={styles.tapLink}>
                  Read the full rules
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className={`btn-row ${styles.controls}`} role="group" aria-label="Practice controls">
        <button type="button" className={`btn ${styles.tap}`} disabled={step === 0} onClick={() => dispatch({ type: "back" })}>
          Back
        </button>
        <button
          type="button"
          className={`btn ${styles.tap}`}
          aria-label="Repeat this step"
          onClick={() => dispatch({ type: "repeat" })}
        >
          Repeat
        </button>
        <button
          type="button"
          className={`btn ${styles.tap}`}
          aria-label="Skip this step"
          onClick={() => dispatch({ type: "skip" })}
        >
          Skip
        </button>
        <button
          type="button"
          className={`btn ${styles.tap}`}
          aria-label="Replay from step 1"
          onClick={() => dispatch({ type: "replay" })}
        >
          Replay
        </button>
      </div>

      {/* Each result is read out once. A new key swaps the node, so the same nudge is read again on a second miss. */}
      <div className="visually-hidden" aria-live="polite">
        {state.announcement && <span key={state.announcement.id}>{state.announcement.text}</span>}
      </div>
    </div>
  );
}
