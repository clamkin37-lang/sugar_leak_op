import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { sfx } from "./sfx";
import { bootSound } from "./sound";

/** The shortest gap between two typing sounds. */
const GAP_MS = 90;

/** True for a key press that types a character. */
function typesCharacter(event: KeyboardEvent): boolean {
  // A held key repeats many times a second. One press, one sound.
  if (event.repeat) return false;
  // Shortcuts like Ctrl+A or Cmd+V are not typing. Ctrl with Alt is AltGr, which is.
  if (event.metaKey || (event.ctrlKey && !event.altKey)) return false;
  // Letters, digits, punctuation and space have a one character name. Enter, Tab, arrows and the like do not.
  if (event.key.length === 1) return true;
  // Phone keyboards and input methods hide the letter behind one of these names.
  return event.key === "Unidentified" || event.key === "Process";
}

/**
 * Returns a keydown handler for the search box. It plays the typing sound for
 * keys that type a character, at most once every 90ms.
 *
 *   const onKeyDown = useTypingSound();
 *   <input onKeyDown={onKeyDown} ... />
 */
export function useTypingSound(): (event: KeyboardEvent) => void {
  const lastAt = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    bootSound();
  }, []);

  return useCallback((event: KeyboardEvent) => {
    if (!typesCharacter(event)) return;
    const now = performance.now();
    if (now - lastAt.current < GAP_MS) return;
    lastAt.current = now;
    sfx.play("search-type");
  }, []);
}
