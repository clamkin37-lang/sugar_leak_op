"use client";

import { memo, useContext, useId, useRef, useState, type Dispatch } from "react";
import { FILE_TYPE_SINGULAR } from "@/lib/client/files";
import { FILE_TYPES, type FileType } from "@/lib/engine/schema";
import styles from "./CaseBuilder.module.css";
import {
  keyMaker,
  newSeed,
  splitList,
  type DraftFile,
  type DraftFileOf,
  type DraftMessage,
  type FilePatch,
} from "./draft";
import { CheckField, ConfirmButton, MarkupButtons, MarkupContext, TextField } from "./Fields";
import { applyEdit, planMarkup, type MarkupKind } from "./markup-insert";
import { move, type Action } from "./reducer";

/**
 * The "Files" section: the list of collapsible file blocks and the control
 * that adds a new one from a template.
 */

type Patch = (changes: FilePatch) => void;

/** Capital letters, numbers and underscores, the way file ids are written. */
function tidyFileId(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function EmailFields({ file, patch }: { file: DraftFileOf<"email">; patch: Patch }) {
  return (
    <>
      <div className={`${styles.cols} ${styles.cols2}`}>
        <TextField label="From" markup value={file.from} onChange={(from) => patch({ from })} />
        <TextField label="To" markup value={file.to} onChange={(to) => patch({ to })} />
      </div>
      <TextField label="Subject" markup value={file.subject} onChange={(subject) => patch({ subject })} />
      <TextField label="Body" markup rows={8} value={file.body} onChange={(body) => patch({ body })} />
    </>
  );
}

function ChatFields({ file, patch }: { file: DraftFileOf<"chat">; patch: Patch }) {
  const { messages } = file;
  const change = (key: string, changes: Partial<DraftMessage>) =>
    patch({ messages: messages.map((message) => (message.key === key ? { ...message, ...changes } : message)) });
  return (
    <>
      <TextField
        label="Channel"
        value={file.channel}
        onChange={(channel) => patch({ channel })}
        hint="Plain text, like #breakroom."
      />
      {messages.map((message, i) => (
        <div key={message.key} className={styles.item} role="group" aria-label={`Message ${i + 1}`}>
          <p className={styles.itemHead}>Message {i + 1}</p>
          <div className={`${styles.cols} ${styles.cols2}`}>
            <TextField label="Author" value={message.author} onChange={(author) => change(message.key, { author })} />
            <TextField label="Time" value={message.time} onChange={(time) => change(message.key, { time })} />
          </div>
          <TextField label="Text" markup rows={3} value={message.text} onChange={(text) => change(message.key, { text })} />
          <div className={`btn-row ${styles.itemTools}`}>
            <button type="button" className="btn" disabled={i === 0} onClick={() => patch({ messages: move(messages, i, -1) })}>
              Move up
            </button>
            <button
              type="button"
              className="btn"
              disabled={i === messages.length - 1}
              onClick={() => patch({ messages: move(messages, i, 1) })}
            >
              Move down
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => patch({ messages: messages.filter((other) => other.key !== message.key) })}
            >
              Remove message
            </button>
          </div>
        </div>
      ))}
      <div className={styles.listEnd}>
        <button
          type="button"
          className="btn"
          onClick={() =>
            patch({ messages: [...messages, { key: keyMaker(newSeed())(), author: "", time: "", text: "" }] })
          }
        >
          Add a message
        </button>
      </div>
    </>
  );
}

function CctvFields({ file, patch }: { file: DraftFileOf<"cctv">; patch: Patch }) {
  return (
    <>
      <div className={`${styles.cols} ${styles.cols2}`}>
        <TextField label="Camera" value={file.camera} onChange={(camera) => patch({ camera })} />
        <TextField
          label="Image path"
          value={file.image}
          onChange={(image) => patch({ image })}
          hint="Starts with /evidence/, like /evidence/cctv-hall-01.jpg. The photo goes in the public/evidence folder."
        />
      </div>
      <TextField
        label="Caption"
        markup
        rows={4}
        value={file.caption}
        onChange={(caption) => patch({ caption })}
        hint="Say everything that matters in words. No clue should depend on the photo alone."
      />
    </>
  );
}

