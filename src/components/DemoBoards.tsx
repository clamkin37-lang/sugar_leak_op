"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { clock } from "@/lib/client/files";
import type { LeaderboardEntry } from "@/lib/engine/types";
import styles from "./DemoBoards.module.css";

/**
 * Today's leaderboards for a screen the whole room can see: one table per tier,
 * all on show at once, read again every few seconds.
 *
 * Every row comes straight from /api/leaderboard. Nothing here is ever made up.
 */

const DEFAULT_REFRESH_MS = 7000;
/** Reading faster than this would only lean on the database. */
const MIN_REFRESH_MS = 2000;
const DEFAULT_LIMIT = 10;
/** A read that has not answered after this long stops holding up the next one. */
const GIVE_UP_MS = 20000;

/** One tier's board as it is drawn. */
type Board = {
  /** Day, tier and case together, so rows kept after a failed read always belong under their heading. */
  key: string;
  heading: string;
  entries: LeaderboardEntry[];
  total: number;
};

type View =
  /** Nothing has come back yet. */
  | { status: "loading" }
  /** The server says the leaderboard is switched off. */
  | { status: "closed" }
  | { status: "open"; boards: Board[] };

type Reading = {
  view: View;
  /** False when one tier could not be read and its older rows were kept. */
  complete: boolean;
};

const CLOSED: Reading = { view: { status: "closed" }, complete: true };

/**
 * Reads today's cases, then the board of every tier that has one.
 * Throws when today's cases cannot be read at all. A tier whose board cannot be
 * read keeps the rows `shown` still holds for it.
 */
async function readBoards(shown: () => Board[]): Promise<Reading> {
  const today = await api.today();
  if (!today.leaderboard) return CLOSED;

  const tiers = today.tiers.flatMap((tier) =>
    tier.case
      ? [
          {
            id: tier.id,
            key: `${today.date}/${tier.id}/${tier.case.id}`,
            heading: `${tier.label}: ${tier.case.title}`,
          },
        ]
      : [],
  );
  // The date goes along so the rows always match the cases named in the headings.
  const answers = await Promise.allSettled(tiers.map((tier) => api.leaderboard(tier.id, { date: today.date })));
  if (answers.some((answer) => answer.status === "fulfilled" && !answer.value.configured)) return CLOSED;

  let complete = true;
  const boards = tiers.flatMap((tier, index): Board[] => {
    const answer = answers[index];
    if (answer.status === "fulfilled") {
      return [{ key: tier.key, heading: tier.heading, entries: answer.value.entries, total: answer.value.total }];
    }
    complete = false;
    const kept = shown().find((board) => board.key === tier.key);
    return kept ? [kept] : [];
  });
  return { view: { status: "open", boards }, complete };
}

