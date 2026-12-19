"use client";

import { useId, useState, type Dispatch } from "react";
import { caseIdSchema, type GameConfig } from "@/lib/engine/schema";
import styles from "./CaseBuilder.module.css";
import { runCheck, type CheckResult } from "./check";
import { blankDraft, caseToDraft, formatCaseJson, newSeed, type BuiltCase } from "./draft";
import { EXAMPLE_CASE } from "./example";
import { ConfirmButton } from "./Fields";
import type { Action } from "./reducer";

/**
 * The "Output" section: download, copy and load the case as JSON, start over,
 * and (when the page provides a way to save) get a share link.
 */

export type ShareResult = { ok: true; url: string } | { ok: false; message: string };

/** Saves a finished case somewhere and answers with a link to play it, or a plain reason it could not. */
export type ShareHandler = (caseJson: unknown) => Promise<ShareResult>;

type ShareState =
  | { status: "idle" }
  | { status: "busy" }
  /** `saved` is the JSON text that was sent, to tell later whether the case has changed since. */
  | { status: "done"; url: string; saved: string }
  | { status: "failed"; message: string };

type LoadNote = { ok: boolean; text: string; notes: string[] };

const SHARE_FAILED = "The case could not be saved. Try again in a moment.";

function fileName(built: BuiltCase): string {
  const id = built.json.id;
  return typeof id === "string" && caseIdSchema.safeParse(id).success ? `${id}.json` : "case.json";
}

/** Says where pasted text stops being JSON, without showing the browser's own error. */
function jsonProblem(text: string, error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const line = /line (\d+)/i.exec(message);
  const position = /position (\d+)/i.exec(message);
  let near = "";
  if (line) near = ` The problem is near line ${line[1]}.`;
  else if (position) near = ` The problem is near line ${text.slice(0, Number(position[1])).split("\n").length}.`;
  const quotes = /[\u201C\u201D]/.test(text) ? " The text has curly quotes in it, and JSON needs straight ones." : "";
  return `That is not valid JSON, so nothing was loaded.${near} Look for a missing or extra comma, quote or bracket.${quotes}`;
}

