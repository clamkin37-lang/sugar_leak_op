import { toPlainText } from "@/lib/engine/markup";
import type { PublicFile, Rich } from "@/lib/engine/types";
import { FILE_TYPE_SINGULAR, richTexts } from "./files";

/**
 * The notes board: what a player can pin, the shape the board is saved in,
 * and the browser storage for it. It is a notes tool only. Nothing in this
 * file talks to the server, and nothing here has any effect on solving.
 */

export type PinKind = "token" | "statement" | "file";

/** The side of a pin a line is attached to. */
export type PinSide = "top" | "right" | "bottom" | "left";

/** One thing pinned to the board. */
export type PinNode = {
  id: string;
  kind: PinKind;
  text: string;
  /** A smaller second line: who said a statement and in which file, or what sort of file it is. */
  detail?: string;
  x: number;
  y: number;
};

/** One line between two pins. Lines have no direction. */
export type PinEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: PinSide | null;
  targetHandle: PinSide | null;
};

export type PinboardState = { nodes: PinNode[]; edges: PinEdge[] };

/** Something the player can choose in the "Pin something" list. */
export type PinOption = { id: string; kind: PinKind; label: string; text: string; detail?: string };

export type PinOptionGroups = { tokens: PinOption[]; statements: PinOption[]; files: PinOption[] };

export type Box = { x: number; y: number; width: number; height: number };

export const PIN_KIND_LABELS: Record<PinKind, string> = {
  token: "Token",
  statement: "Statement",
  file: "File",
};

export const PIN_SIDES: readonly PinSide[] = ["top", "right", "bottom", "left"];

/** The widest a pin gets on the board, and a fair guess at its height before it is measured. */
export const PIN_MAX_WIDTH = 220;
export const PIN_HEIGHT_GUESS = 96;

const STATEMENT_LABEL_LENGTH = 60;
const MAX_NODES = 200;
const MAX_EDGES = 400;
const MAX_TEXT = 600;
const MAX_COORDINATE = 100000;

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

/**
 * Board ids for the things that can be pinned. The same thing always gets the
 * same id, which is how the list knows what is pinned already. The source text
 * is percent-encoded so an id can never hold a quote or a bracket.
 */
export const pinId = {
  token: (token: string) => `token:${encodeURIComponent(token)}`,
  statement: (claimId: string) => `statement:${encodeURIComponent(claimId)}`,
  file: (fileId: string) => `file:${encodeURIComponent(fileId)}`,
};

/** The id of the line between two pins. It is the same whichever end comes first. */
export function lineId(a: string, b: string): string {
  return a < b ? `line:${a}|${b}` : `line:${b}|${a}`;
}

/** True when a line already joins these two pins, in either direction. */
export function hasLine(edges: readonly { source: string; target: string }[], a: string, b: string): boolean {
  return edges.some(
    (edge) => (edge.source === a && edge.target === b) || (edge.source === b && edge.target === a),
  );
}

function isSide(value: unknown): value is PinSide {
  return typeof value === "string" && (PIN_SIDES as readonly string[]).includes(value);
}

/** Reads a handle id as a side of a pin, or null when it is not one. */
export function toSide(value: unknown): PinSide | null {
  return isSide(value) ? value : null;
}

// ---------------------------------------------------------------------------
// What can be pinned
// ---------------------------------------------------------------------------

