"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent, KeyboardEvent, MouseEvent } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  ConnectionMode,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
} from "@xyflow/react";
import type {
  AriaLabelConfig,
  Connection,
  DefaultEdgeOptions,
  Edge,
  FitViewOptions,
  IsValidConnection,
  Node,
  NodeProps,
  NodeTypes,
  OnEdgesChange,
  OnNodesChange,
} from "@xyflow/react";
// React Flow's own stylesheet. It needs it to lay out the board.
import "@xyflow/react/dist/style.css";
import {
  PIN_KIND_LABELS,
  PIN_MAX_WIDTH,
  createPinboardSaver,
  guessPinHeight,
  hasLine,
  lineId,
  loadPinboard,
  nextPinPosition,
  pinOptions,
  pinboardKey,
  toSide,
} from "@/lib/client/pinboard";
import type { Box, PinEdge, PinKind, PinNode, PinOption, PinSide, PinboardState } from "@/lib/client/pinboard";
import { useGame } from "./GameProvider";
import styles from "./Pinboard.module.css";

type PinData = { kind: PinKind; text: string; detail?: string };
type PinFlowNode = Node<PinData, "pin">;
type PinFlowEdge = Edge;
type FlowBoard = { nodes: PinFlowNode[]; edges: PinFlowEdge[] };

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;

/** "Fit" shows every pin, and never zooms in past normal size. */
const FIT_OPTIONS: FitViewOptions = { padding: "24px", maxZoom: 1 };

/** Straight lines, with a wide invisible band around each so it is easy to select. */
const EDGE_OPTIONS: DefaultEdgeOptions = { type: "straight", interactionWidth: 28 };

const HANDLES: { side: PinSide; position: Position }[] = [
  { side: "top", position: Position.Top },
  { side: "right", position: Position.Right },
  { side: "bottom", position: Position.Bottom },
  { side: "left", position: Position.Left },
];

/** What a screen reader hears on the board. React Flow's own wording says "node" and "edge". */
const ARIA_LABELS: Partial<AriaLabelConfig> = {
  "node.a11yDescription.default":
    "Press Enter or Space to select this pin. Then use the arrow keys to move it, or Delete to remove it.",
  "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }) =>
    `Moved the pin ${direction}. It is now at ${x}, ${y}.`,
  "edge.a11yDescription.default":
    "Press Enter or Space to select this line. Then press Delete to remove it.",
};

function toFlowNode(pin: PinNode): PinFlowNode {
  return {
    id: pin.id,
    type: "pin",
    position: { x: pin.x, y: pin.y },
    data: { kind: pin.kind, text: pin.text, detail: pin.detail },
    ariaLabel: `${PIN_KIND_LABELS[pin.kind]}: ${pin.text}`,
  };
}

function toFlowEdge(line: PinEdge, nodes: readonly PinFlowNode[]): PinFlowEdge {
  const name = (id: string) => nodes.find((node) => node.id === id)?.data.text ?? "a pin";
  return {
    id: line.id,
    source: line.source,
    target: line.target,
    sourceHandle: line.sourceHandle,
    targetHandle: line.targetHandle,
    ariaLabel: `Line from ${name(line.source)} to ${name(line.target)}`,
  };
}

function toFlowBoard(state: PinboardState): FlowBoard {
  const nodes = state.nodes.map(toFlowNode);
  return { nodes, edges: state.edges.map((line) => toFlowEdge(line, nodes)) };
}

/** The part of the board worth keeping: ids, kinds, text and positions. */
function toSavedBoard(board: FlowBoard): PinboardState {
  return {
    nodes: board.nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      text: node.data.text,
      detail: node.data.detail,
      x: node.position.x,
      y: node.position.y,
    })),
    edges: board.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: toSide(edge.sourceHandle),
      targetHandle: toSide(edge.targetHandle),
    })),
  };
}

function nodeBox(node: PinFlowNode): Box {
  return {
    x: node.position.x,
    y: node.position.y,
    width: node.measured?.width ?? PIN_MAX_WIDTH,
    height: node.measured?.height ?? guessPinHeight(node.data.text, Boolean(node.data.detail)),
  };
}

function deselected<Item extends { selected?: boolean }>(items: Item[]): Item[] {
  return items.some((item) => item.selected)
    ? items.map((item) => (item.selected ? { ...item, selected: false } : item))
    : items;
}

const noSubscription = () => () => {};

