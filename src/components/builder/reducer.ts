import type { FileType } from "@/lib/engine/schema";
import { copyFile, newFile, type Draft, type DraftFile, type FilePatch } from "./draft";

/**
 * Every change to the builder's draft goes through this one reducer.
 * Actions that create list items carry a `seed` made in the event handler, so
 * the reducer itself stays pure.
 */
export type Action =
  /** Changes top level fields: details, hints, questions, contradictions and so on. */
  | { type: "set"; patch: Partial<Draft> }
  /** Swaps in a whole draft: load, example, start over. */
  | { type: "replace"; draft: Draft }
  | { type: "file"; key: string; patch: FilePatch }
  | { type: "addFile"; fileType: FileType; seed: string }
  | { type: "moveFile"; key: string; by: -1 | 1 }
  | { type: "copyFile"; key: string; seed: string }
  | { type: "deleteFile"; key: string }
  /** Sets a redaction's accepted answers. `onlyIfEmpty` never overwrites what the writer typed. */
  | { type: "redactionAnswer"; id: string; text: string; onlyIfEmpty?: boolean };

/** Moves one item up (-1) or down (1). Returns the same list when it cannot move. */
export function move<T>(items: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function reducer(draft: Draft, action: Action): Draft {
  switch (action.type) {
    case "set":
      return { ...draft, ...action.patch };
    case "replace":
      return action.draft;
    case "file":
      return {
        ...draft,
        files: draft.files.map((file) =>
          // The patch only ever holds fields of this file's own type.
          file.key === action.key ? ({ ...file, ...action.patch } as DraftFile) : file,
        ),
      };
    case "addFile": {
      const used = new Set(draft.files.map((file) => file.id.trim()));
      return { ...draft, files: [...draft.files, newFile(action.fileType, used, action.seed)] };
    }
    case "moveFile":
      return {
        ...draft,
        files: move(
          draft.files,
          draft.files.findIndex((file) => file.key === action.key),
          action.by,
        ),
      };
    case "copyFile": {
      const at = draft.files.findIndex((file) => file.key === action.key);
      if (at === -1) return draft;
      const files = [...draft.files];
      files.splice(at + 1, 0, copyFile(draft.files[at], draft, action.seed));
      return { ...draft, files };
    }
    case "deleteFile":
      return { ...draft, files: draft.files.filter((file) => file.key !== action.key) };
    case "redactionAnswer": {
      const answers = draft.redactionAnswers;
      const current = Object.hasOwn(answers, action.id) ? answers[action.id] : "";
      if (action.onlyIfEmpty && current.trim() !== "") return draft;
      return { ...draft, redactionAnswers: { ...answers, [action.id]: action.text } };
    }
  }
}