function flatten(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function excerpt(text: string, length: number): string {
  if (text.length <= length) return text;
  // Cut at the limit, and drop a trailing full stop or comma so the dots do not pile up.
  return `${text.slice(0, length).replace(/[\s.,;:!?]+$/, "")}...`;
}

/**
 * The markup texts of a file that can hold statements, in reading order.
 * In a chat log each message also carries who said it.
 */
function statementSources(file: PublicFile): { rich: Rich; speaker?: string }[] {
  if (file.type === "chat") return file.messages.map((message) => ({ rich: message.text, speaker: message.author }));
  return richTexts(file).map((rich) => ({ rich }));
}

/**
 * Everything the player can pin right now: the tokens in the evidence tray,
 * every statement in the open files, and the open files themselves.
 */
export function pinOptions(files: readonly PublicFile[], tray: readonly string[]): PinOptionGroups {
  const seen = new Set<string>();
  const fresh = (id: string): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };

  const tokens: PinOption[] = [];
  for (const token of tray) {
    const id = pinId.token(token);
    if (token.trim() !== "" && fresh(id)) tokens.push({ id, kind: "token", label: token, text: token });
  }

  const statements: PinOption[] = [];
  for (const file of files) {
    for (const { rich, speaker } of statementSources(file)) {
      for (const segment of rich) {
        if (segment.k !== "claim") continue;
        const text = flatten(toPlainText(segment.c));
        const id = pinId.statement(segment.id);
        if (text === "" || !fresh(id)) continue;
        statements.push({
          id,
          kind: "statement",
          label: `${file.title}: ${excerpt(text, STATEMENT_LABEL_LENGTH)}`,
          text,
          detail: speaker ? `${speaker}, ${file.title}` : file.title,
        });
      }
    }
  }

  const fileOptions: PinOption[] = [];
  for (const file of files) {
    const id = pinId.file(file.id);
    if (!fresh(id)) continue;
    fileOptions.push({
      id,
      kind: "file",
      label: file.title,
      text: file.title,
      detail: FILE_TYPE_SINGULAR[file.type],
    });
  }

  return { tokens, statements, files: fileOptions };
}

// ---------------------------------------------------------------------------
// Where a new pin goes
// ---------------------------------------------------------------------------

/** Room left around every new pin, so the dots of two neighbours are never crowded together. */
const SPOT_GAP = 40;
const VIEW_MARGIN = 16;
const SCAN_STEP = 8;
const CASCADE_STEP = 24;
const CASCADE_LENGTH = 6;
const LINE_HEIGHT = 20;
const CHARACTERS_PER_LINE = 28;

