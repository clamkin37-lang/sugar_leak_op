"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useClock, useGame } from "./GameProvider";

/** Where the reader was when the notice pulled them away: something on screen, how far down it sat, and focus. */
type Place = { anchor: Element; top: number; focused: HTMLElement | null };

/**
 * Tells the player the clock has run out. The run is unranked from here on,
 * but the files stay open and the solution can be revealed.
 */
export function MeltNotice() {
  const { run, solution, busy, reveal } = useGame();
  const { melted } = useClock();
  // "Keep investigating" puts the notice away for this page view only.
  const [dismissed, setDismissed] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<Place | null>(null);

  const showing = run !== null && !run.solved && melted && !dismissed;

  // The clock can run out while the reader is far down the page. The notice holds the only way
  // to the solution, so it is brought into view. A notice that is already in view is left alone.
  useEffect(() => {
    const notice = noticeRef.current;
    if (!showing || !notice) return;
    const clear = Number.parseFloat(window.getComputedStyle(notice).scrollMarginTop) || 0;
    const box = notice.getBoundingClientRect();
    if (box.top >= clear && box.bottom <= window.innerHeight) return;
    const anchor = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    const active = document.activeElement;
    if (anchor) {
      cameFrom.current = {
        anchor,
        top: anchor.getBoundingClientRect().top,
        focused: active instanceof HTMLElement && active !== document.body ? active : null,
      };
    }
    notice.focus({ preventScroll: true });
    notice.scrollIntoView({ block: "start" });
  }, [showing]);

  if (!run || run.solved || !melted) return null;

  function keepInvestigating() {
    const place = cameFrom.current;
    // The notice has shrunk to one line before the old spot is measured again.
    flushSync(() => setDismissed(true));
    if (!place || !place.anchor.isConnected) return;
    window.scrollBy(0, place.anchor.getBoundingClientRect().top - place.top);
    if (place.focused?.isConnected) place.focused.focus({ preventScroll: true });
  }

  // Put away or answered, the notice shrinks to one line. The way to the solution never leaves the page.
  if (dismissed || solution !== null) {
    return (
      <div className="notice notice-bad" ref={noticeRef} tabIndex={-1}>
        <div className="btn-row">
          <span>This run has melted and is unranked.</span>
          {solution === null ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void reveal()}>
              Reveal the solution
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="notice notice-bad" ref={noticeRef} tabIndex={-1}>
      {/* An alert, so screen readers say it the moment the clock runs out. */}
      <p role="alert">The case has melted. This run is unranked. You can keep investigating, or see the solution.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={keepInvestigating}>
          Keep investigating
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void reveal()}>
          Reveal the solution
        </button>
      </div>
    </div>
  );
}
