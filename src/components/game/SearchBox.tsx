"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { useTypingSound } from "@/lib/client/useTypingSound";
import type { PublicFile } from "@/lib/engine/types";
import { useGame } from "./GameProvider";
import styles from "./SearchBox.module.css";

/**
 * The search box. An exact keyword unlocks sealed files. Any other text lists
 * the open files that mention it. The notice bar announces the outcome.
 */
export function SearchBox() {
  const { game, lastSearch, busy, search, clearSearch, openFile } = useGame();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  // A key click for each character typed. It is the same for every word, so it tells nothing.
  const onTyping = useTypingSound();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || query.trim() === "") return;
    // On a touch screen, put the keyboard away so the results under the box can be seen.
    if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur();
    void search(query);
  }

  function clear(event: MouseEvent<HTMLButtonElement>) {
    setQuery("");
    clearSearch();
    // The Clear link goes away with the results. A click that came from the keyboard (detail 0)
    // hands focus to the search field. A tap does not, so a phone keyboard does not pop up.
    if (event.detail === 0) inputRef.current?.focus();
  }

  const files = game?.files ?? [];
  const mentioned = lastSearch
    ? lastSearch.mentions
        .map((id) => files.find((file) => file.id === id))
        .filter((file): file is PublicFile => file !== undefined)
    : [];

  return (
    <div>
      <form role="search" onSubmit={onSubmit}>
        <label className="label" htmlFor={inputId}>
          Search the archive
        </label>
        <div className={styles.row}>
          <input
            ref={inputRef}
            id={inputId}
            className={`input ${styles.query}`}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onTyping}
            aria-describedby={hintId}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          <button type="submit" className={`btn ${styles.submit}`} disabled={busy}>
            Search
          </button>
        </div>
        <p id={hintId} className="hint-text">
          Type a clue you saved: a name, a codename, a room. An exact match unseals a locked record.
        </p>
      </form>

      {lastSearch ? (
        <div className={styles.results}>
          <div className={styles.resultsHead}>
            <p className={styles.resultsFor}>Results for &quot;{lastSearch.query}&quot;</p>
            <button type="button" className={`btn-link ${styles.clear}`} onClick={clear}>
              Clear
            </button>
          </div>

          {lastSearch.unlocked.length > 0 ? (
            <>
              <p className={styles.groupLabel}>Unlocked</p>
              <ul className={styles.list}>
                {lastSearch.unlocked.map((file) => (
                  <li key={file.id}>
                    <button type="button" className={`btn-link ${styles.open}`} onClick={() => openFile(file.id)}>
                      {file.title}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {mentioned.length > 0 ? (
            <>
              <p className={styles.groupLabel}>Mentioned in</p>
              <ul className={styles.list}>
                {mentioned.map((file) => (
                  <li key={file.id}>
                    <button type="button" className={`btn-link ${styles.open}`} onClick={() => openFile(file.id)}>
                      {file.title}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {lastSearch.unlocked.length === 0 && mentioned.length === 0 ? (
            <p className={styles.none}>No results.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
