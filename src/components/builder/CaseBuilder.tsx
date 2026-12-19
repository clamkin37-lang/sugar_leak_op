"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
} from "react";
import { loadBuilderDraft, saveBuilderDraft, watchBuilderDraft } from "@/lib/client/builder-storage";
import { clock } from "@/lib/client/files";
import type { GameConfig } from "@/lib/engine/schema";
import { AccusationSection } from "./AccusationSection";
import styles from "./CaseBuilder.module.css";
import { runCheck, type CheckResult } from "./check";
import { CheckPanel } from "./CheckPanel";
import { blankDraft, buildCase, isBlank, nextMarkupIds, reviveDraft, type BuiltCase, type Draft } from "./draft";
import { CheckField, MarkupContext, TextField, type MarkupTools } from "./Fields";
import { FilesSection } from "./FileEditor";
import { OutputPanel, type ShareHandler } from "./OutputPanel";
import { reducer, type Action } from "./reducer";
import { SolutionSection } from "./SolutionSection";

/**
 * The case builder: one long form that writes a case file.
 *
 * The whole draft lives in one reducer. It is saved to this browser as the
 * writer types, checked with the same rules as `npm run check-cases`, and
 * turned into JSON on demand. Nothing leaves the browser unless the page
 * passes `onShare`.
 */

export type { ShareHandler, ShareResult } from "./OutputPanel";

export type CaseBuilderProps = {
  /** The game config (tiers, penalties). It holds no secrets. */
  config: GameConfig;
  /**
   * Optional. Saves a finished case and returns a link to play it. When this
   * is given and the check has no errors, a "Save and get a share link" button
   * appears. Leave it out and the builder only downloads and copies.
   */
  onShare?: ShareHandler;
};

const CHECK_DELAY_MS = 300;
const SAVE_DELAY_MS = 400;

const neverChanges = () => () => {};

/** Lowercase letters, numbers and dashes, the way case ids are written. */
function tidyCaseId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function DetailsSection({ draft, config, dispatch }: { draft: Draft; config: GameConfig; dispatch: Dispatch<Action> }) {
  const tierId = useId();
  const set = (patch: Partial<Draft>) => dispatch({ type: "set", patch });
  const tier = config.tiers.find((candidate) => candidate.id === draft.tier);
  return (
    <section aria-labelledby="builder-details">
      <h2 id="builder-details">Case details</h2>
      <div className={`${styles.cols} ${styles.cols13}`}>
        <TextField
          label="Case id"
          value={draft.id}
          onChange={(id) => set({ id })}
          tidy={tidyCaseId}
          hint="Lowercase letters, numbers and dashes, like mint-ledger. It is also the file name."
        />
        <TextField label="Title" value={draft.title} onChange={(title) => set({ title })} />
      </div>
      <div className={`${styles.cols} ${styles.cols2}`}>
        <div className="field">
          <label htmlFor={tierId}>Tier</label>
          <select id={tierId} className="select" value={draft.tier} onChange={(event) => set({ tier: event.target.value })}>
            {config.tiers.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.label} ({clock(candidate.timeLimitSec)})
              </option>
            ))}
            {tier ? null : <option value={draft.tier}>{draft.tier === "" ? "No tier" : draft.tier} (not a tier in the game)</option>}
          </select>
        </div>
        <TextField
          label="Time limit in seconds (optional)"
          value={draft.timeLimit}
          onChange={(timeLimit) => set({ timeLimit })}
          inputMode="numeric"
          hint={
            tier
              ? `Leave blank to use the tier's ${clock(tier.timeLimitSec)}. Seven minutes is 420.`
              : "Leave blank to use the tier's time. Seven minutes is 420."
          }
        />
      </div>
      <TextField
        label="Briefing"
        rows={4}
        value={draft.briefing}
        onChange={(briefing) => set({ briefing })}
        hint="Two or three plain sentences that set the scene. Players read it before the clock starts. No markup here."
      />
      <CheckField
        label="This case is a draft (a placeholder story)"
        checked={draft.draft}
        onChange={(value) => set({ draft: value })}
      />
    </section>
  );
}

const HINT_LABELS = ["Hint 1 (the gentlest)", "Hint 2", "Hint 3 (the strongest)"];

function HintsSection({ hints, penaltySec, dispatch }: { hints: Draft["hints"]; penaltySec: number; dispatch: Dispatch<Action> }) {
  return (
    <section aria-labelledby="builder-hints">
      <h2 id="builder-hints">Hints</h2>
      <p>
        Up to three nudges, gentlest first. Each one a player opens costs them {penaltySec} seconds. Plain text, no
        markup.
      </p>
      {HINT_LABELS.map((label, i) => (
        <TextField
          key={label}
          label={label}
          rows={2}
          value={hints[i]}
          onChange={(text) => {
            const next: Draft["hints"] = [hints[0], hints[1], hints[2]];
            next[i] = text;
            dispatch({ type: "set", patch: { hints: next } });
          }}
        />
      ))}
    </section>
  );
}

