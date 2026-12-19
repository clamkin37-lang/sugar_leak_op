"use client";

import type { Dispatch } from "react";
import styles from "./CaseBuilder.module.css";
import { keyMaker, newSeed, type DraftQuestion } from "./draft";
import { ConfirmButton, TextField } from "./Fields";
import type { Action } from "./reducer";

/** The "Accusation" section: the final questions and their multiple choice options. */

const STARTERS = [
  { id: "who", prompt: "Who did it?" },
  { id: "how", prompt: "How was it done?" },
  { id: "when", prompt: "When did it happen?" },
  { id: "why", prompt: "Why do it?" },
];

/** Letters, numbers, dashes and underscores, the way question ids are written. */
function tidyQuestionId(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9_-]/g, "");
}

export function AccusationSection({ questions, dispatch }: { questions: DraftQuestion[]; dispatch: Dispatch<Action> }) {
  const set = (next: DraftQuestion[]) => dispatch({ type: "set", patch: { questions: next } });
  const change = (key: string, changes: Partial<DraftQuestion>) =>
    set(questions.map((question) => (question.key === key ? { ...question, ...changes } : question)));

  const add = () => {
    const key = keyMaker(newSeed());
    const used = new Set(questions.map((question) => question.id.trim()));
    const starter = STARTERS.find((candidate) => !used.has(candidate.id));
    let n = questions.length + 1;
    while (used.has(`q${n}`)) n += 1;
    set([
      ...questions,
      {
        key: key(),
        id: starter ? starter.id : `q${n}`,
        prompt: starter ? starter.prompt : "",
        options: [
          { key: key(), text: "" },
          { key: key(), text: "" },
          { key: key(), text: "" },
        ],
        answerKey: "",
      },
    ]);
  };

  return (
    <section aria-labelledby="builder-accusation">
      <h2 id="builder-accusation">Accusation</h2>
      <p>The short quiz that closes the case. It opens once every required contradiction is flagged.</p>
      {questions.length === 0 ? <p className="muted">No questions yet. A case needs at least one.</p> : null}
      {questions.map((question, i) => (
        <div key={question.key} className={styles.item} role="group" aria-label={`Question ${i + 1}`}>
          <p className={styles.itemHead}>Question {i + 1}</p>
          <div className={`${styles.cols} ${styles.cols13}`}>
            <TextField
              label="Question id"
              value={question.id}
              onChange={(id) => change(question.key, { id })}
              tidy={tidyQuestionId}
              hint="A short name, like who."
            />
            <TextField label="Prompt" value={question.prompt} onChange={(prompt) => change(question.key, { prompt })} />
          </div>
          <p className="label" id={`${question.key}-options`}>
            Options
          </p>
          <div role="group" aria-labelledby={`${question.key}-options`}>
            {question.options.map((option, n) => (
              <div key={option.key} className={styles.optionRow}>
                <input
                  type="text"
                  className={`input ${styles.optionInput}`}
                  autoComplete="off"
                  aria-label={`Option ${n + 1}`}
                  value={option.text}
                  onChange={(event) =>
                    change(question.key, {
                      options: question.options.map((other) =>
                        other.key === option.key ? { ...other, text: event.target.value } : other,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className={`btn ${styles.optionRemove}`}
                  aria-label={`Remove option ${n + 1}`}
                  onClick={() =>
                    change(question.key, {
                      options: question.options.filter((other) => other.key !== option.key),
                      answerKey: question.answerKey === option.key ? "" : question.answerKey,
                    })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <div className={`btn-row ${styles.itemTools}`}>
            <button
              type="button"
              className="btn"
              onClick={() =>
                change(question.key, { options: [...question.options, { key: keyMaker(newSeed())(), text: "" }] })
              }
            >
              Add an option
            </button>
            <ConfirmButton
              label="Remove question"
              question={`Remove question ${i + 1}?`}
              confirmLabel="Remove it"
              onConfirm={() => set(questions.filter((other) => other.key !== question.key))}
            />
          </div>
        </div>
      ))}
      <div className={styles.listEnd}>
        <button type="button" className="btn" onClick={add}>
          Add a question
        </button>
      </div>
    </section>
  );
}
