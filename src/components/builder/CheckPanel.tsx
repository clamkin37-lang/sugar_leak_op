"use client";

import styles from "./CaseBuilder.module.css";
import type { CheckResult } from "./check";

/** The live check: what must be fixed, what is worth a look, or a clear all-clear. */

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function summary(check: CheckResult): string {
  if (check.crashed) return "The check could not run.";
  if (check.errors.length === 0 && check.warnings.length === 0) return "No problems found.";
  if (check.errors.length === 0) return `No errors. ${count(check.warnings.length, "warning")}.`;
  const warnings = check.warnings.length === 0 ? "" : ` ${count(check.warnings.length, "warning")}.`;
  return `${count(check.errors.length, "error")} to fix.${warnings}`;
}

export function CheckPanel({ check, stale }: { check: CheckResult | null; stale: boolean }) {
  return (
    <section aria-labelledby="builder-check" aria-busy={stale} data-check={stale ? "checking" : "ready"}>
      <h2 id="builder-check">Check</h2>
      <p className="visually-hidden" role="status">
        {check === null ? "" : `Check: ${summary(check)}`}
      </p>
      {check === null ? (
        <p className="muted">Checking the draft.</p>
      ) : check.crashed ? (
        <div className="notice notice-bad">
          <p>
            The check could not read this draft, so nothing can be said about it yet. Download the JSON and send it to
            the team.
          </p>
        </div>
      ) : (
        <>
          <p className="muted small">The same check the game runs. It updates as you type.</p>
          {check.errors.length > 0 ? (
            <div className="notice notice-bad" data-check-list="errors">
              <p>
                <strong>{count(check.errors.length, "error")}.</strong>{" "}
                {check.errors.length === 1 ? "It must be fixed." : "Each one must be fixed."}
              </p>
              <ul className={styles.checkList}>
                {check.errors.map((message, i) => (
                  <li key={`${i}-${message}`}>{message}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="notice notice-good" data-check-list="clear">
              <p>{check.warnings.length === 0 ? "No problems found." : "No errors found."}</p>
            </div>
          )}
          {check.warnings.length > 0 ? (
            <div className="notice" data-check-list="warnings">
              <p>
                <strong>{count(check.warnings.length, "warning")}.</strong> Worth a look. The case works without fixing{" "}
                {check.warnings.length === 1 ? "it" : "them"}.
              </p>
              <ul className={styles.checkList}>
                {check.warnings.map((message, i) => (
                  <li key={`${i}-${message}`}>{message}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
