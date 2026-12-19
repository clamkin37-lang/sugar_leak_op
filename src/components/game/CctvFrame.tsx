"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import styles from "./CctvFrame.module.css";

/**
 * A CCTV still. The whole photo shows in a frame of the photo's own shape, never
 * cropped, with a camera look drawn in CSS on top of the unedited file: grain,
 * scanlines, the camera name, the time and a REC marker. The camera and time are
 * repeated as plain text under the frame, next to an "Enlarge photo" button that
 * opens a lightbox with zoom, pan and reset. The lightbox also shows the whole photo.
 *
 * If the photo cannot be loaded, the frame shows a labeled placeholder (16:9) and
 * there is nothing to enlarge.
 *
 * The caption is not rendered here. The file viewer puts it under this component.
 */

export type CctvFrameProps = {
  /** Path of the photo, like "/evidence/cctv-hall-01.jpg". */
  src: string;
  /** Says what the photo shows. */
  alt: string;
  /** Camera name, like "CAM 01 / Hall". */
  camera: string;
  /** When the still was taken, like "2:18 PM". */
  timestamp: string;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
/** How far one arrow key press moves the photo, in pixels. */
const KEY_STEP = 80;
/** A press that travels less than this many pixels is a tap, not a drag. */
const TAP_SLOP = 5;

type Status = "loading" | "ready" | "missing";
type Size = { w: number; h: number };
type Point = { x: number; y: number };
/** A zoom level, and how far the photo's center sits from the stage's center in pixels. */
type View = { zoom: number; x: number; y: number };

type Gesture =
  | { kind: "pan"; startX: number; startY: number; fromX: number; fromY: number; moved: boolean; onPhoto: boolean }
  | { kind: "pinch"; startDistance: number; startZoom: number; anchorX: number; anchorY: number };

/**
 * Photo paths that already failed in this page view. Opening the same file again
 * goes straight to the placeholder: no second request and no flash of an empty frame.
 */
const missingPhotos = new Set<string>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Works out where the photo sits in the stage. At 1x it fits inside the stage.
 * The offset is clamped so the photo always covers as much of the stage as it
 * can, so it can never be dragged out of view.
 */
function place(view: View, stage: Size, natural: Size) {
  const fit = Math.min(stage.w / natural.w, stage.h / natural.h);
  const w = natural.w * fit * view.zoom;
  const h = natural.h * fit * view.zoom;
  const maxX = Math.max(0, (w - stage.w) / 2);
  const maxY = Math.max(0, (h - stage.h) / 2);
  const x = clamp(view.x, -maxX, maxX);
  const y = clamp(view.y, -maxY, maxY);
  return { x, y, w, h, left: (stage.w - w) / 2 + x, top: (stage.h - h) / 2 + y };
}

/** Stops the page behind the dialog from scrolling. Returns the undo. */
function lockPageScroll(): () => void {
  const root = document.documentElement;
  const body = document.body;
  const before = { root: root.style.overflow, body: body.style.overflow, padding: body.style.paddingRight };
  // Hiding the scrollbar widens the page. Pad the body by the same amount so nothing shifts sideways.
  const scrollbar = window.innerWidth - root.clientWidth;
  if (scrollbar > 0) {
    const current = parseFloat(window.getComputedStyle(body).paddingRight) || 0;
    body.style.paddingRight = `${current + scrollbar}px`;
  }
  root.style.overflow = "hidden";
  body.style.overflow = "hidden";
  return () => {
    root.style.overflow = before.root;
    body.style.overflow = before.body;
    body.style.paddingRight = before.padding;
  };
}

/** Keeps Tab and Shift+Tab inside the dialog. */
function keepFocusInside(event: KeyboardEvent, container: HTMLElement | null): void {
  if (!container) return;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])"),
  ).filter((item) => !item.hasAttribute("disabled"));
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const inside = active !== null && container.contains(active);
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Closes the dialog if it is open. Very old browsers have no dialog methods.
 * There the open attribute alone shows and hides it (see the stylesheet).
 */