/** A fair guess at how tall a pin will be, before the browser has measured it. */
export function guessPinHeight(text: string, hasDetail: boolean): number {
  const lines = Math.max(1, Math.ceil(text.length / CHARACTERS_PER_LINE));
  return 56 + (lines - 1) * LINE_HEIGHT + (hasDetail ? 19 : 0);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Picks the spot for a new pin: the first free place in the part of the board
 * the player can see, reading left to right and top to bottom, with room left
 * around it. When the view is full, new pins step down and right from the
 * corner so none sits exactly on another.
 */
export function nextPinPosition(
  taken: readonly Box[],
  view: Box,
  height: number = PIN_HEIGHT_GUESS,
): { x: number; y: number } {
  const left = Math.round(view.x + VIEW_MARGIN);
  const top = Math.round(view.y + VIEW_MARGIN);
  const bottom = view.y + view.height - VIEW_MARGIN;
  const columnWidth = PIN_MAX_WIDTH + SPOT_GAP;
  const columns = Math.max(1, Math.floor((view.width - VIEW_MARGIN * 2 + SPOT_GAP) / columnWidth));

  for (let y = top; y === top || y + height <= bottom; y += SCAN_STEP) {
    for (let column = 0; column < columns; column += 1) {
      const x = left + column * columnWidth;
      const room: Box = {
        x: x - SPOT_GAP,
        y: y - SPOT_GAP,
        width: PIN_MAX_WIDTH + SPOT_GAP * 2,
        height: height + SPOT_GAP * 2,
      };
      if (!taken.some((box) => overlaps(room, box))) return { x, y };
    }
  }

  const step = (taken.length % CASCADE_LENGTH) * CASCADE_STEP;
  return { x: left + step, y: top + step };
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

const PREFIX = "osl.";
const BOARD_PREFIX = "pinboard.";
const SAVE_DELAY_MS = 300;

/** The storage key for one board: one per play date, tier and case. */
export function pinboardKey(date: string, tier: string, caseId: string): string {
  return `${BOARD_PREFIX}${date}.${tier}.${caseId}`;
}

// Guarded the same way as storage.ts, because storage can be blocked or full.
function read(key: string): string | null {
  try {
    return window.localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, value);
  } catch {
    // Storage is unavailable. The board still works for this page view.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coordinate(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(Math.max(-MAX_COORDINATE, Math.min(MAX_COORDINATE, value)));
}

function cleanNodes(value: unknown): PinNode[] {
  if (!Array.isArray(value)) return [];
  const nodes: PinNode[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (nodes.length >= MAX_NODES) break;
    if (!isRecord(item)) continue;
    const { id, kind, text, detail } = item;
    const x = coordinate(item.x);
    const y = coordinate(item.y);
    if (typeof id !== "string" || id === "" || seen.has(id)) continue;
    if (kind !== "token" && kind !== "statement" && kind !== "file") continue;
    if (typeof text !== "string" || text.trim() === "" || x === null || y === null) continue;
    seen.add(id);
    const node: PinNode = { id, kind, text: text.slice(0, MAX_TEXT), x, y };
    if (typeof detail === "string" && detail.trim() !== "") node.detail = detail.slice(0, MAX_TEXT);
    nodes.push(node);
  }
  return nodes;
}

function cleanEdges(value: unknown, nodes: readonly PinNode[]): PinEdge[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(nodes.map((node) => node.id));
  const edges: PinEdge[] = [];
  for (const item of value) {
    if (edges.length >= MAX_EDGES) break;
    if (!isRecord(item)) continue;
    const { source, target } = item;
    if (typeof source !== "string" || typeof target !== "string" || source === target) continue;
    if (!known.has(source) || !known.has(target) || hasLine(edges, source, target)) continue;
    edges.push({
      id: lineId(source, target),
      source,
      target,
      sourceHandle: toSide(item.sourceHandle),
      targetHandle: toSide(item.targetHandle),
    });
  }
  return edges;
}

/**
 * Tidies a board before it is saved or shown: drops anything malformed, pins
 * with a repeated id, and lines whose ends are missing. Never throws.
 */
export function cleanPinboard(value: unknown): PinboardState {
  if (!isRecord(value)) return { nodes: [], edges: [] };
  const nodes = cleanNodes(value.nodes);
  return { nodes, edges: cleanEdges(value.edges, nodes) };
}

/**
 * Loads the saved board, or an empty one. `run` is the start time of the
 * current run: a board saved during an earlier run of the same case is left
 * behind, the same way the evidence tray starts empty on a new run.
 */
export function loadPinboard(key: string, run: number): PinboardState {
  const raw = read(key);
  if (raw === null) return { nodes: [], edges: [] };
  try {
    const saved: unknown = JSON.parse(raw);
    if (!isRecord(saved) || saved.run !== run) return { nodes: [], edges: [] };
    return cleanPinboard(saved);
  } catch {
    return { nodes: [], edges: [] };
  }
}

function serialize(run: number, state: PinboardState): string | null {
  const board = cleanPinboard(state);
  if (board.nodes.length === 0) return null;
  return JSON.stringify({ v: 1, run, nodes: board.nodes, edges: board.edges });
}

/** Saves the board now. An empty board removes the entry. */
export function savePinboard(key: string, run: number, state: PinboardState): void {
  write(key, serialize(run, state));
}

export type PinboardSaver = {
  /** Queues a save. Calls in quick succession collapse into one write. */
  schedule: (state: PinboardState) => void;
  /** Writes anything still queued, right away. */
  flush: () => void;
};

/**
 * A debounced writer for one board. Dragging a pin changes the board many
 * times a second, so writes wait for a short pause. Call flush() when the
 * board goes away or the page is hidden.
 */
export function createPinboardSaver(key: string, run: number, delayMs: number = SAVE_DELAY_MS): PinboardSaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let queued: PinboardState | null = null;
  // The last thing written, so that selecting a pin or a line does not write the same board again.
  let written: string | null | undefined;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (queued === null) return;
    const next = serialize(run, queued);
    queued = null;
    if (next === written) return;
    written = next;
    write(key, next);
  };

  return {
    schedule(state) {
      queued = state;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
  };
}