function VoicemailFields({ file, patch }: { file: DraftFileOf<"voicemail">; patch: Patch }) {
  return (
    <>
      <div className={`${styles.cols} ${styles.cols2}`}>
        <TextField label="From" markup value={file.from} onChange={(from) => patch({ from })} />
        <TextField label="To" markup value={file.to} onChange={(to) => patch({ to })} />
      </div>
      <div className={`${styles.cols} ${styles.cols2}`}>
        <TextField
          label="Length"
          value={file.duration}
          onChange={(duration) => patch({ duration })}
          hint="Minutes and seconds, like 0:41."
        />
        <TextField
          label="Audio path (optional)"
          value={file.audio}
          onChange={(audio) => patch({ audio })}
          hint="Like /evidence/vm-882.mp3. Leave blank for a transcript only."
        />
      </div>
      <TextField
        label="Transcript"
        markup
        rows={6}
        value={file.transcript}
        onChange={(transcript) => patch({ transcript })}
      />
    </>
  );
}

function LogFields({ file, patch }: { file: DraftFileOf<"log">; patch: Patch }) {
  const { rows } = file;
  const columns = splitList(file.columns);
  const tools = useContext(MarkupContext);
  // The markup buttons work on the cell the writer was last in.
  const lastCell = useRef<HTMLInputElement | null>(null);
  const [last, setLast] = useState<{ rowKey: string; col: number } | null>(null);
  const lastRow = last ? rows.findIndex((row) => row.key === last.rowKey) : -1;
  const lastCellName = last && lastRow !== -1 && last.col < columns.length ? `row ${lastRow + 1}, ${columns[last.col]}` : null;

  const setCell = (rowKey: string, col: number, value: string) =>
    patch({
      rows: rows.map((row) => {
        if (row.key !== rowKey) return row;
        const cells = columns.map((_name, i) => row.cells[i] ?? "");
        cells[col] = value;
        // Cells past the last column are kept, in case a column name comes back.
        return { ...row, cells: [...cells, ...row.cells.slice(columns.length)] };
      }),
    });

  const press = (kind: MarkupKind) => {
    const el = lastCell.current;
    if (!el || !el.isConnected) {
      setLast(null);
      return;
    }
    const rowKey = el.dataset.row ?? "";
    const col = Number(el.dataset.col);
    const tail = el.value.length;
    const edit = planMarkup(el.value, el.selectionStart ?? tail, el.selectionEnd ?? tail, kind, tools.ids);
    applyEdit(el, edit, (value) => setCell(rowKey, col, value));
    if (edit.redaction) tools.onRedaction(edit.redaction.id, edit.redaction.answer);
  };

  return (
    <>
      <TextField
        label="Column names"
        value={file.columns}
        onChange={(value) => patch({ columns: value })}
        hint="Separate with commas, like Time, Name, Item. Plain text."
      />
      <div className={styles.labelRow}>
        <span className={`label ${styles.fieldLabel}`}>Rows</span>
        <MarkupButtons fieldName="the log cell you were last in" onPress={press} />
        <span className={styles.markupNote}>
          {lastCellName ? `Goes into ${lastCellName}.` : "Click a cell first. The buttons work on the cell you were last in."}
        </span>
      </div>
      {columns.length === 0 ? (
        <p className="muted">Name the columns first. The rows appear once there is at least one column.</p>
      ) : (
        <div className={`table-wrap ${styles.gridWrap}`}>
          <table className={`table ${styles.grid}`}>
            <thead>
              <tr>
                <th scope="col" className={styles.rowNum}>
                  Row
                </th>
                {columns.map((name, c) => (
                  <th key={c} scope="col">
                    {name}
                  </th>
                ))}
                <th scope="col" className={styles.rowTools} aria-label="Row actions" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 2}>No rows yet.</td>
                </tr>
              ) : null}
              {rows.map((row, r) => (
                <tr key={row.key}>
                  <td className={`${styles.gridCell} ${styles.rowNum}`}>{r + 1}</td>
                  {columns.map((name, c) => (
                    <td key={c} className={styles.gridCell}>
                      <input
                        type="text"
                        className={`input ${styles.gridInput}`}
                        autoComplete="off"
                        aria-label={`Row ${r + 1}, ${name}`}
                        // Cells are narrow, so the whole text also shows on hover.
                        title={row.cells[c] || undefined}
                        data-row={row.key}
                        data-col={c}
                        value={row.cells[c] ?? ""}
                        onChange={(event) => setCell(row.key, c, event.target.value)}
                        onFocus={(event) => {
                          lastCell.current = event.currentTarget;
                          setLast({ rowKey: row.key, col: c });
                        }}
                      />
                    </td>
                  ))}
                  <td className={`${styles.gridCell} ${styles.rowTools}`}>
                    <button
                      type="button"
                      className={`btn ${styles.rowBtn}`}
                      aria-label={`Move row ${r + 1} up`}
                      disabled={r === 0}
                      onClick={() => patch({ rows: move(rows, r, -1) })}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className={`btn ${styles.rowBtn}`}
                      aria-label={`Move row ${r + 1} down`}
                      disabled={r === rows.length - 1}
                      onClick={() => patch({ rows: move(rows, r, 1) })}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className={`btn ${styles.rowBtn}`}
                      aria-label={`Remove row ${r + 1}`}
                      onClick={() => patch({ rows: rows.filter((other) => other.key !== row.key) })}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={`btn-row ${styles.itemTools}`}>
        <button
          type="button"
          className="btn"
          disabled={columns.length === 0}
          onClick={() => patch({ rows: [...rows, { key: keyMaker(newSeed())(), cells: columns.map(() => "") }] })}
        >
          Add a row
        </button>
      </div>
    </>
  );
}

function MemoFields({ file, patch }: { file: DraftFileOf<"memo">; patch: Patch }) {
  return <TextField label="Body" markup rows={8} value={file.body} onChange={(body) => patch({ body })} />;
}

function TypeFields({ file, patch }: { file: DraftFile; patch: Patch }) {
  switch (file.type) {
    case "email":
      return <EmailFields file={file} patch={patch} />;
    case "chat":
      return <ChatFields file={file} patch={patch} />;
    case "cctv":
      return <CctvFields file={file} patch={patch} />;
    case "voicemail":
      return <VoicemailFields file={file} patch={patch} />;
    case "log":
      return <LogFields file={file} patch={patch} />;
    case "memo":
      return <MemoFields file={file} patch={patch} />;
  }
}

type FileEditorProps = { file: DraftFile; index: number; count: number; dispatch: Dispatch<Action> };

const FileEditor = memo(function FileEditor({ file, index, count, dispatch }: FileEditorProps) {
  const patch: Patch = (changes) => dispatch({ type: "file", key: file.key, patch: changes });
  const id = file.id.trim();
  return (
    <details
      className={styles.file}
      open={file.open}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        if (open !== file.open) patch({ open });
      }}
    >
      <summary className={styles.fileHead}>
        <span className={styles.fileId}>{id === "" ? "No id yet" : id}</span>{" "}
        <span>{file.title.trim() === "" ? "Untitled" : file.title.trim()}</span>{" "}
        <span className={styles.fileMeta}>
          ({FILE_TYPE_SINGULAR[file.type]}
          {file.locked ? ", locked" : ""})
        </span>
      </summary>
      {file.open ? (
        <div className={styles.fileBody}>
          <div className={`btn-row ${styles.fileTools}`}>
            <button
              type="button"
              className="btn"
              disabled={index === 0}
              onClick={() => dispatch({ type: "moveFile", key: file.key, by: -1 })}
            >
              Move up
            </button>
            <button
              type="button"
              className="btn"
              disabled={index === count - 1}
              onClick={() => dispatch({ type: "moveFile", key: file.key, by: 1 })}
            >
              Move down
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => dispatch({ type: "copyFile", key: file.key, seed: newSeed() })}
            >
              Duplicate
            </button>
            <ConfirmButton
              label="Delete"
              question={`Delete ${id === "" ? "this file" : id}?`}
              confirmLabel="Delete file"
              onConfirm={() => dispatch({ type: "deleteFile", key: file.key })}
            />
          </div>
          <div className={`${styles.cols} ${styles.cols2}`}>
            <TextField
              label="File id"
              value={file.id}
              onChange={(value) => patch({ id: value })}
              tidy={tidyFileId}
              hint="Capital letters, numbers and underscores, like CCTV_HALL_01."
            />
            <TextField
              label="Time shown on the file"
              value={file.timestamp}
              onChange={(timestamp) => patch({ timestamp })}
            />
          </div>
          <TextField label="Title" value={file.title} onChange={(title) => patch({ title })} />
          <CheckField
            label="Locked until a player searches one of its keywords"
            checked={file.locked}
            onChange={(locked) => patch({ locked })}
          />
          {file.locked ? (
            <TextField
              label="Unlock keywords"
              value={file.keywords}
              onChange={(keywords) => patch({ keywords })}
              hint="Separate with commas. At least one must appear in the briefing or in a file players can already open."
            />
          ) : null}
          <TextField
            label="Watermark (optional)"
            value={file.watermark}
            onChange={(watermark) => patch({ watermark })}
            hint="A stamp across the file, like CONFIDENTIAL / STICKY FINGERS ONLY."
          />
          <TypeFields file={file} patch={patch} />
        </div>
      ) : null}
    </details>
  );
});

