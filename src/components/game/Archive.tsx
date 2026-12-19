"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { groupFiles } from "@/lib/client/files";
import type { PublicFile } from "@/lib/engine/types";
import { Accusation } from "./Accusation";
import { EvidenceTray } from "./EvidenceTray";
import { FileList } from "./FileList";
import { FileViewer } from "./FileViewer";
import { FlagPanel } from "./FlagPanel";
import { useGame } from "./GameProvider";
import { Hints } from "./Hints";
import { MeltNotice } from "./MeltNotice";
import { NotesBoard } from "./NotesBoard";
import { NoticeBar } from "./NoticeBar";
import { Result } from "./Result";
import { SearchBox } from "./SearchBox";
import { SolutionView } from "./SolutionView";
import { StatusBar } from "./StatusBar";
import styles from "./Archive.module.css";

/** Must match the breakpoint in Archive.module.css. */
const DESKTOP = "(min-width: 900px)";

function subscribeToDesktop(onChange: () => void): () => void {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * True on the two-column layout. The stylesheet draws both layouts. This is
 * only for the few places where they behave differently.
 */
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

/**
 * True once the clock has run out on an unsolved run. It waits on one timer
 * for that moment, so the archive is not redrawn on every tick the way the
 * countdown is. The sum is the same one useClock uses in GameProvider.
 */
function useMelted(): boolean {
  const { run, clockOffsetMs } = useGame();
  const [now, setNow] = useState(() => Date.now());
  // This device's time at which the clock reaches zero. Null when no clock is running.
  const meltsAt =
    run && !run.solved && !run.melted ? run.startedAt + (run.limitSec - run.penaltySec) * 1000 - clockOffsetMs : null;

  useEffect(() => {
    if (meltsAt === null) return;
    const timer = window.setTimeout(() => setNow(Math.max(Date.now(), meltsAt)), Math.max(0, meltsAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [meltsAt]);

  if (!run || run.solved) return false;
  return run.melted || (meltsAt !== null && now >= meltsAt);
}

/** One side of the comparison: a record picker and the record it picks. */
function FilePane({
  label,
  emptyText,
  files,
  fileId,
  onChoose,
}: {
  label: string;
  emptyText: string;
  files: PublicFile[];
  fileId: string | null;
  onChoose: (fileId: string | null) => void;
}) {
  const selectId = useId();
  const file = files.find((entry) => entry.id === fileId) ?? null;

  return (
    <div className={styles.pane}>
      <div className="field">
        <label htmlFor={selectId}>{label}</label>
        <select
          id={selectId}
          className="select"
          value={file ? file.id : ""}
          onChange={(event) => onChoose(event.target.value === "" ? null : event.target.value)}
        >
          <option value="">Choose a record</option>
          {groupFiles(files).map((group) => (
            <optgroup key={group.type} label={group.label}>
              {group.files.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {file ? <FileViewer key={file.id} file={file} /> : <p className="muted">{emptyText}</p>}
    </div>
  );
}

/**
 * The play screen. It places every part of the game: the status bar and the
 * feedback line pinned to the top, the search box, the file list, the evidence
 * tray, the reading area, and the accusation, hints and solution under it.
 * The notes board comes last, across the full width.
 *
 * Wide screens get two columns. A phone gets one column, where the file list
 * and the open file take turns in the same spot.
 */
export function Archive() {
  const {
    game,
    run,
    tier,
    tray,
    openFileId,
    compareFileId,
    flagMode,
    picks,
    pendingRedaction,
    solution,
    openFile,
    openCompareFile,
    chooseRedaction,
    setFlagMode,
  } = useGame();
  const isDesktop = useIsDesktop();
  const melted = useMelted();
  const [trayOpen, setTrayOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef<HTMLDivElement>(null);
  const readingRef = useRef<HTMLElement>(null);
  const flagRef = useRef<HTMLDivElement>(null);
  const accusationRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDetailsElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);
  const hintsRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLDivElement>(null);

  const files = game?.files ?? [];
  const firstFileId = groupFiles(files)[0]?.files[0]?.id ?? null;
  const openedFile = files.find((file) => file.id === openFileId) ?? null;
  const canAccuse = run !== null && run.canAccuse && !run.solved;
  const pickedPair = picks.length === 2 ? `${picks[0].id} ${picks[1].id}` : "";

  // The pinned strip changes height: the status bar wraps on a phone and the feedback line comes and goes.
  // Stylesheets read both heights from these variables to keep anything scrolled into view clear of the strip.
  // Other components use --status-height too, so keep that name.
  useEffect(() => {
    const root = rootRef.current;
    const strip = stripRef.current;
    if (!root || !strip || typeof ResizeObserver === "undefined") return;
    // Most browsers hold the text still when something above it changes height. Safari may not.
    const holdsStill = typeof CSS !== "undefined" && CSS.supports("overflow-anchor", "auto");
    let lastHeight = strip.getBoundingClientRect().height;
    const measure = () => {
      const bar = strip.firstElementChild ?? strip;
      const box = strip.getBoundingClientRect();
      root.style.setProperty("--status-height", `${Math.ceil(box.height)}px`);
      root.style.setProperty("--bar-height", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
      // While the strip is pinned, its real place is above the window. A feedback line that comes or
      // goes there would push the whole page under the reader, so scroll by the same amount instead.
      const grew = box.height - lastHeight;
      lastHeight = box.height;
      if (!holdsStill && grew !== 0 && box.top <= 0) window.scrollBy(0, grew);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, []);

  // Two columns have room for a file from the start, so the first one opens by itself. Once.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current) return;
    autoOpened.current = true;
    if (isDesktop && openFileId === null && firstFileId !== null) openFile(firstFileId);
  }, [isDesktop, openFileId, firstFileId, openFile]);

  // A newly opened file has to end up on screen. On a phone the list and the open file take
  // turns in one spot. When they swap, bring that spot into view and send focus there,
  // because the control that was pressed is gone.
  const lastOpenFileId = useRef(openFileId);
  useEffect(() => {
    if (lastOpenFileId.current === openFileId) return;
    lastOpenFileId.current = openFileId;
    if (isDesktop) {
      // The file list can be longer than the window. A file opened from far down the list
      // starts above what is on screen, so bring the top of the reading area back into view.
      const reading = readingRef.current;
      if (openFileId === null || !reading) return;
      const clear = stripRef.current?.getBoundingClientRect().bottom ?? 0;
      if (reading.getBoundingClientRect().top < clear) reading.scrollIntoView({ block: "start" });
      return;
    }
    if (flagMode) return;
    const spot = openFileId !== null ? readingRef.current : filesRef.current;
    if (!spot) return;
    const focusTarget = openFileId !== null ? spot : spot.querySelector<HTMLElement>("h2");
    focusTarget?.focus({ preventScroll: true });
    const stripBottom = stripRef.current?.getBoundingClientRect().bottom ?? 0;
    const { top } = spot.getBoundingClientRect();
    if (top < stripBottom || top > window.innerHeight / 2) spot.scrollIntoView({ block: "start" });
  }, [openFileId, isDesktop, flagMode]);

  // Turning comparison on, or holding a full pair, makes the compare panel the next thing to look at.
  const lastFlagMode = useRef(flagMode);
  useEffect(() => {
    const wasOn = lastFlagMode.current;
    lastFlagMode.current = flagMode;
    if (flagMode && !wasOn) flagRef.current?.scrollIntoView({ block: "nearest" });
  }, [flagMode]);
  useEffect(() => {
    if (pickedPair !== "") flagRef.current?.scrollIntoView({ block: "nearest" });
  }, [pickedPair]);

  // On a phone the tray docks at the bottom of the window while a black bar waits for a token.
  // If the bar that was tapped sits where the tray now is, move the page so the bar shows above it.
  useEffect(() => {
    const tray = trayRef.current;
    if (pendingRedaction === null || isDesktop || !tray) return;
    const trayTop = tray.getBoundingClientRect().top;
    for (const bar of document.querySelectorAll<HTMLElement>("[data-redaction]")) {
      if (bar.dataset.redaction !== pendingRedaction) continue;
      const box = bar.getBoundingClientRect();
      // Skip a copy that is not shown, or that is off screen in the other pane.
      if (box.height === 0 || box.bottom < 0 || box.top > window.innerHeight) continue;
      if (box.bottom + 12 > trayTop) window.scrollBy(0, box.bottom + 12 - trayTop);
      return;
    }
  }, [pendingRedaction, isDesktop]);

  // The last required contradiction opens the report further down the page. Go to it, but not
  // while comparison is on: the compare panel says what was found first and offers "Open the report".
  // Leaving comparison, by that button or any other way, is when the page moves.
  const lastCanAccuse = useRef(canAccuse);
  const reportWaiting = useRef(false);
  useEffect(() => {
    const could = lastCanAccuse.current;
    lastCanAccuse.current = canAccuse;
    if (canAccuse && !could) reportWaiting.current = true;
    if (!canAccuse) reportWaiting.current = false;
    const section = accusationRef.current;
    if (!reportWaiting.current || flagMode || !section) return;
    reportWaiting.current = false;
    if (!section.contains(document.activeElement)) section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
  }, [canAccuse, flagMode]);

  if (!game || !run) return null;

  // On a phone the tray is folded away until asked for. A bar waiting for a token opens it.
  const choosing = pendingRedaction !== null;
  const trayShown = isDesktop || trayOpen || choosing;
  const tokens = tray.length === 1 ? "1 clue" : `${tray.length} clues`;
  const view = flagMode ? styles.viewFlag : openedFile ? styles.viewFile : styles.viewList;
  const hasVerdict = !run.solved || solution !== null;

  /**
   * The row of jump buttons at the bottom of a phone screen. The notes, hints and report sit
   * under a long record there, so each one is a tap away. Nothing here costs time.
   */
  function jump(to: "archive" | "notes" | "compare" | "hints" | "report") {
    const show = (spot: HTMLElement | null) => spot?.scrollIntoView({ block: "start" });
    if (to === "archive") {
      // In comparison the two record menus stand in for the list. Otherwise go back to the list,
      // and the effect above brings it into view and moves focus to its heading.
      if (flagMode) show(panesRef.current);
      else if (openFileId !== null) openFile(null);
      else show(filesRef.current);
    } else if (to === "compare") {
      // Turning comparison on brings its panel into view by itself.
      if (flagMode) show(flagRef.current);
      else setFlagMode(true);
    } else if (to === "notes") {
      show(notesRef.current);
    } else if (to === "hints") {
      show(hintsRef.current);
    } else {
      show(accusationRef.current);
    }
  }

  return (
    <div className={styles.archive} ref={rootRef}>
      <nav aria-label="Breadcrumb">
        <ol className="breadcrumb">
          <li>
            <Link href="/" className={styles.crumb}>
              Today&apos;s cases
            </Link>
          </li>
          {tier ? <li aria-current="page">{tier.label}</li> : null}
        </ol>
      </nav>
      <h1 className={styles.title} tabIndex={-1}>
        {game.title}
      </h1>

      <div className={styles.strip} ref={stripRef}>
        <StatusBar />
        <NoticeBar />
      </div>

      {run.solved ? (
        <div className={styles.result}>
          <Result />
        </div>
      ) : melted ? (
        <MeltNotice />
      ) : null}

      <div className={`${styles.layout} ${view}`}>
        <div className={styles.side}>
          <div className={styles.search}>
            <SearchBox />
          </div>

          <div className={styles.files} ref={filesRef}>
            <FileList />
          </div>

          <details
            ref={trayRef}
            className={choosing ? `${styles.tray} ${styles.trayChoosing}` : styles.tray}
            open={trayShown}
            onToggle={(event) => {
              // Only the player's own taps count. Opening for a waiting bar is not remembered.
              if (!isDesktop && !choosing) setTrayOpen(event.currentTarget.open);
            }}
          >
            <summary
              className={styles.traySummary}
              onClick={(event) => {
                if (!choosing) return;
                // Folding the tray away while a bar waits for a token calls the choice off.
                event.preventDefault();
                chooseRedaction(null);
                setTrayOpen(false);
              }}
            >
              {trayShown ? "Hide evidence tray" : `Show evidence tray (${tokens})`}
            </summary>
            <EvidenceTray />
          </details>
        </div>

        <div className={styles.main}>
          <section className={styles.reading} ref={readingRef} tabIndex={-1} aria-label="Reading area">
            {flagMode ? (
              <>
                <div ref={flagRef}>
                  <FlagPanel />
                </div>
                <p className={styles.cue}>
                  <span className={styles.cueSample} aria-hidden="true" />
                  Outlined sentences can be compared.
                </p>
                <div className={styles.panes} ref={panesRef}>
                  <FilePane
                    label="First record"
                    emptyText="Choose the first record to read."
                    files={files}
                    fileId={openFileId}
                    onChoose={openFile}
                  />
                  <FilePane
                    label="Second record"
                    emptyText="Choose a second record to set beside the first. It can be the same record."
                    files={files}
                    fileId={compareFileId}
                    onChoose={openCompareFile}
                  />
                </div>
              </>
            ) : openedFile ? (
              <>
                <p className={styles.back}>
                  <button type="button" className={`btn-link ${styles.backLink}`} onClick={() => openFile(null)}>
                    Back to the archive
                  </button>
                </p>
                <FileViewer key={openedFile.id} file={openedFile} />
                <p className={`${styles.back} ${styles.backAfter}`}>
                  <button type="button" className={`btn-link ${styles.backLink}`} onClick={() => openFile(null)}>
                    Back to the archive
                  </button>
                </p>
              </>
            ) : (
              <p className={styles.empty}>Choose a record from the archive.</p>
            )}
          </section>

          {/* A solved case has nothing here until the solution is revealed, so the rule above it is left out too. */}
          {hasVerdict ? (
            <div className={styles.verdict}>
              <div className={styles.accusation} ref={accusationRef} tabIndex={-1}>
                <Accusation />
              </div>
              <div ref={hintsRef}>
                <Hints />
              </div>
              <SolutionView />
            </div>
          ) : null}
        </div>
      </div>

      {/* The notes board comes last and keeps to itself. Nothing pinned there changes the case. */}
      <div className={styles.notes} ref={notesRef}>
        <NotesBoard />
      </div>

      {/* Phones only (the stylesheet hides it on two columns). It steps aside while the tray is docked for a black bar. */}
      {run.solved || choosing ? null : (
        <nav className={styles.dock} aria-label="Jump to">
          <button type="button" className={`btn ${styles.jump}`} onClick={() => jump("archive")}>
            Archive
          </button>
          <button type="button" className={`btn ${styles.jump}`} onClick={() => jump("notes")}>
            Notes
          </button>
          <button type="button" className={`btn ${styles.jump}`} onClick={() => jump("compare")}>
            Compare
          </button>
          <button type="button" className={`btn ${styles.jump}`} onClick={() => jump("hints")}>
            Hints
          </button>
          <button type="button" className={`btn ${styles.jump}`} onClick={() => jump("report")}>
            Report
          </button>
        </nav>
      )}
    </div>
  );
}