/**
 * False on the server and while the server's HTML is being hydrated, true
 * after. The saved board is read only once this is true, so what the browser
 * has stored can never disagree with the HTML the server sent.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

const RemovePinContext = createContext<(id: string) => void>(() => {});

function PinNodeView({ id, data }: NodeProps<PinFlowNode>) {
  const removePin = useContext(RemovePinContext);

  const onRemove = (event: MouseEvent<HTMLButtonElement>) => {
    // Keep the click from also selecting the pin that is about to go.
    event.stopPropagation();
    removePin(id);
  };

  return (
    <div className={styles.pin}>
      <div className={styles.pinHead}>
        <span className={styles.pinKind}>{PIN_KIND_LABELS[data.kind]}</span>
        <button type="button" className={`btn-link nodrag nopan ${styles.pinRemove}`} onClick={onRemove}>
          Remove
        </button>
      </div>
      <p className={styles.pinText}>{data.text}</p>
      {data.detail ? <p className={styles.pinDetail}>{data.detail}</p> : null}
      {HANDLES.map(({ side, position }) => (
        <Handle key={side} id={side} type="source" position={position} />
      ))}
    </div>
  );
}

// Defined once, outside any component, so React Flow never sees a new object.
const nodeTypes: NodeTypes = { pin: PinNodeView };

function ZoomButtons() {
  const flow = useReactFlow();
  const zoom = useViewportStore((state) => state.transform[2]);
  const atMax = zoom >= MAX_ZOOM;
  const atMin = zoom <= MIN_ZOOM;

  // aria-disabled, not disabled, so a button keeps the keyboard focus when it reaches its limit.
  return (
    <div className="btn-row">
      <button
        type="button"
        className="btn"
        aria-disabled={atMax}
        onClick={() => {
          if (!atMax) void flow.zoomIn();
        }}
      >
        Zoom in
      </button>
      <button
        type="button"
        className="btn"
        aria-disabled={atMin}
        onClick={() => {
          if (!atMin) void flow.zoomOut();
        }}
      >
        Zoom out
      </button>
      <button type="button" className="btn" onClick={() => void flow.fitView(FIT_OPTIONS)}>
        Fit
      </button>
    </div>
  );
}

function OptionList({ options, pinned, empty }: { options: PinOption[]; pinned: Set<string>; empty: string }) {
  if (options.length === 0) {
    return (
      <option value="" disabled>
        {empty}
      </option>
    );
  }
  return options.map((option) => {
    const isPinned = pinned.has(option.id);
    return (
      <option key={option.id} value={option.id} disabled={isPinned}>
        {isPinned ? `${option.label} (pinned)` : option.label}
      </option>
    );
  });
}

function Board({ storageKey, runMark }: { storageKey: string; runMark: number }) {
  const { game, tray } = useGame();
  const flow = useReactFlow<PinFlowNode, PinFlowEdge>();
  const [board, setBoard] = useState<FlowBoard>(() => toFlowBoard(loadPinboard(storageKey, runMark)));
  const [saver] = useState(() => createPinboardSaver(storageKey, runMark));
  // Fit the saved pins into view once. An empty board starts at normal size.
  const [fitOnOpen] = useState(() => board.nodes.length > 0);
  const [choice, setChoice] = useState("");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [status, setStatus] = useState("");
  const canvasRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"select" | "clear" | null>(null);
  const selectId = useId();
  const confirmId = useId();

  // Save on every change. The saver waits for a short pause before it writes.
  useEffect(() => {
    saver.schedule(toSavedBoard(board));
  }, [saver, board]);

  // Write straight away when the board or the page goes away.
  useEffect(() => {
    const onPageHide = () => saver.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saver.flush();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      saver.flush();
    };
  }, [saver]);

  // After the inline "Clear board?" question closes, put the keyboard focus somewhere useful.
  useEffect(() => {
    if (confirmingClear || focusNext.current === null) return;
    const target = focusNext.current === "select" ? selectRef.current : clearRef.current;
    focusNext.current = null;
    target?.focus();
  }, [confirmingClear]);

  const files = game?.files;
  const groups = useMemo(() => pinOptions(files ?? [], tray), [files, tray]);
  const pinned = useMemo(() => new Set(board.nodes.map((node) => node.id)), [board.nodes]);
  const chosen = [...groups.tokens, ...groups.statements, ...groups.files].find(
    (option) => option.id === choice && !pinned.has(option.id),
  );
  const hasSelectedLine = board.edges.some((edge) => edge.selected);
  const isEmpty = board.nodes.length === 0;

  const onNodesChange: OnNodesChange<PinFlowNode> = useCallback(
    (changes) => setBoard((prev) => ({ ...prev, nodes: changes.applyTo(prev.nodes) })),
    [],
  );

  const onEdgesChange: OnEdgesChange<PinFlowEdge> = useCallback(
    (changes) => setBoard((prev) => ({ ...prev, edges: changes.applyTo(prev.edges) })),
    [],
  );

  // One line per pair of pins, and never from a pin to itself.
  const isValidConnection: IsValidConnection<PinFlowEdge> = useCallback(
    (connection) =>
      connection.source !== connection.target && !hasLine(board.edges, connection.source, connection.target),
    [board.edges],
  );

  const onConnect = useCallback((connection: Connection) => {
    const { source, target } = connection;
    setBoard((prev) => {
      if (source === target || hasLine(prev.edges, source, target)) return prev;
      const line: PinEdge = {
        id: lineId(source, target),
        source,
        target,
        sourceHandle: toSide(connection.sourceHandle),
        targetHandle: toSide(connection.targetHandle),
      };
      return { ...prev, edges: [...prev.edges, toFlowEdge(line, prev.nodes)] };
    });
    setStatus("Line added.");
  }, []);

  const removePin = useCallback((id: string) => {
    setBoard((prev) => ({
      nodes: prev.nodes.filter((node) => node.id !== id),
      edges: prev.edges.filter((edge) => edge.source !== id && edge.target !== id),
    }));
    setStatus("Pin removed.");
  }, []);

  const removeSelectedLines = () => {
    if (!hasSelectedLine) return;
    setBoard((prev) => ({ ...prev, edges: prev.edges.filter((edge) => !edge.selected) }));
    setStatus("Line removed.");
  };

  /** The part of the board that is on screen, in board coordinates. */
  const visibleBox = (): Box => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, width: 640, height: 400 };
    const start = flow.screenToFlowPosition({ x: rect.left, y: rect.top });
    const end = flow.screenToFlowPosition({ x: rect.right, y: rect.bottom });
    return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y };
  };

  const onPin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chosen) return;
    const view = visibleBox();
    setBoard((prev) => {
      if (prev.nodes.some((node) => node.id === chosen.id)) return prev;
      const height = guessPinHeight(chosen.text, Boolean(chosen.detail));
      const spot = nextPinPosition(prev.nodes.map(nodeBox), view, height);
      const pin = toFlowNode({
        id: chosen.id,
        kind: chosen.kind,
        text: chosen.text,
        detail: chosen.detail,
        x: spot.x,
        y: spot.y,
      });
      // The new pin is the selected one, so it is easy to spot where it landed.
      return { nodes: [...deselected(prev.nodes), { ...pin, selected: true }], edges: deselected(prev.edges) };
    });
    setChoice("");
    setStatus(`Pinned: ${chosen.text}.`);
  };

  const onClear = () => {
    focusNext.current = "select";
    setBoard({ nodes: [], edges: [] });
    setConfirmingClear(false);
    setStatus("Board cleared.");
  };

  const onKeepBoard = () => {
    focusNext.current = "clear";
    setConfirmingClear(false);
  };

  // Backspace and Delete remove what is selected, but only while the keyboard focus is on the board.
  // React Flow's own delete key listens on the whole page, so it is switched off below.
  const onBoardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Backspace" && event.key !== "Delete") return;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const pins = board.nodes.filter((node) => node.selected).length;
    const lines = board.edges.filter((edge) => edge.selected).length;
    if (pins === 0 && lines === 0) return;
    event.preventDefault();
    setBoard((prev) => {
      const gone = new Set(prev.nodes.filter((node) => node.selected).map((node) => node.id));
      return {
        nodes: prev.nodes.filter((node) => !gone.has(node.id)),
        edges: prev.edges.filter((edge) => !edge.selected && !gone.has(edge.source) && !gone.has(edge.target)),
      };
    });
    setStatus(pins > 0 ? "Pin removed." : "Line removed.");
  };

  return (
    <>
      <form className={styles.pinForm} onSubmit={onPin}>
        <div className={styles.pinField}>
          <label className="label" htmlFor={selectId}>
            Pin something
          </label>
          <select
            ref={selectRef}
            id={selectId}
            className="select"
            value={chosen ? chosen.id : ""}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="">Choose what to pin</option>
            <optgroup label="Evidence tray">
              <OptionList options={groups.tokens} pinned={pinned} empty="No clues in your tray yet" />
            </optgroup>
            <optgroup label="Statements">
              <OptionList options={groups.statements} pinned={pinned} empty="No statements in the open records" />
            </optgroup>
            <optgroup label="Records">
              <OptionList options={groups.files} pinned={pinned} empty="No open records" />
            </optgroup>
          </select>
        </div>
        <button type="submit" className="btn" disabled={!chosen}>
          Pin to board
        </button>
      </form>

      <div className={styles.canvas} ref={canvasRef}>
        <RemovePinContext.Provider value={removePin}>
          <ReactFlow<PinFlowNode, PinFlowEdge>
            aria-label="Board"
            nodes={board.nodes}
            edges={board.edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onKeyDown={onBoardKeyDown}
            defaultEdgeOptions={EDGE_OPTIONS}
            connectionMode={ConnectionMode.Loose}
            connectionLineType={ConnectionLineType.Straight}
            connectionRadius={24}
            // The board is small, so it drifts gently when a pin or a line is dragged to its edge.
            autoPanSpeed={6}
            fitView={fitOnOpen}
            fitViewOptions={FIT_OPTIONS}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            forceColorMode="light"
            ariaLabelConfig={ARIA_LABELS}
            // The mouse wheel keeps scrolling the page. Pinch, or Ctrl and the wheel, zooms the board.
            zoomOnScroll={false}
            preventScrolling={false}
            zoomOnDoubleClick={false}
            // No page-wide keyboard shortcuts: Space still scrolls the page and Backspace is handled above.
            deleteKeyCode={null}
            selectionKeyCode={null}
            multiSelectionKeyCode={null}
            panActivationKeyCode={null}
            zoomActivationKeyCode={null}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} color="var(--border)" />
            {isEmpty ? (
              <Panel position="top-left" className={styles.emptyNote}>
                Nothing pinned yet. Choose something above, then select Pin to board.
              </Panel>
            ) : null}
          </ReactFlow>
        </RemovePinContext.Provider>
      </div>

      <div className={styles.toolbar}>
        <ZoomButtons />
        {/* Always here, so nothing jumps when a line is selected. It only acts while one is. */}
        <button type="button" className="btn" aria-disabled={!hasSelectedLine} onClick={removeSelectedLines}>
          Remove line
        </button>
        {confirmingClear ? (
          <p className={styles.confirm}>
            <span id={confirmId}>Clear every pin and line?</span>
            <button type="button" className="btn" aria-describedby={confirmId} onClick={onClear} autoFocus>
              Clear board
            </button>
            <button type="button" className={`btn-link ${styles.linkButton}`} onClick={onKeepBoard}>
              Cancel
            </button>
          </p>
        ) : (
          <button
            ref={clearRef}
            type="button"
            className={`btn-link ${styles.linkButton}`}
            disabled={isEmpty}
            onClick={() => setConfirmingClear(true)}
          >
            Clear board
          </button>
        )}
      </div>
      <p className="hint-text">
        To connect two pins, drag from a dot on one to a dot on the other. To take a line off, select it and choose
        Remove line.
      </p>
      <p className="visually-hidden" role="status">
        {status}
      </p>
    </>
  );
}

/**
 * The notes board. Players pin clue tokens, statements and files, move them
 * around and connect them with lines. It is for notes only: it never talks to
 * the server and never changes the case. The board is kept in this browser,
 * one per play date, tier and case. Must be used under GameProvider.
 */
export function Pinboard() {
  const { game, run, date, tier } = useGame();
  const hydrated = useHydrated();
  const headingId = useId();
  const storageKey = hydrated && game && date && tier ? pinboardKey(date, tier.id, game.id) : null;
  // A new run of the same case starts with a clean board, like the evidence tray does.
  const runMark = run?.startedAt ?? 0;

  return (
    <section className={styles.root} aria-labelledby={headingId}>
      <h2 id={headingId}>Notes board</h2>
      <p className="muted">Pin clues and connect them. This is only for your notes. It does not change the case.</p>
      {storageKey ? (
        <ReactFlowProvider key={`${storageKey}|${runMark}`}>
          <Board storageKey={storageKey} runMark={runMark} />
        </ReactFlowProvider>
      ) : (
        <p className="muted">The board opens once the case has started.</p>
      )}
    </section>
  );
}
