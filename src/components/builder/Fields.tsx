"use client";

import { createContext, useContext, useId, useRef, useState } from "react";
import styles from "./CaseBuilder.module.css";
import { applyEdit, MARKUP_BUTTONS, planMarkup, type MarkupKind, type NextIds } from "./markup-insert";

/**
 * Small form pieces shared by the builder's sections: a text field with its
 * label above it, the row of markup buttons, a checkbox and an inline
 * "are you sure" step.
 */

export type MarkupTools = {
  ids: NextIds;
  /** Called when words were blacked out, so the solution can remember what they were. */
  onRedaction: (id: string, answer: string) => void;
};

export const MarkupContext = createContext<MarkupTools>({
  ids: { claim: "c1", redaction: "r1" },
  onRedaction: () => {},
});

/** The four markup buttons. Pressing one never takes the focus out of the text field. */
export function MarkupButtons({ fieldName, onPress }: { fieldName: string; onPress: (kind: MarkupKind) => void }) {
  return (
    <span className={styles.markup} role="group" aria-label={`Markup for ${fieldName}`}>
      {MARKUP_BUTTONS.map((button) => (
        <button
          key={button.kind}
          type="button"
          className={`btn ${styles.markupBtn}`}
          // Keeps the cursor and the selection where they are in the field.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPress(button.kind)}
        >
          {button.label}
        </button>
      ))}
    </span>
  );
}

type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: React.ReactNode;
  /** A textarea with this many rows. Leave out for a one-line field. */
  rows?: number;
  /** Show the markup buttons above the field. */
  markup?: boolean;
  /** Cleans the value up when the writer leaves the field, like capitals for a file id. */
  tidy?: (value: string) => string;
  placeholder?: string;
  inputMode?: "numeric";
};

export function TextField({ label, value, onChange, hint, rows, markup, tidy, placeholder, inputMode }: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const inputRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // A field nobody has clicked into reports its cursor at the start, so markup goes at the end instead.
  const touched = useRef(false);
  const tools = useContext(MarkupContext);

  const press = (kind: MarkupKind) => {
    const el = rows ? areaRef.current : inputRef.current;
    if (!el) return;
    const tail = el.value.length;
    const from = touched.current ? (el.selectionStart ?? tail) : tail;
    const to = touched.current ? (el.selectionEnd ?? tail) : tail;
    const edit = planMarkup(el.value, from, to, kind, tools.ids);
    applyEdit(el, edit, onChange);
    touched.current = true;
    if (edit.redaction) tools.onRedaction(edit.redaction.id, edit.redaction.answer);
  };

  const shared = {
    id,
    className: "input",
    value,
    placeholder,
    "aria-describedby": hint ? hintId : undefined,
    onFocus: () => {
      touched.current = true;
    },
    onBlur: tidy
      ? () => {
          const clean = tidy(value);
          if (clean !== value) onChange(clean);
        }
      : undefined,
  };

  return (
    <div className="field">
      <div className={styles.labelRow}>
        <label htmlFor={id} className={styles.fieldLabel}>
          {label}
        </label>
        {markup ? <MarkupButtons fieldName={label} onPress={press} /> : null}
      </div>
      {rows ? (
        <textarea
          {...shared}
          className={`input ${styles.area}`}
          ref={areaRef}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          {...shared}
          ref={inputRef}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint ? (
        <p className="hint-text" id={hintId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        className={styles.checkBox}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

/**
 * A button that asks once more, in place, before it does something that cannot be undone.
 * `link` draws the first step as a link instead of a button.
 */
export function ConfirmButton({
  label,
  question,
  confirmLabel,
  onConfirm,
  link,
}: {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  link?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={link ? `btn-link ${styles.linkBtn}` : "btn"} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className={styles.confirm} role="group" aria-label={question}>
      <span>{question}</span>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="btn" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
