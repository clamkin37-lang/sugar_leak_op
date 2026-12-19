"use client";

import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { CollisionPriority, CollisionType, type CollisionDetector } from "@dnd-kit/abstract";
import { Cursor, Feedback, PointerActivationConstraints, PointerSensor, PreventSelection } from "@dnd-kit/dom";
import type { Draggable } from "@dnd-kit/dom";
import {
  DragDropProvider,
  DragOverlay,
  useDragDropManager,
  useDragOperation,
  useDraggable,
  useDroppable,
} from "@dnd-kit/react";
import type { DragDropManager, DragEndEvent } from "@dnd-kit/react";
import { useGame } from "./GameProvider";
import styles from "./RedactionDnd.module.css";

/**
 * Drag a clue token onto a redaction bar.
 *
 * Three wrappers, so the tray and the file viewer barely change:
 *   <RedactionDnd>     goes around the play screen (inside GameProvider).
 *   <DraggableToken>   goes around a token in the evidence tray.
 *   <DroppableBar>     goes around a redaction bar button.
 *
 * A drop calls the same fillRedaction() the tap flow uses, so the server
 * scores it the same way and a wrong drop costs the same time. Tapping a bar
 * and then a token still works, and it is the only way with a keyboard:
 * dragging here is pointer only, and nothing is added to the wrapped buttons
 * that changes how they behave for keys or screen readers.
 */

type Point = { x: number; y: number };

/** How well a point hits a bar. Inside beats near, then the smaller distance wins. */
type Hit = { inside: boolean; distance: number };

/** What the wrappers read from, and add to, the element they wrap. */
type WrappedProps = {
  ref?: React.Ref<Element>;
  className?: string;
  disabled?: boolean;
  "aria-disabled"?: boolean | "true" | "false";
  "data-draggable"?: "true";
  "data-dragging"?: "true";
  "data-drop-ready"?: "true";
  "data-drop-over"?: "true";
};

const TOKEN_TYPE = "clue-token";

/** A mouse drag starts after this much movement, so a plain click is still a click. */
const MOUSE_DRAG_PX = 6;

/**
 * A finger or pen drag starts after holding still this long. A swipe that
 * starts on a token moves sooner than that, so the page still scrolls, and a
 * tap lifts sooner than that, so it is still a tap. These are dnd-kit's own
 * numbers for touch.
 */
const TOUCH_HOLD_MS = 250;
const TOUCH_HOLD_SLOP_PX = 5;

/** A release this close to a bar still counts. Bars are short and fingers are not. */
const BAR_REACH_PX = 10;

/**
 * Pointer only. dnd-kit's keyboard sensor would take Enter and Space away from
 * the token buttons, and the tap flow already covers keyboard play.
 */
const SENSORS = [
  PointerSensor.configure({
    activationConstraints(event) {
      if (event.pointerType === "mouse") {
        return [new PointerActivationConstraints.Distance({ value: MOUSE_DRAG_PX })];
      }
      return [new PointerActivationConstraints.Delay({ value: TOUCH_HOLD_MS, tolerance: TOUCH_HOLD_SLOP_PX })];
    },
  }),
];

/**
 * dnd-kit's defaults minus two plugins.
 *
 * Accessibility is out because it marks every draggable as a pressed-state
 * button with keyboard drag instructions. That would be wrong here, and it
 * would overwrite the buttons' own aria attributes.
 *
 * AutoScroller is out because it scrolls the page as soon as a drag near the
 * top or bottom edge drifts toward that edge by a pixel. A tray at the bottom
 * of a phone screen starts every drag there, and the bar would slide away.
 * The mouse wheel still scrolls in the middle of a drag.
 */
const PLUGINS = [Cursor, Feedback, PreventSelection];

/** True under <RedactionDnd>. Outside it the two wrappers render their child untouched. */
const InsideRedactionDnd = createContext(false);

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

function beats(a: Hit, b: Hit): boolean {
  if (a.inside !== b.inside) return a.inside;
  return a.distance < b.distance;
}