export function FilesSection({ files, dispatch }: { files: DraftFile[]; dispatch: Dispatch<Action> }) {
  const [type, setType] = useState<FileType>("email");
  const selectId = useId();
  return (
    <section aria-labelledby="builder-files">
      <h2 id="builder-files">Files</h2>
      <p>
        The archive lists files by type, in this order within each type. To mark up a text, select some words and press
        a button above the field.
      </p>
      <dl className="facts">
        <dt>Token</dt>
        <dd>A clue players can collect: a name, a time, a codename.</dd>
        <dt>Claim</dt>
        <dd>A statement players can flag. Two claims that cannot both be true make a contradiction.</dd>
        <dt>Redaction</dt>
        <dd>Blacks the words out. Players fill the bar with a token.</dd>
        <dt>Glitch tag</dt>
        <dd>A noise on a recording, like [STATIC].</dd>
      </dl>
      {files.length === 0 ? <p className="muted">No files yet. Add the first one below.</p> : null}
      {files.map((file, i) => (
        <FileEditor key={file.key} file={file} index={i} count={files.length} dispatch={dispatch} />
      ))}
      <div className="field">
        <label htmlFor={selectId}>Add a file</label>
        <div className={styles.addFile}>
          <select
            id={selectId}
            className={`select ${styles.addSelect}`}
            value={type}
            onChange={(event) => setType(FILE_TYPES.find((candidate) => candidate === event.target.value) ?? "email")}
          >
            {FILE_TYPES.map((candidate) => (
              <option key={candidate} value={candidate}>
                {FILE_TYPE_SINGULAR[candidate]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: "addFile", fileType: type, seed: newSeed() })}
          >
            Add file
          </button>
        </div>
        <p className="hint-text">A new file starts filled in with an example. Write over it.</p>
      </div>
    </section>
  );
}
