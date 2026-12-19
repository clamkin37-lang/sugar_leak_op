"use client";

import { useId } from "react";
import { groupFiles } from "@/lib/client/files";
import { useGame } from "./GameProvider";
import styles from "./FileList.module.css";

/** The line under the list that says how many files are still sealed. */
function sealedLine(lockedCount: number): string {
  if (lockedCount <= 0) return "No sealed files remain.";
  if (lockedCount === 1) return "1 sealed file remains. Search to unlock it.";
  return `${lockedCount} sealed files remain. Search to unlock them.`;
}

/** The file browser: every open file, grouped by type. */
export function FileList() {
  const { game, openFileId, newFileIds, openFile } = useGame();
  const headingId = useId();
  if (!game) return null;

  return (
    <nav aria-labelledby={headingId}>
      {/* Focusable from code, so the archive can send focus here when a phone goes back to the list. */}
      <h2 id={headingId} className={styles.heading} tabIndex={-1}>
        Files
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
                      <span>{file.timestamp}</span> <span>{file.id}</span>
                    </span>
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