/**
 * Tests a pointer position against a bar on the page as it is right now.
 * Returns null when the pointer is not on or beside the bar, or when the bar
 * is covered or clipped at that spot (under a fixed tray, scrolled out of a
 * table), so a bar the player cannot see never takes a drop.
 */
function hitBar(element: Element, point: Point): Hit | null {
  let best: Hit | null = null;
  // A bar that wraps onto a second line has one box per line.
  for (const box of element.getClientRects()) {
    if (box.width <= 0 || box.height <= 0) continue;
    const gapX = Math.max(box.left - point.x, 0, point.x - box.right);
    const gapY = Math.max(box.top - point.y, 0, point.y - box.bottom);
    const gap = Math.hypot(gapX, gapY);
    if (gap > BAR_REACH_PX) continue;
    // The spot on the bar nearest the pointer must be the top thing on the page there.
    const x = clamp(point.x, box.left + 1, box.right - 1);
    const y = clamp(point.y, box.top + 1, box.bottom - 1);
    const top = element.ownerDocument.elementFromPoint(x, y);
    if (!top || !element.contains(top)) continue;
    const hit: Hit =
      gap === 0
        ? {
            inside: true,
            distance: Math.hypot(point.x - (box.left + box.width / 2), point.y - (box.top + box.height / 2)),
          }
        : { inside: false, distance: gap };
    if (!best || beats(hit, best)) best = hit;
  }
  return best;
}

function elementOf(entity: object): Element | null {
  const element = (entity as { element?: unknown }).element;
  return element instanceof Element ? element : null;
}

/** Tells dnd-kit which bar the dragged token is over, for the highlight. */
const tokenOverBar: CollisionDetector = ({ dragOperation, droppable }) => {
  const element = elementOf(droppable);
  if (!element) return null;
  const hit = hitBar(element, dragOperation.position.current);
  if (!hit) return null;
  return {
    id: droppable.id,
    type: CollisionType.PointerIntersection,
    priority: hit.inside ? CollisionPriority.High : CollisionPriority.Normal,
    value: 1 / (1 + hit.distance),
  };
};

/** The token a draggable carries, or null if it is not one of ours. */
function tokenOf(source: { data: Record<string, unknown> } | null): string | null {
  const token = source?.data.token;
  return typeof token === "string" ? token : null;
}

/** Where the pointer was let go. */
function releasePoint(event: DragEndEvent): Point {
  const native = event.nativeEvent;
  if (native instanceof MouseEvent) return { x: native.clientX, y: native.clientY };
  return event.operation.position.current;
}

/**
 * The redaction under the release point, or null for none. This measures the
 * page at the moment of release instead of trusting the highlight, which is
 * updated once per frame and can lag a fast flick or a scroll.
 */
function redactionAt(manager: DragDropManager, point: Point): string | null {
  let best: (Hit & { redactionId: string }) | null = null;
  for (const droppable of manager.registry.droppables) {
    if (droppable.disabled || !droppable.element) continue;
    const redactionId: unknown = droppable.data.redactionId;
    if (typeof redactionId !== "string") continue;
    const hit = hitBar(droppable.element, point);
    if (hit && (!best || beats(hit, best))) best = { ...hit, redactionId };
  }
  return best ? best.redactionId : null;
}

/** True when the pointer really travelled, as opposed to a long press that never moved. */
function wasRealDrag(event: DragEndEvent): boolean {
  const start = event.operation.activatorEvent;
  if (start instanceof PointerEvent && start.pointerType === "mouse") return true;
  const { x, y } = event.operation.transform;
  return Math.hypot(x, y) >= MOUSE_DRAG_PX;
}

/**
 * A real drag is not a click. Chromium sends the click that belongs to the
 * press to <body>, where dnd-kit already eats it. This eats it wherever a
 * browser sends it (the token itself, say) until the current task is over.
 * A long press that never moved is left alone, so it still counts as a tap.
 */
