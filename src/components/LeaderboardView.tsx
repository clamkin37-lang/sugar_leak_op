"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { api, ApiFailure } from "@/lib/client/api";
import { clock } from "@/lib/client/files";
import { storage } from "@/lib/client/storage";
import type { LeaderboardResponse } from "@/lib/engine/types";
import styles from "./LeaderboardView.module.css";

/** One tab of the board. `hasCase` is false for a tier with no case today, which has no times to fetch. */
export type LeaderboardTier = { id: string; label: string; hasCase: boolean };

export type LeaderboardViewProps = {
  /** The tier to open on. Without one, or with an unknown one, the first tier with a case opens. */
  initialTier?: string;
  /** Reads the board again this often, in ms. Left out, the board loads once each time a tab opens. */
  refreshMs?: number;
  /** Today's tiers, when the page already has them. Without them the view asks /api/today once. */
  tiers?: LeaderboardTier[];
  /** The game date to show, YYYY-MM-DD. Without one the server uses today's date. */
  date?: string;
};

type TierList =
  | { status: "loading" }
  | { status: "ready"; tiers: LeaderboardTier[] }
  | { status: "error"; message: string };

/** What is known about one tier's board. No entry at all means it is still loading. */
type Board = { status: "ready"; data: LeaderboardResponse } | { status: "error"; message: string };

/** Polling faster than this would only lean on the database. */
const MIN_REFRESH_MS = 2000;

function messageOf(error: unknown): string {
  return error instanceof ApiFailure ? error.message : "Something went wrong. Try again.";
}

function boardKey(date: string | undefined, tierId: string): string {
  return `${date ?? "today"}/${tierId}`;
}

/** The wanted tier if it exists, otherwise the first tier with a case, otherwise the first tier. */
function pickTier(tiers: LeaderboardTier[], wanted: string | null): LeaderboardTier | null {
  return tiers.find((tier) => tier.id === wanted) ?? tiers.find((tier) => tier.hasCase) ?? tiers[0] ?? null;
}

