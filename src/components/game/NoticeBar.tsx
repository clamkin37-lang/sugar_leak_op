"use client";

import { useRef } from "react";
import { useGame } from "./GameProvider";
import styles from "./NoticeBar.module.css";

/**
 * The latest feedback line: what a search found, whether a guess was right, what it cost.
 * The live region is always on the page, so screen readers hear each new line.
 * It takes up no room while there is nothing to say.
 */
export function NoticeBar() {
  const { notice, dismissNotice } = useGame();
  const regionRef = useRef<HTMLDivElement>(null);
  const tone = notice?.kind === "good" ? " notice-good" : notice?.kind === "bad" ? " notice-bad" : "";

  function dismiss() {
    dismissNotice();
    // The button goes away with the notice. Focus stays at this spot, so the next Tab carries on from here.
    regionRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className={styles.region} ref={regionRef} tabIndex={-1}>
      <div className={notice ? `notice${tone} ${styles.bar}` : undefined}>
        <p className={styles.text} role="status" aria-live="polite">
          {/* The key swaps the node, so the same words twice in a row are still announced. */}
          {notice ? <span key={notice.id}>{notice.text}</span> : null}
        </p>
        {notice ? (
          <button type="button" className={`btn-link ${styles.dismiss}`} onClick={dismiss}>
            Dismiss
          </button>
        ) : null}
      </div>
    </div>
  );
}