function swallowClickAfterDrag(): void {
  const swallow = (click: Event) => {
    click.preventDefault();
    click.stopPropagation();
  };
  window.addEventListener("click", swallow, true);
  window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}

function joinClasses(own: string | undefined, added: string): string {
  return own ? `${own} ${added}` : added;
}

/** True when the wrapped button is switched off. Then it takes no drag and no drop either. */
function isOff(props: WrappedProps): boolean {
  return props.disabled === true || props["aria-disabled"] === true || props["aria-disabled"] === "true";
}

function setRef(ref: React.Ref<Element> | undefined, element: Element | null): void | (() => void) {
  if (typeof ref === "function") return ref(element);
  if (ref) ref.current = element;
}

/**
 * Hands the wrapped element to dnd-kit without losing a ref the element
 * already had. Warns in development if the child never takes the ref.
 */
function useWrappedRef(
  wrapper: string,
  attach: (element: Element | null) => void,
  own: React.Ref<Element> | undefined,
): React.RefCallback<Element> {
  const attached = useRef(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" && !attached.current) {
      console.warn(
        `${wrapper}: the wrapped element never took the ref, so drag and drop is off for it. ` +
          "Wrap a plain element such as <button>, or a component that passes ref, className and data attributes on to one.",
      );
    }
  }, [wrapper]);

  return useCallback(
    (element: Element | null) => {
      if (!element) {
        attach(null);
        setRef(own, null);
        return;
      }
      attached.current = true;
      attach(element);
      const ownCleanup = setRef(own, element);
      return () => {
        attach(null);
        if (typeof ownCleanup === "function") ownCleanup();
        else setRef(own, null);
      };
    },
    [attach, own],
  );
}

/**
 * The copy of the token that follows the pointer. Its middle sits on the
 * pointer, so "the token is on the bar" and "the pointer is on the bar" are
 * the same thing. It gets data-over="true" while letting go would fill a bar.
 */
function OverlayToken({ source }: { source: Draggable }) {
  const manager = useDragDropManager();
  const { busy } = useGame();
  const over = useDragOperation().target != null && !busy;
  const copy = useRef<HTMLDivElement>(null);

  // dnd-kit keeps the overlay where the token was grabbed (grab the left end
  // and it hangs off to the right). Slide the copy so its middle is on the pointer.
  useLayoutEffect(() => {
    const element = source.element;
    const start = manager?.dragOperation.position.initial;
    if (!copy.current || !element || !start) return;
    const box = element.getBoundingClientRect();
    const x = Math.round(start.x - box.left - box.width / 2);
    const y = Math.round(start.y - box.top - box.height / 2);
    copy.current.style.translate = `${x}px ${y}px`;
  }, [manager, source]);

  return (
    <div ref={copy} className={styles.overlayToken} data-over={over ? "true" : undefined} aria-hidden="true">
      {tokenOf(source)}
    </div>
  );
}

const subscribeToNothing = () => () => {};

/** Holds the dragged copy. It lives in <body>, so it never sits in the play screen's layout. */
function TokenOverlay() {
  // False on the server and during hydration, true in the browser after that.
  const inBrowser = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  if (!inBrowser) return null;
  return createPortal(
    <DragOverlay className={styles.overlay} dropAnimation={null}>
      {(source) => <OverlayToken source={source} />}
    </DragOverlay>,
    document.body,
  );
}

/**
 * Wrap the play screen in this, inside GameProvider. Dropping a token on a
 * bar calls fillRedaction(redactionId, token). Dropping anywhere else, or
 * while a request is in flight, does nothing.
 */
