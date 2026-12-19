"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import { clock } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import styles from "./Accusation.module.css";

/**
 * Seconds a wrong accusation costs. Mirrors penalties.accusation in content/config.json,
 * which the API does not send to the browser.
 */
const WRONG_ACCUSATION_SEC = 60;

/** The answers that were sent and how many guesses were on record at that moment. */
type Filed = { key: string; guesses: number };

/**
 * The final form: one multiple choice question each for who, how and when (or why).
 * It stays shut until every required contradiction is flagged.
 */
export function Accusation() {
  const { run, game, busy, flagMode, accuse } = useGame();
  const formId = useId();
  // Kept here so a wrong try leaves the choices selected.
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [filed, setFiled] = useState<Filed | null>(null);
  // Every set of answers the server has turned down in this page view. Filing one again could only cost more time.
  const [rejected, setRejected] = useState<string[]>([]);

  const questions = game?.accusation.questions ?? [];
  const chosen = questions.map((question) => {
    const answer: unknown = answers[question.id];
    return typeof answer === "string" && question.options.includes(answer) ? answer : null;
  });
  const complete = chosen.length > 0 && chosen.every((answer) => answer !== null);
  const key = JSON.stringify(chosen);

  if (filed !== null && !busy && run) {
    // The check has come back. A new guess on an unsolved run means these answers were wrong.
    setFiled(null);
    if (!run.solved && run.guesses.length > filed.guesses && !rejected.includes(filed.key)) {
      setRejected([...rejected, filed.key]);
    }
  }

  if (!run || !game || run.solved) return null;

  if (!run.canAccuse) {
    const { found, required } = run.progress.contradictions;
    return (
      <p className="muted">
        The accusation opens once every required contradiction is flagged. So far: {found} of {required}.
      </p>
    );
  }

  const turnedDown = complete && rejected.includes(key);
  const canFile = complete && !busy && !turnedDown;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!run || !canFile) return;
    const payload: Record<string, string> = {};
    questions.forEach((question, index) => {
      const answer = chosen[index];
      if (answer !== null) payload[question.id] = answer;
    });
    setFiled({ key, guesses: run.guesses.length });
    void accuse(payload);
  }

  return (
    <section aria-labelledby={`${formId}-heading`}>
      <h2 id={`${formId}-heading`}>File your accusation</h2>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {questions.map((question, index) => (
          <fieldset key={question.id}>
            <legend>{question.prompt}</legend>
            {question.options.map((option) => (
              <label key={option} className={`choice ${styles.option}`}>
                <input
                  type="radio"
                  name={`${formId}-${question.id}`}
                  value={option}
                  checked={chosen[index] === option}
                  onChange={() => setAnswers((previous) => ({ ...previous, [question.id]: option }))}
                />
                <span>{option}</span>
              </label>
            ))}
          </fieldset>
        ))}

        {turnedDown ? (
          <p className="text-bad">These answers were turned down. Change at least one before you file again.</p>
        ) : null}

        <div className="btn-row">
          {/* While the flag panel is open its button is the main action, so this one steps back. */}
          <button
            type="submit"
            className={flagMode ? "btn" : "btn btn-primary"}
            disabled={!canFile}
            aria-describedby={`${formId}-cost`}
          >
            File accusation
          </button>
        </div>
        <p id={`${formId}-cost`} className="hint-text">
          A wrong accusation costs {clock(WRONG_ACCUSATION_SEC)} and will not say which answer was off.
        </p>
      </form>
    </section>
  );
}
