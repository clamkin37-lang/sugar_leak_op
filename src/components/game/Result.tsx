"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { clock } from "@/lib/client/files";
import { storage } from "@/lib/client/storage";
import { useGame } from "./GameProvider";
import styles from "./Result.module.css";

/** Gives a heading focus, and scrolls it to the top of the window when it is hidden or far down the page. */
function bringIntoView(heading: HTMLElement): void {
  heading.focus({ preventScroll: true });
  // The scroll margin in the stylesheet is the room the pinned status strip takes.
  const clear = Number.parseFloat(window.getComputedStyle(heading).scrollMarginTop) || 0;
  const { top } = heading.getBoundingClientRect();
  if (top < clear || top > window.innerHeight / 2) heading.scrollIntoView({ block: "start" });
}

/**
 * Copies text with the clipboard API. Browsers without it (or pages not on
 * https) get the older way: a hidden text box, selected and copied.
 */
async function copyText(text: string, button: HTMLElement): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Blocked or unsupported. Fall through to the older way.
  }
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.tabIndex = -1;
  box.className = "visually-hidden";
  box.setAttribute("aria-hidden", "true");
  // Next to the button, so selecting it cannot scroll the page.
  (button.parentElement ?? document.body).appendChild(box);
  try {
    box.focus({ preventScroll: true });
    box.select();
    box.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    box.remove();
    button.focus({ preventScroll: true });
  }
}

/** The nickname form that puts a ranked time on today's leaderboard. */
function PostTimeForm({ onPosted }: { onPosted: () => void }) {
  const { busy, submitScore } = useGame();
  const fieldId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // The saved nickname is read after mount, so the first render in the browser matches the server's.
  useEffect(() => {
    const input = inputRef.current;
    if (input && input.value === "") input.value = storage.getNickname();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    const message = await submitScore(inputRef.current?.value ?? "");
    if (message === null) onPosted();
    else setProblem(message);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor={fieldId}>Nickname</label>
        <input
          ref={inputRef}
          id={fieldId}
          name="nickname"
          type="text"
          className={`input ${styles.nickname}`}
          maxLength={16}
          autoComplete="nickname"
          spellCheck={false}
          aria-describedby={`${fieldId}-hint`}
          onInput={() => setProblem(null)}
        />
        <p id={`${fieldId}-hint`} className="hint-text">
          2 to 16 letters, numbers, spaces, _ or -. No login. Nothing personal is stored.
        </p>
      </div>
      {problem !== null ? (
        <p className="text-bad" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Post my time
        </button>
      </div>
    </form>
  );
}

/**
 * The solved screen: the closing line, the time, the text to share and,
 * for a ranked run, the way onto today's leaderboard.
 */
export function Result() {
  const { run, game, summary, solution, tier, leaderboardOn, scoreEntry, scorePosted, busy, clockOffsetMs, reveal } =
    useGame();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const postedRef = useRef<HTMLParagraphElement>(null);
  const copyTimer = useRef<number | null>(null);
  const greeted = useRef(false);
  const [copyNote, setCopyNote] = useState<"" | "copied" | "failed">("");
  const [justPosted, setJustPosted] = useState(false);

  const solvedAt = run?.solved ? run.solvedAt : null;
  const posted = scoreEntry !== null || scorePosted;

  // Right after the solve the accusation form is gone, so the result is brought into view and given focus.
  useEffect(() => {
    const heading = headingRef.current;
    if (solvedAt === null || greeted.current || !heading) return;
    greeted.current = true;
    // A solve from more than a few seconds ago came with the page load. Leave the reader where they are.
    if (Date.now() + clockOffsetMs - solvedAt > 5000) return;
    bringIntoView(heading);
  }, [solvedAt, clockOffsetMs]);

  // The form is replaced by the confirmation, so focus moves there instead of being dropped.
  useEffect(() => {
    if (justPosted && posted) postedRef.current?.focus();
  }, [justPosted, posted]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  if (!run || !game || !run.solved) return null;

  const closing = game.closing ?? summary?.closing;
  const finalMs = run.finalMs ?? summary?.finalMs ?? null;
  const ranked = run.ranked ?? summary?.ranked ?? !run.melted;
  const right = run.guesses.split("R").length - 1;
  const wrong = run.guesses.split("W").length - 1;
  const boardHref = `/leaderboard?tier=${encodeURIComponent(tier?.id ?? run.tier)}`;
  const onBoard = leaderboardOn && ranked && posted;

  async function copyResult(button: HTMLElement) {
    if (!summary) return;
    const copied = await copyText(summary.shareText, button);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = copied ? window.setTimeout(() => setCopyNote(""), 2000) : null;
    setCopyNote(copied ? "copied" : "failed");
  }

  return (
    <section className={styles.result} aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.heading}>
        Case solved
      </h2>
      {closing ? <p className={styles.closing}>{closing}</p> : null}

      <dl className="facts">
        {finalMs !== null ? (
          <>
            <dt>Time</dt>
            <dd>{clock(finalMs / 1000)}</dd>
          </>
        ) : null}
        <dt>Penalties</dt>
        <dd>{run.penaltySec > 0 ? clock(run.penaltySec) : "None"}</dd>
        <dt>Standing</dt>
        <dd>{ranked ? "Ranked" : "Solved after the melt, unranked"}</dd>
        <dt>Guesses</dt>
        <dd>
          {right} right, {wrong} wrong
        </dd>
      </dl>

      {summary ? (
        <>
          <h3>Share your result</h3>
          <p className={styles.share}>{summary.shareText}</p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={(event) => void copyResult(event.currentTarget)}>
              Copy result
            </button>
            <span role="status" aria-live="polite" className={copyNote === "failed" ? "text-bad" : undefined}>
              {copyNote === "copied"
                ? "Copied."
                : copyNote === "failed"
                  ? "Could not copy. Select the text above and copy it by hand."
                  : ""}
            </span>
          </div>
        </>
      ) : null}

      {leaderboardOn ? (
        <>
          <h3>Leaderboard</h3>
          {!ranked ? (
            <p>Melted runs do not go on the board.</p>
          ) : posted ? (
            <p ref={postedRef} tabIndex={-1}>
              Your time is on today&apos;s board.
              {scoreEntry ? ` Rank ${scoreEntry.rank}, ${scoreEntry.badge}.` : ""}{" "}
              <Link href={boardHref} className={styles.tap}>
                See the leaderboard
              </Link>
            </p>
          ) : (
            <PostTimeForm onPosted={() => setJustPosted(true)} />
          )}
        </>
      ) : null}

      <div className={`btn-row ${styles.next}`}>
        {solution === null ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void reveal()}>
            See the solution
          </button>
        ) : null}
        <Link href="/" className={styles.tap}>
          Today&apos;s cases
        </Link>
        {leaderboardOn && !onBoard ? (
          <Link href={boardHref} className={styles.tap}>
            Leaderboard
          </Link>
        ) : null}
      </div>
    </section>
  );
}
