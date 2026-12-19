/**
 * Where the case builder keeps its draft in the browser. One draft per browser,
 * under its own key, so it never touches the game's saved runs.
 * Every read and write is guarded, because storage can be blocked or full.
 */

const KEY = "osl.builder.draft";

/** The saved draft as plain data, or null when there is none. The caller checks its shape. */
export function loadBuilderDraft(): unknown {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/** Saves the draft. Returns false when the browser would not store it. */
export function saveBuilderDraft(draft: unknown): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearBuilderDraft(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Storage is unavailable, so there is nothing to clear.
  }
}

/**
 * Calls back when another tab or window saves or clears the draft. The browser
 * never reports a page's own writes this way. Returns a function that stops listening.
 */
export function watchBuilderDraft(onChange: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === KEY) onChange();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
