import { Howl, Howler } from "howler";
import { sfx, type SfxName } from "./sfx";

/**
 * The real player behind sfx.play(). One MP3 per sound in public/sfx/
 * (see public/sfx/README.md). A missing or broken file just stays silent.
 *
 * Sounds only follow the events the game already announces through sfx.play().
 * Nothing here listens to hovering or knows which clue is right.
 */

/** One entry per sound. The type keeps this list in step with the SfxName union. */
const VOLUME: Record<SfxName, number> = {
  "folder-open": 0.5,
  "paper-shuffle": 0.5,
  "search-type": 0.4,
  "redaction-reveal": 0.5,
  "flag-correct": 0.5,
  "flag-wrong": 0.5,
  tick: 0.25,
  "case-solved": 0.5,
};

const NAMES = Object.keys(VOLUME) as SfxName[];

/** Events that count as the visitor interacting with the page. */
const GESTURES = ["pointerup", "touchend", "click", "keydown"] as const;

/** A sound whose file arrives this long after it was asked for is no longer feedback, so it is dropped. */
const LATE_MS = 1500;

/** The game asks for a tick once a second. Requests closer together than this are the same second, asked for twice. */
const TICK_GAP_MS = 700;
/** This long without a tick request means the clock has stopped. */
const TICK_GRACE_MS = 1500;
/** A tick file at least this long is a ticking track. It runs on by itself instead of being played once a second. */
const TICK_TRACK_SEC = 0.75;

const howls = new Map<SfxName, Howl>();
/** Sounds whose file is missing or will not decode. They are not asked for again on this page. */
const dead = new Set<SfxName>();
/** When a sound was last asked for while its file was still downloading. */
const asked = new Map<SfxName, number>();
/** Sounds handed to Howler that have not started yet. */
const waiting = new Set<SfxName>();

let booted = false;
let primed = false;
let warmed = false;
/** When the last tick request was taken. */
let tickAt = Number.NEGATIVE_INFINITY;
/** A timer that is pending for as long as the game keeps asking for ticks. */
let tickWatch: number | undefined;

function bury(name: SfxName): void {
  dead.add(name);
  asked.delete(name);
  waiting.delete(name);
  const howl = howls.get(name);
  howls.delete(name);
  try {
    howl?.unload();
  } catch {
    // Nothing to clean up.
  }
}

/** Once one file has loaded the folder is clearly in place, so the rest are fetched ahead of use. */
function warm(): void {
  if (warmed || sfx.isMuted()) return;
  warmed = true;
  for (const name of NAMES) load(name);
}

/** Returns the Howl for a sound, creating it (and starting its download) the first time. */
function load(name: SfxName): Howl | null {
  if (dead.has(name)) return null;
  const existing = howls.get(name);
  if (existing) return existing;
  try {
    const howl: Howl = new Howl({
      src: [`/sfx/${name}.mp3`],
      volume: VOLUME[name],
      onload: () => {
        const at = asked.get(name);
        asked.delete(name);
        if (at !== undefined && performance.now() - at <= LATE_MS && !sfx.isMuted()) start(name, howl);
        warm();
      },
      onplay: (id) => {
        waiting.delete(name);
        // Sound was switched off, or the clock stopped, while this one was on its way.
        if (sfx.isMuted() || (name === "tick" && tickWatch === undefined)) howl.stop(id);
      },
      onplayerror: () => {
        waiting.delete(name);
      },
      onend: () => {
        // A ticking track runs on without a gap for as long as the game keeps asking for ticks.
        if (name === "tick" && tickWatch !== undefined && howl.duration() >= TICK_TRACK_SEC) start(name, howl);
      },
      // Missing file or bad audio. Stay silent and do not try again.
      onloaderror: () => bury(name),
    });
    howls.set(name, howl);
    return howl;
  } catch {
    dead.add(name);
    return null;
  }
}

function start(name: SfxName, howl: Howl): void {
  // A sound that is waiting to start is not started twice, so nothing piles up and fires all at once.
  if (waiting.has(name)) return;
  waiting.add(name);
  howl.play();
}

function hushTick(): void {
  window.clearTimeout(tickWatch);
  tickWatch = undefined;
  asked.delete("tick");
  const tick = howls.get("tick");
  if (tick?.playing()) tick.stop();
}

function play(name: SfxName): void {
  // No click, tap or key press yet: the browser would refuse, so skip it instead of queueing.
  if (!primed) return;
  const howl = load(name);
  if (!howl) return;

  if (name === "tick") {
    const now = performance.now();
    // Two parts of the screen may each announce the same second.
    if (now - tickAt < TICK_GAP_MS) return;
    tickAt = now;
    // Whatever is still ticking is cut off once the game stops asking.
    window.clearTimeout(tickWatch);
    tickWatch = window.setTimeout(hushTick, TICK_GRACE_MS);
    // Never stack ticks: one at a time.
    if (howl.playing()) return;
  }
  // The clock stops when the case is solved.
  if (name === "case-solved") hushTick();

  if (howl.state() !== "loaded") {
    // Still downloading. It plays when it lands, if that is soon enough to make sense.
    asked.set(name, performance.now());
    return;
  }
  start(name, howl);
}

/**
 * Browsers only let a page start audio after a click, tap or key press.
 * The first one that arrives while sound is on is where Howler is set up:
 * it creates its audio context there and unlocks it on that same gesture.
 */
function prime(fromGesture: boolean): void {
  if (primed || sfx.isMuted()) return;
  const activation: UserActivation | undefined = navigator.userActivation;
  // Older browsers cannot say whether the page was activated, so there only a real event counts.
  if (activation ? !activation.hasBeenActive : !fromGesture) return;
  primed = true;
  for (const type of GESTURES) window.removeEventListener(type, onGesture, true);

  // Making the first Howl creates Howler's audio context. It is also a head
  // start on loading: the game's first sound now, the rest once it has loaded.
  load(NAMES[0]);

  // Safari starts audio only from inside the gesture itself. Howler hooks the
  // gestures that come after this point, so the one under way gets a nudge here.
  try {
    const ctx: AudioContext | null = Howler.ctx;
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch {
    // No Web Audio. Howler falls back on its own.
  }
}

function onGesture(event: Event): void {
  if (event.isTrusted) prime(true);
}

/**
 * Plugs the real player into sfx. Safe to call more than once, and on the
 * server (where it does nothing).
 */
export function bootSound(): void {
  if (booted || typeof window === "undefined") return;
  booted = true;
  sfx.install(play);
  for (const type of GESTURES) {
    window.addEventListener(type, onGesture, { capture: true, passive: true });
  }
  // The visitor may already have clicked before this code arrived (a link from the home page).
  prime(false);
}

/**
 * Call right after sfx.setMuted(), from the click handler that flipped it.
 * Off: cuts whatever is still sounding. On: lets audio start on this click
 * instead of waiting for the next one.
 */
export function syncSound(): void {
  if (typeof window === "undefined") return;
  if (sfx.isMuted()) {
    asked.clear();
    hushTick();
    for (const howl of howls.values()) {
      if (howl.playing()) howl.stop();
    }
  } else {
    prime(true);
  }
}

// Boot as soon as this module loads in the browser. The player is then in place
// before any screen mounts, so the first sound of a run (the folder sound on
// Start) is not lost when the sound switch only appears later.
if (typeof window !== "undefined") {
  try {
    bootSound();
  } catch {
    // Sound is optional. The game must load without it.
  }
}