function agoText(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 1) return "Updated just now";
  if (seconds < 60) return `Updated ${seconds} ${seconds === 1 ? "second" : "seconds"} ago`;
  const minutes = Math.floor(seconds / 60);
  return `Updated ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
}

/** "Updated 12 seconds ago", counted up once a second. Only ever drawn in the browser. */
function UpdatedLine({ at }: { at: number }) {
  const [now, setNow] = useState(at);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // `now` can trail a fresh `at` by up to a second. That still counts as just now.
  return <p className={`muted small ${styles.line}`}>{agoText(Math.max(0, now - at))}</p>;
}

function BoardTable({ board, limit }: { board: Board; limit: number }) {
  const rows = board.entries.slice(0, limit);

  return (
    <section className={styles.board}>
      <h2 className={styles.heading}>{board.heading}</h2>
      <div className={`table-wrap ${styles.wrap}`}>
        <table className={`table ${styles.table}`}>
          <caption className="visually-hidden">Top times today, {board.heading}</caption>
          <thead>
            <tr>
              <th scope="col" className={`num ${styles.rank}`}>
                Rank
              </th>
              <th scope="col">Name</th>
              <th scope="col" className={`num ${styles.time}`}>
                Time
              </th>
              <th scope="col" className={`num ${styles.penalties}`}>
                Penalties
              </th>
              <th scope="col" className={styles.badge}>
                Badge
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5}>No times yet. Be the first.</td>
              </tr>
            ) : (
              rows.map((entry) => (
                <tr key={entry.rank}>
                  <td className="num">{entry.rank}</td>
                  <td className={styles.name}>{entry.nickname}</td>
                  <td className="num">{clock(entry.finalMs / 1000)}</td>
                  <td className="num">{clock(entry.penaltySec)}</td>
                  <td>{entry.badge}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && board.total > rows.length ? (
        <p className={`muted small ${styles.line}`}>
          Showing the top {rows.length} of {board.total} times.
        </p>
      ) : null}
    </section>
  );
}

/**
 * `refreshMs` is how often the boards are read again (default 7000, never faster than 2000).
 * `limit` is how many rows each tier shows (default 10, and the server sends 20 at most).
 */
export function DemoBoards(props: { refreshMs?: number; limit?: number }) {
  const { refreshMs = DEFAULT_REFRESH_MS, limit = DEFAULT_LIMIT } = props;
  const every = Number.isFinite(refreshMs) && refreshMs > 0 ? Math.max(refreshMs, MIN_REFRESH_MS) : DEFAULT_REFRESH_MS;
  const rowLimit = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : DEFAULT_LIMIT;

  const [view, setView] = useState<View>({ status: "loading" });
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  /** The boards on screen, so a read that fails can leave them where they are. */
  const shown = useRef<Board[]>([]);

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    /** Reads are numbered so a slow answer can never replace a newer one. */
    let started = 0;
    let applied = 0;

    const refresh = async () => {
      // Skip this round while the last read is still in flight.
      if (inFlight) return;
      inFlight = true;
      started += 1;
      const mine = started;
      const giveUp = window.setTimeout(() => {
        if (stopped || mine !== started) return;
        inFlight = false;
        setFailed(true);
      }, GIVE_UP_MS);

      try {
        const reading = await readBoards(() => shown.current);
        if (stopped || mine < applied) return;
        applied = mine;
        // The old rows stay on screen until this point, so the tables never go blank.
        shown.current = reading.view.status === "open" ? reading.view.boards : [];
        setView(reading.view);
        setFailed(!reading.complete);
        if (reading.complete) setUpdatedAt(Date.now());
      } catch {
        // Keep whatever is on screen and say so. The next round tries again.
        if (!stopped && mine === started) setFailed(true);
      } finally {
        window.clearTimeout(giveUp);
        if (mine === started) inFlight = false;
      }
    };

    // No point reading the boards for a tab nobody is looking at.
    const refreshIfVisible = () => {
      if (!document.hidden) void refresh();
    };

    void refresh();
    const timer = window.setInterval(refreshIfVisible, every);
    // Coming back to the tab reads the boards at once, without waiting for the next round.
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [every]);

  const boards = view.status === "open" ? view.boards : [];

  return (
    <div className={styles.boards}>
      {view.status === "loading" && !failed ? <p className="muted">Loading today&apos;s times.</p> : null}
      {view.status === "closed" ? (
        <div className="notice">
          <p>The leaderboard is closed right now.</p>
        </div>
      ) : null}
      {boards.map((board) => (
        <BoardTable key={board.key} board={board} limit={rowLimit} />
      ))}
      {view.status === "open" && boards.length === 0 && !failed ? (
        <p className="muted">No cases on the board today.</p>
      ) : null}
      {/* Always in the page, so a screen reader hears the line when it appears. */}
      <p className={`muted small ${styles.line}`} role="status">
        {failed ? "Could not refresh. Trying again." : null}
      </p>
      {boards.length > 0 && updatedAt !== null ? <UpdatedLine at={updatedAt} /> : null}
    </div>
  );
}
