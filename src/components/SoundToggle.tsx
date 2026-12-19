"use client";

import { useEffect, useSyncExternalStore } from "react";
import { sfx } from "@/lib/client/sfx";
import { bootSound, syncSound } from "@/lib/client/sound";
import styles from "./SoundToggle.module.css";

/**
 * The sound switch for the game's status bar. It says "Sound on" or
 * "Sound off" in words, and the choice is remembered on this device.
 */

// Every toggle on the page follows the same switch.
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readMuted = () => sfx.isMuted();
// The server cannot see the saved choice. It renders "Sound on" and the browser corrects it after hydration.
const readMutedOnServer = () => false;

export type SoundToggleProps = {
  /** "button" is a small outline button (the default). "link" looks like a text link. */
  variant?: "button" | "link";
};

export function SoundToggle({ variant = "button" }: SoundToggleProps) {
  const muted = useSyncExternalStore(subscribe, readMuted, readMutedOnServer);

  useEffect(() => {
    bootSound();
  }, []);

  function toggle() {
    sfx.setMuted(!muted);
    syncSound();
    for (const listener of listeners) listener();
  }

  return (
    <button
      type="button"
      className={variant === "link" ? `btn-link ${styles.link}` : `btn ${styles.button}`}
      aria-pressed={!muted}
      onClick={toggle}
    >
      {muted ? "Sound off" : "Sound on"}
    </button>
  );
}