function BoardTable({ children }: { children: ReactNode }) {
  return (
    <div className={`table-wrap ${styles.board}`}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col" className={styles.rank}>
              Rank
            </th>
            <th scope="col" className={styles.name}>
              Name
            </th>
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
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** One plain row across the whole table, for loading and empty boards. */
function MessageRow({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td colSpan={5}>{children}</td>
    </tr>
  );
}

function RankingNote() {
  return (
    <p className="muted small">
      One row per device, best time kept. Ranked by final time: time taken plus penalties.
    </p>
  );
}

/** The table with its headers and a single line in the body: loading, or no case on this tier yet. */
function PlainBoard({ message }: { message: string }) {
  return (
    <>
      <BoardTable>
        <MessageRow>{message}</MessageRow>
      </BoardTable>
      <RankingNote />
    </>
  );
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="notice notice-bad" role="alert">
      <p>{message}</p>
      <button type="button" className="btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/**
 * The day's leaderboard: one tab per tier, the top times and the player's own rank.
 * Works on its own (`<LeaderboardView refreshMs={7000} />`) or with the tiers and
 * date a server page already has, which saves a request and a loading flash.
 */
export function LeaderboardView({ initialTier, refreshMs, tiers: givenTiers, date }: LeaderboardViewProps) {
  const baseId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [fetchedTiers, setFetchedTiers] = useState<TierList>({ status: "loading" });
  const [picked, setPicked] = useState<string | null>(initialTier ?? null);
  const [boards, setBoards] = useState<Record<string, Board>>({});
  const [tiersAttempt, setTiersAttempt] = useState(0);
  const [boardAttempt, setBoardAttempt] = useState(0);

  const hasGivenTiers = givenTiers !== undefined;
  const tiers = givenTiers ?? (fetchedTiers.status === "ready" ? fetchedTiers.tiers : null);
  const tier = tiers ? pickTier(tiers, picked) : null;
  const tierId = tier?.id ?? null;
  const hasCase = tier?.hasCase ?? false;
  const every = typeof refreshMs === "number" && refreshMs > 0 ? Math.max(refreshMs, MIN_REFRESH_MS) : null;
  const board = tierId !== null && hasCase ? boards[boardKey(date, tierId)] : undefined;

  // Without tiers from the page, ask the server which tiers exist today.
  useEffect(() => {
    if (hasGivenTiers) return;
    let cancelled = false;
    api.today().then(
      (today) => {
        if (cancelled) return;
        setFetchedTiers({
          status: "ready",
          tiers: today.tiers.map((entry) => ({ id: entry.id, label: entry.label, hasCase: entry.case !== null })),
        });
      },
      (error: unknown) => {
        if (!cancelled) setFetchedTiers({ status: "error", message: messageOf(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hasGivenTiers, tiersAttempt]);

  // Load the open tab's board: when it opens, on "Try again", and every `refreshMs` when that is set.
  useEffect(() => {
    if (tierId === null || !hasCase) return;
    const key = boardKey(date, tierId);
    let cancelled = false;
    let inFlight = false;

    const load = async () => {
      // One request at a time. On a slow line a refresh waits its turn instead of piling up.
      if (inFlight) return;
      inFlight = true;
      try {
        // The device id only marks the player's own row. It never shows on the board.
        const data = await api.leaderboard(tierId, { date, deviceId: storage.getDeviceId() });
        if (!cancelled) setBoards((prev) => ({ ...prev, [key]: { status: "ready", data } }));
      } catch (error) {
        if (cancelled) return;
        // A refresh that fails keeps the rows already on screen. Only a board with nothing to show reports it.
        setBoards((prev) =>
          prev[key]?.status === "ready" ? prev : { ...prev, [key]: { status: "error", message: messageOf(error) } },
        );
      } finally {
        inFlight = false;
      }
    };

    void load();
    if (every === null) {
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setInterval(() => {
      // No point reading the board for a tab nobody is looking at.
      if (!document.hidden) void load();
    }, every);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [tierId, hasCase, date, every, boardAttempt]);

  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = `${baseId}-panel`;

  function retry() {
    if (tiers === null) {
      setFetchedTiers({ status: "loading" });
      setTiersAttempt((count) => count + 1);
    } else if (tierId !== null) {
      const key = boardKey(date, tierId);
      setBoards((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setBoardAttempt((count) => count + 1);
    }
    // The button is about to go away, so keep the keyboard focus on the board.
    panelRef.current?.focus();
  }

  /** Arrow keys, Home and End move between tabs, as tabs do everywhere else. */
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!tiers) return;
    const last = tiers.length - 1;
    let next: number;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    const target = tiers[next];
    setPicked(target.id);
    document.getElementById(tabId(target.id))?.focus();
  }

  // One short line for screen readers, so a tab change or a finished load is announced.
  let status = "";
  let body: ReactNode;

  if (tiers === null && fetchedTiers.status === "error") {
    body = <ErrorNotice message={fetchedTiers.message} onRetry={retry} />;
  } else if (tiers === null) {
    status = "Loading.";
    body = <PlainBoard message={status} />;
  } else if (tier === null || !tier.hasCase) {
    status = "Coming soon.";
    body = <PlainBoard message={status} />;
  } else if (board === undefined) {
    status = "Loading.";
    body = <PlainBoard message={status} />;
  } else if (board.status === "error") {
    body = <ErrorNotice message={board.message} onRetry={retry} />;
  } else if (!board.data.configured) {
    status = "The leaderboard is closed right now.";
    body = (
      <div className="notice">
        <p>The leaderboard is closed right now. You can still play.</p>
      </div>
    );
  } else {
    const { entries, you, total } = board.data;
    const listed = entries.some((entry) => entry.you);
    if (entries.length === 0) status = "No times posted yet today.";
    else if (total > entries.length) status = `Showing the top ${entries.length} of ${total} times.`;
    else status = total === 1 ? "1 time on the board." : `${total} times on the board.`;
    body = (
      <>
        <BoardTable>
          {entries.length === 0 ? (
            <MessageRow>No times posted yet today.</MessageRow>
          ) : (
            entries.map((entry) => (
              <tr key={entry.rank} className={entry.you ? styles.own : undefined}>
                <td>{entry.rank}</td>
                <td className={styles.who}>{entry.you ? `${entry.nickname} (you)` : entry.nickname}</td>
                <td className="num">{clock(entry.finalMs / 1000)}</td>
                <td className="num">{clock(entry.penaltySec)}</td>
                <td>{entry.badge}</td>
              </tr>
            ))
          )}
        </BoardTable>
        {entries.length === 0 ? (
          <p>
            <Link href={`/play/${tier.id}`} className={styles.play}>
              Play today&apos;s {tier.label} case
            </Link>
          </p>
        ) : null}
        {you && !listed ? (
          <p>
            Your rank today: {you.rank} of {total}.
          </p>
        ) : null}
        <RankingNote />
      </>
    );
  }

  return (
    <>
      {tiers && tier ? (
        <div className="tabs" role="tablist" aria-label="Tier">
          {tiers.map((entry, index) => {
            const selected = entry.id === tier.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                id={tabId(entry.id)}
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => setPicked(entry.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {/* Until the tabs exist this is a plain block. After that it is the panel the open tab controls. */}
      <div
        ref={panelRef}
        id={panelId}
        role={tier ? "tabpanel" : undefined}
        aria-labelledby={tier ? tabId(tier.id) : undefined}
        tabIndex={tier ? 0 : -1}
      >
        <p className="visually-hidden" role="status">
          {status}
        </p>
        {body}
      </div>
    </>
  );
}