function shutDialog(dialog: HTMLDialogElement): void {
  if (!dialog.hasAttribute("open")) return;
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

/**
 * The camera's on-screen display: grain, scanlines and three pieces of text.
 * It repeats what is already on the page as plain text, so screen readers skip it.
 */
function Osd({ camera, timestamp }: { camera: string; timestamp: string }) {
  return (
    <span className={styles.osd} aria-hidden="true">
      <span className={styles.grain} />
      <span className={styles.scanlines} />
      <span className={styles.osdCamera}>{camera}</span>
      <span className={styles.osdRec}>
        <span className={styles.recDot} />
        REC
      </span>
      <span className={styles.osdTime}>{timestamp}</span>
    </span>
  );
}

export function CctvFrame({ src, alt, camera, timestamp }: CctvFrameProps) {
  // What became of the photo, and its real size once known, remembered together with the path it was for.
  const [loaded, setLoaded] = useState<{ src: string; status: Status; size?: Size } | null>(() =>
    missingPhotos.has(src) ? { src, status: "missing" } : null,
  );
  // Set while the lightbox is open: the photo it shows and that photo's real size.
  const [enlarged, setEnlarged] = useState<{ src: string; size: Size } | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();

  const status: Status = src === "" ? "missing" : loaded?.src === src ? loaded.status : "loading";
  const zoomSize = status === "ready" && enlarged?.src === src ? enlarged.size : null;
  const open = zoomSize !== null;
  // If the photo was swapped or went missing while the lightbox was open, forget the
  // lightbox, so it cannot come back by itself when the old photo returns.
  if (enlarged !== null && zoomSize === null) setEnlarged(null);

  const settle = useCallback(
    (next: Status, img?: HTMLImageElement | null) => {
      if (next === "missing") missingPhotos.add(src);
      const size =
        next === "ready" && img && img.naturalWidth > 0 && img.naturalHeight > 0
          ? { w: img.naturalWidth, h: img.naturalHeight }
          : undefined;
      setLoaded((prev) =>
        prev && prev.src === src && prev.status === next && prev.size?.w === size?.w && prev.size?.h === size?.h
          ? prev
          : { src, status: next, size },
      );
    },
    [src],
  );

  // The load or error event can fire before React is listening (a server-rendered
  // page, a cached photo), so the photo is also checked once when it mounts.
  const attachPhoto = useCallback(
    (img: HTMLImageElement | null) => {
      photoRef.current = img;
      if (img && img.complete) settle(img.naturalWidth > 0 ? "ready" : "missing", img);
    },
    [settle],
  );

  const openLightbox = useCallback(() => {
    const img = photoRef.current;
    if (!img || img.naturalWidth === 0 || img.naturalHeight === 0) return;
    setEnlarged({ src, size: { w: img.naturalWidth, h: img.naturalHeight } });
  }, [src]);

  const closeLightbox = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog) shutDialog(dialog);
    setEnlarged(null);
    // The dialog is closed by now, so the page is no longer inert and focus can go back.
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  // Keeps the dialog element in step with the open flag. A modal dialog makes
  // the rest of the page inert and moves focus to its first button.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!open) {
      shutDialog(dialog);
    } else if (!dialog.hasAttribute("open")) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      // showModal already moves focus inside. This is for the rare browser where it did not.
      if (!dialog.contains(document.activeElement)) dialog.querySelector<HTMLElement>("button")?.focus();
    }
  }, [open]);

  // The frame takes the photo's own shape, so nothing is cut off. Until the size is known it stays 16:9.
  const photoSize = status === "ready" ? loaded?.size : undefined;
  const frameStyle: CSSProperties | undefined = photoSize
    ? { aspectRatio: `${photoSize.w} / ${photoSize.h}` }
    : undefined;

  return (
    <div className={styles.root} data-status={status}>
      <div
        className={status === "ready" ? `${styles.frame} ${styles.frameReady}` : styles.frame}
        style={frameStyle}
        onClick={status === "ready" ? openLightbox : undefined}
      >
        {status === "missing" ? (
          <div className={styles.placeholder}>
            <p className={styles.placeholderTitle}>Photo not delivered yet</p>
            <p className={styles.placeholderCamera}>{camera}</p>
          </div>
        ) : (
          <>
            {/* A plain img on purpose: the lightbox needs the original file at full size and its load state. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={src}
              ref={attachPhoto}
              className={styles.photo}
              src={src}
              alt={alt}
              draggable={false}
              onLoad={(event) => settle("ready", event.currentTarget)}
              onError={() => settle("missing")}
            />
            {status === "ready" && <Osd camera={camera} timestamp={timestamp} />}
          </>
        )}
      </div>

      <div className={styles.meta}>
        <dl className={styles.details}>
          <div>
            <dt>Camera:</dt>
            <dd>{camera}</dd>
          </div>
          <div>
            <dt>Time:</dt>
            <dd>{timestamp}</dd>
          </div>
        </dl>
        {status === "ready" && (
          <button
            ref={triggerRef}
            type="button"
            className={`btn ${styles.control} ${styles.enlarge}`}
            aria-haspopup="dialog"
            onClick={openLightbox}
          >
            Enlarge photo
          </button>
        )}
      </div>

      {status === "ready" && (
        <dialog
          ref={dialogRef}
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClose={closeLightbox}
          onPointerDown={(event) => {
            pressedBackdrop.current = event.target === event.currentTarget;
          }}
          onClick={(event) => {
            // Only a press and release on the backdrop itself closes. A drag that ends there does not.
            if (event.target === event.currentTarget && pressedBackdrop.current) closeLightbox();
            pressedBackdrop.current = false;
          }}
        >
          {zoomSize && (
            <Lightbox
              src={src}
              alt={alt}
              camera={camera}
              timestamp={timestamp}
              natural={zoomSize}
              titleId={titleId}
              onClose={closeLightbox}
            />
          )}
        </dialog>
      )}
    </div>
  );
}

type LightboxProps = CctvFrameProps & {
  /** The photo's real size in pixels. */
  natural: Size;
  titleId: string;
  onClose: () => void;
};

/** What goes inside the dialog: a title bar, the stage the photo moves in, and the zoom buttons. */
function Lightbox({ src, alt, camera, timestamp, natural, titleId, onClose }: LightboxProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const osdRef = useRef<HTMLDivElement>(null);
  // The photo is moved by writing styles directly, so dragging does not re-render on every pointer move.
  const view = useRef<View>({ zoom: 1, x: 0, y: 0 });
  const pointers = useRef<Map<number, Point>>(new Map());
  const gesture = useRef<Gesture | null>(null);
  // True between a tap on the empty part of the stage and the click event that follows it.
  const backdropTap = useRef(false);
  // The zoom level again as state, for the label and the buttons.
  const [zoom, setZoom] = useState(1);
  const naturalW = natural.w;
  const naturalH = natural.h;

  /** Puts the photo at a zoom level and offset, clamped to the stage, and returns what was applied. */
  const show = useCallback(
    (next: View): View => {
      const stage = stageRef.current;
      const photo = photoRef.current;
      const osd = osdRef.current;
      if (!stage || !photo || !osd) return view.current;
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return view.current;
      const zoomLevel = clamp(next.zoom, MIN_ZOOM, MAX_ZOOM);
      const box = place(
        { zoom: zoomLevel, x: next.x, y: next.y },
        { w: rect.width, h: rect.height },
        { w: naturalW, h: naturalH },
      );
      const applied = { zoom: zoomLevel, x: box.x, y: box.y };
      view.current = applied;
      photo.style.width = `${box.w}px`;
      photo.style.height = `${box.h}px`;
      photo.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
      // The on-screen text covers only the part of the photo that is in view.
      const left = Math.max(0, Math.round(box.left));
      const top = Math.max(0, Math.round(box.top));
      osd.style.left = `${left}px`;
      osd.style.top = `${top}px`;
      osd.style.width = `${Math.min(rect.width, box.left + box.w) - left}px`;
      osd.style.height = `${Math.min(rect.height, box.top + box.h) - top}px`;
      return applied;
    },
    [naturalW, naturalH],
  );

  const zoomTo = useCallback(
    (next: View) => {
      const applied = show(next);
      setZoom(Math.round(applied.zoom * 10) / 10);
    },
    [show],
  );

  /** One step in or out, keeping the middle of the view where it is. */
  const step = useCallback(
    (direction: 1 | -1) => {
      const now = view.current;
      // A pinch can leave the zoom between steps, so go to the next whole step from wherever it is.
      const target =
        direction > 0
          ? Math.min(MAX_ZOOM, Math.floor(now.zoom + 0.001) + 1)
          : Math.max(MIN_ZOOM, Math.ceil(now.zoom - 0.001) - 1);
      if (target === now.zoom) return;
      const scale = target / now.zoom;
      zoomTo({ zoom: target, x: now.x * scale, y: now.y * scale });
    },
    [zoomTo],
  );

  /** Back to the whole photo, centered. */
  const reset = useCallback(() => zoomTo({ zoom: MIN_ZOOM, x: 0, y: 0 }), [zoomTo]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      const now = view.current;
      show({ zoom: now.zoom, x: now.x + dx, y: now.y + dy });
    },
    [show],
  );

  // Fit the photo once the dialog is showing, and again whenever the stage changes size.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const refit = () => {
      show(view.current);
    };
    refit();
    const observer = new ResizeObserver(refit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [show]);

  useEffect(() => lockPageScroll(), []);

  // Keys work wherever focus is while the dialog is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Tab") {
        keepFocusInside(event, panelRef.current);
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      switch (event.key) {
        case "+":
        case "=":
          step(1);
          break;
        case "-":
        case "_":
          step(-1);
          break;
        case "0":
          reset();
          break;
        case "ArrowLeft":
          nudge(KEY_STEP, 0);
          break;
        case "ArrowRight":
          nudge(-KEY_STEP, 0);
          break;
        case "ArrowUp":
          nudge(0, KEY_STEP);
          break;
        case "ArrowDown":
          nudge(0, -KEY_STEP);
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [nudge, onClose, reset, step]);

  /** Starts a two-finger zoom. It remembers the spot on the photo that sits between the fingers. */
  const pinchFrom = (stage: HTMLElement): Gesture | null => {
    const [a, b] = Array.from(pointers.current.values());
    if (!a || !b) return null;
    const rect = stage.getBoundingClientRect();
    const midX = (a.x + b.x) / 2 - rect.left - rect.width / 2;
    const midY = (a.y + b.y) / 2 - rect.top - rect.height / 2;
    const now = view.current;
    return {
      kind: "pinch",
      startDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      startZoom: now.zoom,
      anchorX: (midX - now.x) / now.zoom,
      anchorY: (midY - now.y) / now.zoom,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const stage = event.currentTarget;
    backdropTap.current = false;
    // A primary pointer means nothing else is down, so drop anything left over from a lost release.
    if (event.isPrimary) pointers.current.clear();
    if (pointers.current.size >= 2) return;
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone. Dragging still works without capture.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      gesture.current = pinchFrom(stage);
    } else {
      gesture.current = {
        kind: "pan",
        startX: event.clientX,
        startY: event.clientY,
        fromX: view.current.x,
        fromY: view.current.y,
        moved: false,
        onPhoto: event.target !== stage,
      };
    }
    stage.dataset.dragging = "true";
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (current.kind === "pan") {
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
      const applied = show({ zoom: view.current.zoom, x: current.fromX + dx, y: current.fromY + dy });
      // If the photo hit an edge, measure the drag from there so it turns back at once.
      gesture.current = { ...current, moved: true, fromX: applied.x - dx, fromY: applied.y - dy };
      return;
    }

    const [a, b] = Array.from(pointers.current.values());
    if (!a || !b) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const midX = (a.x + b.x) / 2 - rect.left - rect.width / 2;
    const midY = (a.y + b.y) / 2 - rect.top - rect.height / 2;
    const zoomLevel = clamp(
      (current.startZoom * Math.hypot(a.x - b.x, a.y - b.y)) / current.startDistance,
      MIN_ZOOM,
      MAX_ZOOM,
    );
    // Keep the remembered spot under the middle of the two fingers.
    zoomTo({ zoom: zoomLevel, x: midX - current.anchorX * zoomLevel, y: midY - current.anchorY * zoomLevel });
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const ended = gesture.current;
    const rest = Array.from(pointers.current.values())[0];
    if (rest) {
      // One finger is still down after a pinch. Carry on as a drag from where it is.
      gesture.current = {
        kind: "pan",
        startX: rest.x,
        startY: rest.y,
        fromX: view.current.x,
        fromY: view.current.y,
        moved: true,
        onPhoto: true,
      };
      return;
    }
    gesture.current = null;
    delete event.currentTarget.dataset.dragging;
    // A tap on the empty part of the stage is a tap on the backdrop. Closing waits for the
    // click that follows, so that click cannot fall through to the page underneath.
    backdropTap.current =
      event.type === "pointerup" && ended !== null && ended.kind === "pan" && !ended.moved && !ended.onPhoto;
  };

  const onStageClick = () => {
    if (!backdropTap.current) return;
    backdropTap.current = false;
    onClose();
  };

  const level = Number.isInteger(zoom) ? String(zoom) : zoom.toFixed(1);

  // The stage takes the photo's own shape, so at 1x the whole photo fills it with nothing cut off.
  const panelStyle = { "--cctv-ratio": String(naturalW / naturalH) } as CSSProperties;

  return (
    <div ref={panelRef} className={styles.panel} style={panelStyle}>
      <div className={`${styles.bar} ${styles.head}`}>
        <h2 id={titleId} className={styles.title}>
          <span className="visually-hidden">Enlarged photo: </span>
          {camera} <span className={styles.titleTime}>{timestamp}</span>
        </h2>
        <button type="button" className={`btn ${styles.control} ${styles.close}`} onClick={onClose}>
          Close
        </button>
      </div>

      <div
        ref={stageRef}
        className={zoom > MIN_ZOOM ? `${styles.stage} ${styles.stagePannable}` : styles.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={onStageClick}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={photoRef} className={styles.zoomPhoto} src={src} alt={alt} draggable={false} />
        <div ref={osdRef} className={styles.zoomOsd}>
          <Osd camera={camera} timestamp={timestamp} />
        </div>
      </div>

      <div className={`${styles.bar} ${styles.tools}`}>
        <button type="button" className={`btn ${styles.control}`} aria-disabled={zoom >= MAX_ZOOM} onClick={() => step(1)}>
          Zoom in
        </button>
        <button type="button" className={`btn ${styles.control}`} aria-disabled={zoom <= MIN_ZOOM} onClick={() => step(-1)}>
          Zoom out
        </button>
        <button type="button" className={`btn ${styles.control}`} aria-disabled={zoom <= MIN_ZOOM} onClick={reset}>
          Reset
        </button>
        <span className={styles.level} aria-live="polite">
          Zoom {level}x
        </span>
        <span className={styles.hint}>Zoom in, then drag the photo to look around.</span>
      </div>
    </div>
  );
}
