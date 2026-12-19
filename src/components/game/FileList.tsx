"use client";

import { useId } from "react";
import { FILE_TYPE_SINGULAR, groupFiles } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import styles from "./FileList.module.css";

/** The line under the list that says how many records are still sealed, and how to open them. */
function sealedLine(lockedCount: number): string {
  if (lockedCount <= 0) return "No sealed records left.";
  if (lockedCount === 1) return "1 sealed record. Search a saved clue to unseal it.";
  return `${lockedCount} sealed records. Search a saved clue to unseal them.`;
}

/** The evidence archive: every open record, grouped by type. Internal file codes stay out of it. */
export function FileList() {
  const { game, openFileId, newFileIds, openFile } = useGame();
  const headingId = useId();
  if (!game) return null;

  return (
    <nav aria-labelledby={headingId}>
      {/* Focusable from code, so the archive can send focus here when a phone goes back to the list. */}
      <h2 id={headingId} className={styles.heading} tabIndex={-1}>
        Evidence archive
      </h2>

      <div className={styles.groups}>
        {groupFiles(game.files).map((group) => (
          <section key={group.type}>
            <h3 className={styles.group}>{group.label}</h3>
            <ul className={styles.rows}>
              {group.files.map((file) => (
                <li key={file.id}>
                  <button
                    type="button"
                    className={styles.row}
                    aria-current={file.id === openFileId ? "true" : undefined}
                    onClick={() => openFile(file.id)}
                  >
                    {/* The spaces keep the parts apart when a screen reader reads the row as one name. */}
                    <span className={styles.titleLine}>
                      <span className={styles.title}>{file.title}</span>{" "}
                      {newFileIds.includes(file.id) ? <strong className={styles.fresh}>New</strong> : null}
                    </span>{" "}
                    <span className={styles.meta}>
                      <span>{FILE_TYPE_SINGULAR[file.type]}</span> <span>{file.timestamp}</span>
                    </span>
                    {file.id === openFileId ? (
                      <span className={styles.openTag}>
                        {" "}
                        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                          <path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.5" />
                        </svg>
                        Open
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <p className={styles.sealed}>{sealedLine(game.lockedCount)}</p>
    </nav>
  );
}
