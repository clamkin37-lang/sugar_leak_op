"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { richTexts } from "@/lib/client/files";
import type { Inline, PublicFile } from "@/lib/engine/types";
import { useGame } from "./GameProvider";
import { DraggableToken } from "./RedactionDnd";
import styles from "./EvidenceTray.module.css";

/**
 * The clue tokens the player has collected. When a redaction bar is waiting
 * for an answer the tray turns into the chooser for it. A token in the list can
 * also be dragged onto a bar, which counts as the same guess.
 */
export function EvidenceTray() {
  const { game, run, tray, pendingRedaction, busy, removeToken, fillRedaction, chooseRedaction } = useGame();
  const headingId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const promptRef = useRef<HTMLDivElement>(null);
  /** The bar to hand focus back to once the chooser closes from inside the tray. */
  const returnTo = useRef<string | null>(null);
  /** Where in the list a token was removed, so focus can move to its neighbor. */
  const removedAt = useRef<number | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);

  const choosing = pendingRedaction !== null;
  const empty = tray.length === 0;
  // Dragging only makes sense while the case is open and a file the player holds still has a black bar.
  const files = game?.files;
  const anyBar = useMemo(() => hasBlackBar(files ?? []), [files]);
  const canDrag = run !== null && !run.solved && anyBar;

  // The bar the player tapped can be a long way from the tray, most of all on a phone.
  // Opening the chooser brings the tray into view and puts focus on its prompt.
  // Closing it from here sends the player back to the bar or to the text it revealed.
  useEffect(() => {
    if (pendingRedaction !== null) {
      rootRef.current?.scrollIntoView({ block: "nearest" });
      promptRef.current?.focus({ preventScroll: true });
      return;
    }
    const redactionId = returnTo.current;
    returnTo.current = null;
    if (redactionId !== null) focusRedaction(redactionId);
  }, [pendingRedaction]);

  // A guess that never reached the server (a dropped connection) leaves the chooser open
  // with its buttons freshly enabled. Focus goes back to the prompt instead of getting lost.
  useEffect(() => {
    if (busy || pendingRedaction === null || returnTo.current === null) return;
    returnTo.current = null;
    promptRef.current?.focus({ preventScroll: true });
  }, [busy, pendingRedaction]);

  // Removing a token deletes the button that had focus. Move focus to the next
  // Remove control, or to the heading when the tray is now empty.
  useEffect(() => {
    const index = removedAt.current;
    if (index === null) return;
    removedAt.current = null;
    const controls = rootRef.current?.querySelectorAll<HTMLButtonElement>("button[data-remove]");
    const next = controls && controls.length > 0 ? controls[Math.min(index, controls.length - 1)] : null;
    (next ?? headingRef.current)?.focus();
  }, [tray]);

  function pick(token: string) {
    if (pendingRedaction === null || busy) return;
    returnTo.current = pendingRedaction;
    void fillRedaction(pendingRedaction, token);
  }

  function cancel() {
    returnTo.current = pendingRedaction;
    chooseRedaction(null);
  }

  function remove(token: string, index: number) {
    removedAt.current = index;
    setRemoved(token);
    removeToken(token);
  }

  // Said once for screen readers. It clears itself if the token is collected again.
  const status = removed !== null && !tray.includes(removed) ? `Removed ${removed} from the evidence tray.` : "";

  return (
    <section ref={rootRef} className={styles.tray} aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1}>
        {`Evidence tray (${tray.length})`}
      </h2>

      {choosing ? (
        <>
          <div ref={promptRef} className={`notice ${styles.prompt}`} tabIndex={-1}>
            <p>
              {empty
                ? "Your tray is empty. Save a clue first: tap an underlined word in a record."
                : "Pick the clue that belongs under the bar. A wrong pick costs 0:15."}
            </p>
          </div>
          {empty ? null : (
            <ul className={styles.choices}>
              {tray.map((token) => (
                <li key={token}>
                  <button type="button" className="btn" disabled={busy} onClick={() => pick(token)}>
                    {token}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.cancelRow}>
            <button type="button" className={`btn-link ${styles.cancel}`} onClick={cancel}>
              Cancel
            </button>
          </p>
        </>
      ) : empty ? (
        <p className={styles.empty}>
          Nothing saved yet. Tap an underlined word in a record to save it here.
        </p>
      ) : (
        <ul className={styles.list}>
          {tray.map((token, index) => (
            <li key={token} className={styles.item}>
              <DraggableToken token={token} disabled={!canDrag}>
                <span className={styles.name}>{token}</span>
              </DraggableToken>
              <button
                type="button"
                className={`btn-link ${styles.remove}`}
                aria-label={`Remove ${token}`}
                data-remove=""
                onClick={() => remove(token, index)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {canDrag && !choosing && !empty ? (
        <p className={`hint-text ${styles.dragHint}`}>
          Drag a clue onto a black bar, or tap the bar and pick one. A wrong clue costs 0:15.
        </p>
      ) : null}

      <p className="visually-hidden" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}

const isBlackBar = (piece: Inline): boolean => piece.k === "redaction" && piece.v === undefined;

/** True when any file the player can open still has a redaction that is not filled in. */
function hasBlackBar(files: PublicFile[]): boolean {
  return files.some((file) =>
    richTexts(file).some((rich) =>
      rich.some((segment) => (segment.k === "claim" ? segment.c.some(isBlackBar) : isBlackBar(segment))),
    ),
  );
}

/**
 * Moves focus to a redaction in the open file: the bar itself after a wrong
 * pick or a cancel, the revealed text after a right one. RichText marks both
 * with a data-redaction attribute.
 */
function focusRedaction(redactionId: string): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-redaction]")) {
    if (element.dataset.redaction !== redactionId) continue;
    // Skip a copy that is in the page but not shown.
    if (element.getClientRects().length === 0) continue;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest" });
    return;
  }
}