function startingDraft(config: GameConfig): Draft {
  return reviveDraft(loadBuilderDraft()) ?? blankDraft(config);
}

function Editor({ config, onShare }: CaseBuilderProps) {
  const [draft, dispatch] = useReducer(reducer, config, startingDraft);
  const built = useMemo(() => buildCase(draft), [draft]);

  // The check runs a moment after the writer stops typing. The first one runs at once.
  const [checked, setChecked] = useState<{ built: BuiltCase; result: CheckResult } | null>(null);
  const hasChecked = useRef(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        hasChecked.current = true;
        setChecked({ built, result: runCheck(built, config) });
      },
      hasChecked.current ? CHECK_DELAY_MS : 0,
    );
    return () => window.clearTimeout(timer);
  }, [built, config]);

  // Autosave. `saved` turns false when the browser refuses to store the draft.
  const [saved, setSaved] = useState(true);
  // True once another tab has saved the draft. This tab then stops saving, so it cannot write over newer work.
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const opened = useRef(draft);
  const latest = useRef(draft);
  const unsaved = useRef(false);
  const stopped = useRef(false);
  useEffect(() => {
    latest.current = draft;
    // Nothing is written until something changes here. A tab that was only looked at never saves.
    if (draft === opened.current || stopped.current) return;
    unsaved.current = true;
    const timer = window.setTimeout(() => {
      if (stopped.current) return;
      unsaved.current = false;
      setSaved(saveBuilderDraft(draft));
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);
  useEffect(() => {
    // Leaving the page inside the save delay must not lose the last words typed.
    const flush = () => {
      if (unsaved.current && !stopped.current) saveBuilderDraft(latest.current);
    };
    window.addEventListener("pagehide", flush);
    const stopWatching = watchBuilderDraft(() => {
      stopped.current = true;
      setChangedElsewhere(true);
    });
    return () => {
      window.removeEventListener("pagehide", flush);
      stopWatching();
    };
  }, []);

  const { claim, redaction } = nextMarkupIds(draft, built.index);
  const onRedaction = useCallback(
    (id: string, answer: string) => dispatch({ type: "redactionAnswer", id, text: answer, onlyIfEmpty: true }),
    [],
  );
  const tools = useMemo<MarkupTools>(() => ({ ids: { claim, redaction }, onRedaction }), [claim, redaction, onRedaction]);

  return (
    <MarkupContext value={tools}>
      {changedElsewhere ? (
        <div className="notice" role="status">
          <p>
            This draft was changed in another tab or window, so this one has stopped saving. Reload the page to carry
            on from the newest version.
          </p>
          <p>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Reload the page
            </button>
          </p>
        </div>
      ) : (
        <p className={`muted small ${styles.status}`} role="status">
          {saved
            ? "Draft saved in this browser."
            : "This browser will not store the draft. Download the JSON before you leave the page."}
        </p>
      )}
      <div className={styles.layout}>
        <div className={styles.main}>
          <DetailsSection draft={draft} config={config} dispatch={dispatch} />
          <FilesSection files={draft.files} dispatch={dispatch} />
          <HintsSection hints={draft.hints} penaltySec={config.penalties.hint} dispatch={dispatch} />
          <AccusationSection questions={draft.questions} dispatch={dispatch} />
          <SolutionSection
            pairs={draft.pairs}
            questions={draft.questions}
            redactionAnswers={draft.redactionAnswers}
            explanation={draft.explanation}
            closing={draft.closing}
            index={built.index}
            dispatch={dispatch}
          />
        </div>
        <aside className={styles.side}>
          <CheckPanel check={checked ? checked.result : null} stale={checked === null || checked.built !== built} />
        </aside>
        <div className={styles.output}>
          <OutputPanel
            built={built}
            check={checked ? checked.result : null}
            blank={isBlank(draft)}
            config={config}
            dispatch={dispatch}
            onShare={onShare}
          />
        </div>
      </div>
    </MarkupContext>
  );
}

export function CaseBuilder({ config, onShare }: CaseBuilderProps) {
  // False on the server and while the page hydrates, true from then on. The
  // editor starts from the draft saved in this browser, so it only ever
  // renders here, and the server's HTML and the first client render match.
  const inBrowser = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  if (!inBrowser) return <p className="muted">Opening the builder.</p>;
  return <Editor config={config} onShare={onShare} />;
}
