import { storage } from "./storage";

/**
 * Sound effects. The names match the files Nyla drops into public/sfx/
 * (see public/sfx/README.md). The real player lives in sound.ts and plugs
 * itself in here when a game screen loads. Before that, and whenever sound
 * is off, every call is a safe no-op, so game code can call it at any time.
 */

export type SfxName =
  | "folder-open"
  | "paper-shuffle"
  | "search-type"
  | "redaction-reveal"
  | "flag-correct"
  | "flag-wrong"
  | "tick"
  | "case-solved";

type Player = (name: SfxName) => void;

let player: Player | null = null;
let muted: boolean | null = null;

export const sfx = {
  /** Installs the real player. Called once, by bootSound() in sound.ts. */
  install(next: Player): void {
    player = next;
  },
  isMuted(): boolean {
    if (muted === null) muted = typeof window === "undefined" ? false : storage.getMuted();
    return muted;
  },
  setMuted(next: boolean): void {
    muted = next;
    storage.setMuted(next);
  },
  /** Plays a sound if one is installed and sound is on. Never throws. */
  play(name: SfxName): void {
    if (!player || sfx.isMuted()) return;
    try {
      player(name);
    } catch {
      // A missing or broken sound must never interrupt play.
    }
  },
};