export function RedactionDnd({ children }: { children: React.ReactNode }) {
  const { busy, fillRedaction } = useGame();

  const handleDragEnd = (event: DragEndEvent, manager: DragDropManager) => {
    if (wasRealDrag(event)) swallowClickAfterDrag();
    if (event.canceled || busy) return;
    const token = tokenOf(event.operation.source);
    if (token === null) return;
    const redactionId = redactionAt(manager, releasePoint(event));
    if (redactionId === null) return;
    // dnd-kit calls this inside a React transition. Leave it first, so the
    // game's busy flag shows up at once instead of at transition priority.
    queueMicrotask(() => {
      void fillRedaction(redactionId, token);
    });
  };

  return (
    <InsideRedactionDnd.Provider value={true}>
      <DragDropProvider sensors={SENSORS} plugins={PLUGINS} onDragEnd={handleDragEnd}>
        {children}
        <TokenOverlay />
      </DragDropProvider>
    </InsideRedactionDnd.Provider>
  );
}

type DraggableTokenProps = {
  /** The token text, exactly as it sits in the tray. It is what gets dropped. */
  token: string;
  /** One element: the token's button, or its text in a span. It keeps its own onClick and everything else. */
  children: React.ReactElement;
  /** True turns dragging off for this token. Clicking it still works. */
  disabled?: boolean;
};

function DraggableTokenInner({ token, children, disabled = false }: DraggableTokenProps) {
  const id = useId();
  const data = useMemo(() => ({ token }), [token]);
  const child = children as React.ReactElement<WrappedProps>;
  const off = disabled || isOff(child.props);
  const { ref, isDragSource } = useDraggable({
    id,
    type: TOKEN_TYPE,
    data,
    disabled: off,
  });
  const wrappedRef = useWrappedRef("DraggableToken", ref, child.props.ref);

  return cloneElement(child, {
    ref: wrappedRef,
    className: joinClasses(child.props.className, styles.token),
    "data-draggable": off ? undefined : "true",
    "data-dragging": isDragSource ? "true" : undefined,
  });
}

/**
 * Makes a tray token draggable. Wrap the token's own element (a button, or a
 * plain span of text), not a row around it. A click or tap on it does exactly
 * what it did before. The element gets data-draggable="true" while it can be
 * dragged and data-dragging="true" while it is being dragged. A button that is
 * disabled (or aria-disabled) cannot be dragged.
 */
export function DraggableToken(props: DraggableTokenProps) {
  const inside = useContext(InsideRedactionDnd);
  if (!inside) return props.children;
  return <DraggableTokenInner {...props} />;
}

type DroppableBarProps = {
  /** The redaction id from the markup, like "r1". */
  redactionId: string;
  /** One element: the black bar's button. It keeps its own onClick and everything else. */
  children: React.ReactElement;
};

function DroppableBarInner({ redactionId, children }: DroppableBarProps) {
  const id = useId();
  const { busy, run } = useGame();
  const child = children as React.ReactElement<WrappedProps>;
  // A bar that is already solved, or whose button is switched off, takes no drop.
  const closed = (run?.redactions.includes(redactionId) ?? false) || isOff(child.props);
  const data = useMemo(() => ({ redactionId }), [redactionId]);
  const { ref, isDropTarget } = useDroppable({
    id,
    data,
    accept: TOKEN_TYPE,
    collisionDetector: tokenOverBar,
    disabled: closed,
  });
  const dragging = useDragOperation().source != null;
  const ready = dragging && !busy && !closed;
  const wrappedRef = useWrappedRef("DroppableBar", ref, child.props.ref);

  return cloneElement(child, {
    ref: wrappedRef,
    className: joinClasses(child.props.className, styles.bar),
    "data-drop-ready": ready ? "true" : undefined,
    "data-drop-over": ready && isDropTarget ? "true" : undefined,
  });
}

/**
 * Makes a redaction bar a drop target. The same redaction may be wrapped in
 * more than one place. While a token is being dragged every bar that can take
 * it gets data-drop-ready="true", and the one under the pointer also gets
 * data-drop-over="true". RedactionDnd.module.css outlines both. A bar that is
 * already solved, or whose button is disabled (or aria-disabled), takes no drop.
 */
export function DroppableBar(props: DroppableBarProps) {
  const inside = useContext(InsideRedactionDnd);
  if (!inside) return props.children;
  return <DroppableBarInner {...props} />;
}