/** A full link for a path like "/c/abc", and null for anything that is not a web link. */
function webLink(url: string): string | null {
  try {
    const full = new URL(url, window.location.origin);
    return full.protocol === "https:" || full.protocol === "http:" ? full.href : null;
  } catch {
    return null;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

type OutputProps = {
  built: BuiltCase;
  /** The latest finished check. It can be a moment behind the draft. */
  check: CheckResult | null;
  /** True while nothing has been written, so loading the example loses nothing. */
  blank: boolean;
  config: GameConfig;
  dispatch: Dispatch<Action>;
  onShare?: ShareHandler;
};

export function OutputPanel({ built, check, blank, config, dispatch, onShare }: OutputProps) {
  const pasteId = useId();
  const pickId = useId();
  const jsonId = useId();
  const [copyNote, setCopyNote] = useState("");
  const [jsonOpen, setJsonOpen] = useState(false);
  const [loadOpen, setLoadOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [loadNote, setLoadNote] = useState<LoadNote | null>(null);
  const [share, setShare] = useState<ShareState>({ status: "idle" });
  const [linkNote, setLinkNote] = useState("");

  const name = fileName(built);
  const errorCount = check === null || check.crashed ? 0 : check.errors.length;
  const clean = check !== null && !check.crashed && check.errors.length === 0;

  const download = () => {
    const blob = new Blob([`${formatCaseJson(built.json)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = async () => {
    if (await copyText(formatCaseJson(built.json))) {
      setCopyNote("Copied.");
    } else {
      setJsonOpen(true);
      setCopyNote("This browser would not copy it. Select the text in the box below and copy it by hand.");
    }
  };

  const replaceWith = (raw: Record<string, unknown>, text: (title: string, files: number) => string) => {
    const loaded = caseToDraft(raw, config, newSeed());
    dispatch({ type: "replace", draft: loaded.draft });
    setLoadNote({ ok: true, text: text(loaded.draft.title.trim(), loaded.draft.files.length), notes: loaded.notes });
    setShare({ status: "idle" });
    setCopyNote("");
  };

  /** Puts a chosen .json file's text in the box, so loading it is the same step as loading pasted text. */
  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPasted(await file.text());
      setLoadNote(null);
    } catch {
      setLoadNote({ ok: false, text: "That file could not be read. Open it, copy everything and paste it into the box.", notes: [] });
    }
  };

  const load = () => {
    if (pasted.trim() === "") {
      setLoadNote({ ok: false, text: "Paste the JSON of a case into the box first.", notes: [] });
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(pasted);
    } catch (error) {
      setLoadNote({ ok: false, text: jsonProblem(pasted, error), notes: [] });
      return;
    }
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      setLoadNote({
        ok: false,
        text: "That is valid JSON, but it is not a case, so nothing was loaded. A case starts with { and has an id, a title and files.",
        notes: [],
      });
      return;
    }
    replaceWith(raw as Record<string, unknown>, (title, files) => {
      const what = title === "" ? "a case with no title" : `"${title}"`;
      return `Loaded ${what}, with ${files} ${files === 1 ? "file" : "files"}. The check has the rest.`;
    });
    setPasted("");
    setLoadOpen(false);
  };

  const shareNow = async () => {
    if (!onShare || share.status === "busy") return;
    // The check on screen can be a moment old, so look once more before saving.
    const fresh = runCheck(built, config);
    if (fresh.crashed || fresh.errors.length > 0) {
      setShare({ status: "failed", message: "The check found errors, so the case was not saved. Fix them and try again." });
      return;
    }
    setShare({ status: "busy" });
    setLinkNote("");
    const saved = formatCaseJson(built.json);
    try {
      const result: unknown = await onShare(built.json);
      const answer = typeof result === "object" && result !== null ? (result as Record<string, unknown>) : {};
      const url = answer.ok === true && typeof answer.url === "string" ? answer.url : "";
      if (url !== "") {
        setShare({ status: "done", url: webLink(url) ?? url, saved });
      } else {
        const message = typeof answer.message === "string" && answer.message.trim() !== "" ? answer.message : SHARE_FAILED;
        setShare({ status: "failed", message });
      }
    } catch {
      setShare({ status: "failed", message: SHARE_FAILED });
    }
  };

  return (
    <section aria-labelledby="builder-output">
      <h2 id="builder-output">Output</h2>
      <p>
        Download the case as <strong>{name}</strong> and hand it to whoever adds cases to the game. It goes in the
        content/cases folder.
      </p>
      {errorCount > 0 ? (
        <p className="muted">
          The check still lists {errorCount} {errorCount === 1 ? "error" : "errors"}. You can download the draft to carry
          on later, but the game will not take it yet.
        </p>
      ) : null}

      <div className={`btn-row ${styles.outputRow}`}>
        <button type="button" className={onShare ? "btn" : "btn btn-primary"} onClick={download}>
          Download JSON
        </button>
        <button type="button" className="btn" onClick={copy}>
          Copy JSON
        </button>
        <button
          type="button"
          className="btn"
          aria-expanded={loadOpen}
          onClick={() => {
            setLoadOpen(!loadOpen);
            setLoadNote(null);
          }}
        >
          Load JSON
        </button>
        <span role="status">{copyNote}</span>
      </div>

      {loadOpen ? (
        <div className={styles.outputRow}>
          <div className="field">
            <label htmlFor={pasteId}>Paste the JSON of a case</label>
            <textarea
              id={pasteId}
              className={`input ${styles.area}`}
              rows={8}
              spellCheck={false}
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
            />
            <p className="hint-text">Loading replaces everything in the editor with this case.</p>
          </div>
          <div className="field">
            <label htmlFor={pickId}>Or choose a .json file</label>
            <input
              id={pickId}
              type="file"
              className={styles.filePick}
              accept=".json,application/json"
              onChange={(event) => {
                void pickFile(event.target.files?.[0]);
                // Cleared, so choosing the same file again still counts as a change.
                event.target.value = "";
              }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn" onClick={load}>
              Load into the editor
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setLoadOpen(false);
                setLoadNote(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {loadNote ? (
        <div className={loadNote.ok ? "notice notice-good" : "notice notice-bad"} role="status" data-load-note>
          <p>{loadNote.text}</p>
          {loadNote.notes.length > 0 ? (
            <>
              <p>The builder could not keep everything exactly as it was:</p>
              <ul className={styles.checkList}>
                {loadNote.notes.map((note, i) => (
                  <li key={`${i}-${note}`}>{note}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      <details
        className={styles.jsonBox}
        open={jsonOpen}
        onToggle={(event) => setJsonOpen(event.currentTarget.open)}
      >
        <summary>Show the JSON</summary>
        {jsonOpen ? (
          <>
            <label htmlFor={jsonId} className="visually-hidden">
              The case as JSON
            </label>
            <textarea
              id={jsonId}
              className={`input ${styles.area}`}
              rows={14}
              readOnly
              spellCheck={false}
              value={formatCaseJson(built.json)}
            />
          </>
        ) : null}
      </details>

      {onShare ? (
        <div className={styles.outputRow} data-share>
          {clean || share.status === "busy" ? (
            <p>
              <button type="button" className="btn btn-primary" disabled={share.status === "busy"} onClick={shareNow}>
                {share.status === "busy" ? "Saving the case" : "Save and get a share link"}
              </button>
            </p>
          ) : (
            <p className="muted">A share link is ready once the check has no errors.</p>
          )}
          {share.status === "done" ? (
            <div className="notice notice-good" role="status">
              <p>Saved. Anyone with this link can play the case:</p>
              <p className={styles.shareLink}>
                {webLink(share.url) ? <a href={share.url}>{share.url}</a> : share.url}
              </p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn"
                  onClick={async () =>
                    setLinkNote((await copyText(share.url)) ? "Link copied." : "Select the link and copy it by hand.")
                  }
                >
                  Copy link
                </button>
                <span>{linkNote}</span>
              </div>
              {share.saved !== formatCaseJson(built.json) ? (
                <p className="muted">
                  The link opens the case as it was when you saved it. Changes made since then are not in it.
                </p>
              ) : null}
            </div>
          ) : null}
          {share.status === "failed" ? (
            <div className="notice notice-bad" role="alert">
              <p>{share.message}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="btn-row">
        <ConfirmButton
          link
          label="Start over"
          question="Clear the whole draft?"
          confirmLabel="Clear it"
          onConfirm={() => {
            dispatch({ type: "replace", draft: blankDraft(config) });
            setLoadNote(null);
            setShare({ status: "idle" });
            setCopyNote("");
            setPasted("");
          }}
        />
        {blank ? (
          <button
            type="button"
            className={`btn-link ${styles.linkBtn}`}
            onClick={() => replaceWith(EXAMPLE_CASE, () => "Loaded the example case from the content guide. Change anything you like.")}
          >
            Load the example case
          </button>
        ) : null}
      </div>
    </section>
  );
}
