"use client";

import { useId, type Dispatch } from "react";
import styles from "./CaseBuilder.module.css";
import {
  firstWords,
  keyMaker,
  newSeed,
  type ClaimRef,
  type DraftPair,
  type DraftQuestion,
  type MarkupIndex,
} from "./draft";
import { CheckField, TextField } from "./Fields";
import type { Action } from "./reducer";

/**
 * The "Solution" section: which claims contradict each other, what each
 * redaction hides, and the right answer to each accusation question.
 */

function ClaimSelect({
  label,
  value,
  claims,
  onChange,
}: {
  label: string;
  value: string;
  claims: ClaimRef[];
  onChange: (id: string) => void;
}) {
  const id = useId();
  const missing = value !== "" && !claims.some((claim) => claim.id === value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose a claim</option>
        {missing ? <option value={value}>{value} (not found in any file)</option> : null}
        {claims.map((claim) => (
          <option key={claim.id} value={claim.id}>
            {claim.id} ({claim.fileId === "" ? "file with no id" : claim.fileId}): {firstWords(claim.text)}
          </option>
        ))}
      </select>
    </div>
  );
}

function AnswerSelect({
  question,
  position,
  onChange,
}: {
  question: DraftQuestion;
  position: number;
  onChange: (answerKey: string) => void;
}) {
  const id = useId();
  const options = question.options.filter((option) => option.text.trim() !== "");
  const prompt = question.prompt.trim();
  return (
    <div className="field">
      <label htmlFor={id}>{prompt === "" ? `Question ${position}` : prompt}</label>
      <select
        id={id}
        className="select"
        value={options.some((option) => option.key === question.answerKey) ? question.answerKey : ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Choose the right answer</option>
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.text}
          </option>
        ))}
      </select>
    </div>
  );
}

type SolutionProps = {
  pairs: DraftPair[];
  questions: DraftQuestion[];
  redactionAnswers: Record<string, string>;
  explanation: string;
  closing: string;
  index: MarkupIndex;
  dispatch: Dispatch<Action>;
};

export function SolutionSection({
  pairs,
  questions,
  redactionAnswers,
  explanation,
  closing,
  index,
  dispatch,
}: SolutionProps) {
  const setPairs = (next: DraftPair[]) => dispatch({ type: "set", patch: { pairs: next } });
  const changePair = (key: string, changes: Partial<DraftPair>) =>
    setPairs(pairs.map((pair) => (pair.key === key ? { ...pair, ...changes } : pair)));
  const setAnswer = (key: string, answerKey: string) =>
    dispatch({
      type: "set",
      patch: { questions: questions.map((question) => (question.key === key ? { ...question, answerKey } : question)) },
    });

  return (
    <section aria-labelledby="builder-solution">
      <h2 id="builder-solution">Solution</h2>
      <p>The answer key. Players only see it once the case is solved or has melted.</p>

      <h3>Contradictions</h3>
      <p>
        Pick two claims that cannot both be true. Every claim marked in the files is listed. The accusation opens once
        all the required ones are flagged.
      </p>
      {index.claims.length < 2 ? (
        <p className="muted">
          There {index.claims.length === 1 ? "is 1 claim" : "are no claims"} in the files so far. Mark at least two
          statements with the Claim button.
        </p>
      ) : null}
      {pairs.map((pair, i) => (
        <div key={pair.key} className={styles.item} role="group" aria-label={`Contradiction ${i + 1}`}>
          <p className={styles.itemHead}>Contradiction {i + 1}</p>
          <ClaimSelect
            label="First claim"
            value={pair.a}
            claims={index.claims}
            onChange={(a) => changePair(pair.key, { a })}
          />
          <ClaimSelect
            label="Second claim"
            value={pair.b}
            claims={index.claims}
            onChange={(b) => changePair(pair.key, { b })}
          />
          <CheckField
            label="Required before the accusation opens"
            checked={pair.required}
            onChange={(required) => changePair(pair.key, { required })}
          />
          <TextField
            label="Note (optional)"
            value={pair.note}
            onChange={(note) => changePair(pair.key, { note })}
            hint="One line on why they clash. Shown when the solution is revealed."
          />
          <div className={`btn-row ${styles.itemTools}`}>
            <button
              type="button"
              className="btn"
              onClick={() => setPairs(pairs.filter((other) => other.key !== pair.key))}
            >
              Remove contradiction
            </button>
          </div>
        </div>
      ))}
      <div className={styles.listEnd}>
        <button
          type="button"
          className="btn"
          onClick={() =>
            setPairs([...pairs, { key: keyMaker(newSeed())(), a: "", b: "", required: true, note: "" }])
          }
        >
          Add a contradiction
        </button>
      </div>

      <h3>Redaction answers</h3>
      <p>
        One row for each redaction in the files. List the accepted answers, separated with commas. The first one is the
        text that gets revealed, and at least one must be a token somewhere in the case.
      </p>
      {index.redactions.length === 0 ? (
        <p className="muted">No redactions in the files so far. Select some words and press the Redaction button.</p>
      ) : null}
      {index.redactions.map((redaction) => (
        <TextField
          key={redaction.id}
          label={`Answers for ${redaction.id}`}
          value={Object.hasOwn(redactionAnswers, redaction.id) ? redactionAnswers[redaction.id] : ""}
          onChange={(text) => dispatch({ type: "redactionAnswer", id: redaction.id, text })}
          hint={`Blacked out in ${redaction.fileIds.map((fileId) => (fileId === "" ? "a file with no id" : fileId)).join(", ")}.`}
        />
      ))}

      <h3>Accusation answers</h3>
      {questions.length === 0 ? (
        <p className="muted">No questions yet. Add one in the Accusation section first.</p>
      ) : (
        <div className={`${styles.cols} ${styles.cols2}`}>
          {questions.map((question, i) => (
            <AnswerSelect
              key={question.key}
              question={question}
              position={i + 1}
              onChange={(answerKey) => setAnswer(question.key, answerKey)}
            />
          ))}
        </div>
      )}

      <h3>After the case</h3>
      <TextField
        label="Explanation (optional)"
        rows={4}
        value={explanation}
        onChange={(value) => dispatch({ type: "set", patch: { explanation: value } })}
        hint="What really happened, in a few sentences. Shown with the solution."
      />
      <TextField
        label="Closing line (optional)"
        value={closing}
        onChange={(value) => dispatch({ type: "set", patch: { closing: value } })}
        hint="One line players see after they solve the case."
      />
    </section>
  );
}
