"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { toPlainText } from "@/lib/engine/markup";
import type { Claim, Inline, Rich, Segment } from "@/lib/engine/types";
import { useGame } from "./GameProvider";
import { DroppableBar } from "./RedactionDnd";
import fx from "./evidence-effects.module.css";
import styles from "./RichText.module.css";

/**
 * Renders one parsed text field inline: plain text, clue tokens, claims,
 * redactions and glitch tags. Line breaks in the text are kept.
 *
 * The file id and title travel with a picked claim, so the compare panel can say
 * where each statement came from.
 */
export function RichText({ value, fileId, fileTitle }: { value: Rich; fileId: string; fileTitle: string }) {
  return (
    <span className={styles.rich}>
      {tiePunctuation(value, true).map((item, index) =>
        item.piece.k === "claim" ? (
          <ClaimPiece key={index} claim={item.piece} fileId={fileId} fileTitle={fileTitle} />
        ) : (
          <Tied key={index} piece={item.piece} lead={item.lead} trail={item.trail} live />
        ),
      )}
    </span>
  );
}

/** Filler that gives an empty redaction bar the height and baseline of a line of text. */
const BAR_FILL = "\u00a0";

/** Opening marks at the end of the text before a token, like the bracket in "(Chef Mint". */
const OPENING_MARKS = /[(\[{"'\u2018\u201C#$]+$/;
/** Closing marks at the start of the text after a token, like the full stop in "Chef Mint." */
const CLOSING_MARKS = /^(?:['\u2019]s\b)?[.,;:!?)\]}"'\u2019\u201D\u2026%\/-]*/;

type Placed<T extends Segment> = { piece: T; lead: string; trail: string };

/**
 * A token button or a redaction bar is a small box in the line, and a browser
 * may wrap the line on either side of a box. That can strand the full stop
 * after a name at the start of the next line. This pass takes the punctuation
 * that touches a box out of the text around it, so the two can be kept on one
 * line. Nothing is added or dropped, and the input is not changed.
 */
function tiePunctuation<T extends Segment>(pieces: T[], live: boolean): Placed<T | Inline>[] {
  const placed: Placed<T | Inline>[] = pieces.map((piece) => ({ piece, lead: "", trail: "" }));
  placed.forEach((item, index) => {
    if (!isBox(item.piece, live)) return;
    const before = index > 0 ? placed[index - 1] : undefined;
    const after = index + 1 < placed.length ? placed[index + 1] : undefined;
    if (before && before.piece.k === "text") {
      const marks = OPENING_MARKS.exec(before.piece.v)?.[0] ?? "";
      if (marks !== "") {
        item.lead = marks;
        before.piece = { k: "text", v: before.piece.v.slice(0, -marks.length) };
      }
    }
    if (after && after.piece.k === "text") {
      const marks = CLOSING_MARKS.exec(after.piece.v)?.[0] ?? "";
      if (marks !== "") {
        item.trail = marks;
        after.piece = { k: "text", v: after.piece.v.slice(marks.length) };
      }
    }
  });
  return placed;
}

/** True for the pieces that are laid out as a box: a live token button and an unfilled redaction bar. */
function isBox(piece: Segment, live: boolean): boolean {
  if (piece.k === "token") return live;
  return piece.k === "redaction" && piece.v === undefined;
}

/** One inline piece, kept on the same line as any punctuation that touches it. */
function Tied({ piece, lead, trail, live }: { piece: Inline; lead: string; trail: string; live: boolean }) {
  const node = <InlinePiece piece={piece} live={live} />;
  if (lead === "" && trail === "") return node;
  return (
    <span className={styles.tied}>
      {lead}
      {node}
      {trail}
    </span>
  );
}

function ClaimPiece({ claim, fileId, fileTitle }: { claim: Claim; fileId: string; fileTitle: string }) {
  const { run, flagMode, picks, pickClaim } = useGame();
  // True after a tap on a statement that is already picked. The tap is turned down and costs nothing.
  const [refused, setRefused] = useState(false);
  const flagged = run?.contradictions.some((pair) => pair.includes(claim.id)) ?? false;
  const flaggedNote = flagged ? <span className={styles.flagged}> (contradiction found)</span> : null;

  // While comparing, the whole statement is one outlined button. Nothing inside it may be a button too.
  if (flagMode && !run?.solved) {
    const picked = picks.some((pick) => pick.id === claim.id);
    return (
      <>
        <button
          type="button"
          className={picked ? `${styles.claimButton} ${styles.claimPicked}` : styles.claimButton}
          aria-pressed={picked}
          onClick={() => {
            setRefused(picked);
            if (!picked) pickClaim({ id: claim.id, fileId, fileTitle, text: toPlainText(claim.c) });
          }}
        >
          {tiePunctuation(claim.c, false).map((item, index) => (
            <Tied key={index} piece={item.piece} lead={item.lead} trail={item.trail} live={false} />
          ))}
          {flaggedNote}
          {picked ? (
            <span className={styles.pickedTag}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                <path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.5" />
              </svg>
              Picked
            </span>
          ) : null}
        </button>
        {picked && refused ? (
          <span className={styles.refused} role="status">
            {" "}
            Already picked. Choose a different statement. No time lost.
          </span>
        ) : null}
      </>
    );
  }

  // Outside comparison a statement reads as plain text. Only clues to save are underlined.
  return (
    <>
      {tiePunctuation(claim.c, true).map((item, index) => (
        <Tied key={index} piece={item.piece} lead={item.lead} trail={item.trail} live />
      ))}
      {flaggedNote}
    </>
  );
}

/** One inline piece. `live` is false inside a claim button, where nothing may be clickable on its own. */
function InlinePiece({ piece, live }: { piece: Inline; live: boolean }): ReactNode {
  switch (piece.k) {
    case "text":
      return piece.v;
    case "token":
      return live ? <Token value={piece.v} /> : <span className={inkClass(piece.v)}>{piece.v}</span>;
    case "redaction":
      return <Redaction id={piece.id} value={piece.v} live={live} />;
    case "glitch":
      return <span className={fx.glitch}>[{piece.v}]</span>;
  }
}

/** A short token, like a time, a batch code or a person's name, is never split over two lines. */
const KEEP_WHOLE_UP_TO = 20;

function inkClass(token: string): string {
  return token.length <= KEEP_WHOLE_UP_TO ? `${styles.tokenInk} ${styles.whole}` : styles.tokenInk;
}

function Token({ value }: { value: string }) {
  const { tray, addToken } = useGame();
  const collected = tray.includes(value);
  return (
    <button
      type="button"
      className={collected ? `${styles.token} ${styles.collected}` : styles.token}
      aria-label={collected ? `${value} is already in the evidence tray` : `Add ${value} to evidence tray`}
      onClick={() => addToken(value)}
    >
      <span className={inkClass(value)}>{value}</span>
    </button>
  );
}

function Redaction({ id, value, live }: { id: string; value?: string; live: boolean }) {
  const { run, pendingRedaction, chooseRedaction } = useGame();

  if (value !== undefined) {
    // The evidence tray sends focus back here after a correct pick, so it can be focused from code.
    return (
      <span
        className={styles.revealed}
        title="Redaction lifted"
        data-redaction={live ? id : undefined}
        tabIndex={live ? -1 : undefined}
      >
        {value}
        <span className="visually-hidden"> (redaction lifted)</span>
      </span>
    );
  }

  // A solved case takes no more guesses, so its leftover bars are not buttons.
  if (!live || run?.solved) {
    return (
      <span className={styles.barInk} role="img" aria-label="Redacted text">
        {BAR_FILL}
      </span>
    );
  }

  const bar = (
    <button
      type="button"
      className={pendingRedaction === id ? `${styles.bar} ${styles.barPending}` : styles.bar}
      aria-label="Redacted text. Choose a token to fill it."
      data-redaction={id}
      onClick={() => chooseRedaction(id)}
    >
      <span className={styles.barInk}>{BAR_FILL}</span>
    </button>
  );
  // The wrapper makes the bar a place to drop a token dragged from the evidence tray.
  // The button itself is unchanged, so tapping it and picking a token works as before.
  return <DroppableBar redactionId={id}>{bar}</DroppableBar>;
}
