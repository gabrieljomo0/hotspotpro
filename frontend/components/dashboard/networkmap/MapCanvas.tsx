"use client";

// The surface the network map lies on: drag it with the mouse or a finger, zoom with the buttons, two fingers or
// Ctrl and the wheel, fit all of it on the screen, or open it over the whole screen.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Expand, Minus, Plus, Scan, X } from "lucide-react";

const MIN = 0.2, MAX = 2, EDGE = 14;
/** Smaller than this the names cannot be read: start here and let the rest be dragged into view. */
const READABLE = 0.72;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

export function MapCanvas({ width, height, tallest, startX, middle, goTo, label, children, foot }: {
  width: number; height: number;
  /** The most it may take of the page, in pixels. */
  tallest: number;
  /** Where the view starts, left, when the whole map does not fit. */
  startX: number;
  /** Start with this spot in the middle instead; y null = from the top. */
  middle?: { x: number; y: number | null };
  /** Bring this spot into view when it changes (what was searched for). */
  goTo: { key: string; x: number; y: number } | null;
  label: string; children: ReactNode; /** A line on top of the map, at the bottom. */ foot?: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const view = useRef({ x: 0, y: 0, k: 1 });
  const touched = useRef(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const [full, setFull] = useState(false);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [percent, setPercent] = useState(100);

  /** Moves the sheet anywhere, but never so far that nothing of it is left to see. */
  const show = useCallback((x: number, y: number, k: number) => {
    const el = frame.current;
    if (!el || !sheet.current) return;
    const w = el.clientWidth, h = el.clientHeight, sw = width * k, sh = height * k;
    const hold = (at: number, size: number, space: number) => clamp(at, Math.min(EDGE, 110 - size), Math.max(EDGE, space - 110));
    view.current = { x: hold(x, sw, w), y: hold(y, sh, h), k };
    sheet.current.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${k})`;
    setPercent(Math.round(k * 100));
  }, [width, height]);

  const whole = useCallback(() => {
    const el = frame.current;
    return el ? clamp(Math.min((el.clientWidth - EDGE * 2) / width, (el.clientHeight - EDGE * 2) / height), MIN, 1) : 1;
  }, [width, height]);

  /** All of it, in the middle. */
  const fit = useCallback(() => {
    const el = frame.current, k = whole();
    if (el) show((el.clientWidth - width * k) / 2, (el.clientHeight - height * k) / 2, k);
  }, [whole, show, width, height]);

  const zoom = useCallback((by: number, px?: number, py?: number) => {
    const el = frame.current;
    if (!el) return;
    const { x, y, k } = view.current, next = clamp(k * by, MIN, MAX);
    const cx = px ?? el.clientWidth / 2, cy = py ?? el.clientHeight / 2;
    touched.current = true;
    show(cx - ((cx - x) / k) * next, cy - ((cy - y) / k) * next, next);
  }, [show]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setRoom((r) => (r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // Until someone moves it, the view follows the map and the window. After that it stays where it was put.
  useLayoutEffect(() => {
    if (!room.w) return;
    if (touched.current) return show(view.current.x, view.current.y, view.current.k);
    const k = whole();
    if (middle && middle.y === null) {
      const z = Math.max(k, READABLE);
      show(room.w / 2 - middle.x * z, EDGE, z);
    } else if (middle?.y != null) {
      // Seen whole where that can still be made out, else around its middle.
      const z = Math.max(k, 0.3);
      show(z === k ? (room.w - width * z) / 2 : room.w / 2 - middle.x * z, z === k ? (room.h - height * z) / 2 : room.h / 2 - middle.y * z, z);
    } else if (k >= READABLE) show(EDGE, EDGE, k);
    else show(EDGE - (width * READABLE + EDGE * 2 > room.w && room.w < 640 ? startX * READABLE : 0), EDGE, READABLE);
  }, [room, width, height, startX, middle, whole, show]);

  const goKey = goTo?.key;
  useEffect(() => {
    const el = frame.current;
    if (!goTo || !el) return;
    const k = Math.max(view.current.k, READABLE);
    touched.current = true;
    show(el.clientWidth / 2 - goTo.x * k, el.clientHeight / 2 - goTo.y * k, k);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when something else is looked for
  }, [goKey]);

  // The wheel moves the page, as everywhere; with Ctrl (or two fingers on a touchpad), or over the whole screen, it zooms.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !full) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -60, 60) * 0.006), e.clientX - box.left, e.clientY - box.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom, full]);

  useEffect(() => {
    if (!full) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { touched.current = false; setFull(false); } };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", key); };
  }, [full]);

  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!fingers.current.size) moved.current = false;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const was = fingers.current.get(e.pointerId), el = frame.current;
    if (!was || !el) return;
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    // A tap that shakes a little is still a tap.
    if (!moved.current && !others.length && Math.hypot(dx, dy) < 5) return;
    if (!moved.current) { moved.current = true; el.setPointerCapture(e.pointerId); }
    touched.current = true;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { x, y, k } = view.current;
    if (!others.length) return show(x + dx, y + dy, k);
    const box = el.getBoundingClientRect(), o = others[0];
    const by = Math.hypot(e.clientX - o.x, e.clientY - o.y) / Math.max(1, Math.hypot(was.x - o.x, was.y - o.y));
    zoom(by, (e.clientX + o.x) / 2 - box.left, (e.clientY + o.y) / 2 - box.top);
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    fingers.current.delete(e.pointerId);
    // The click that ends a drag comes right after this and is dropped; the next one counts.
    if (!fingers.current.size) window.setTimeout(() => { moved.current = false; }, 0);
  }

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const by = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (by) { e.preventDefault(); touched.current = true; show(view.current.x + by[0], view.current.y + by[1], view.current.k); }
    if (e.key === "+" || e.key === "=") zoom(1.2);
    if (e.key === "-") zoom(1 / 1.2);
  }
  /** Reached with the Tab key: bring it into view. */
  function focused(target: HTMLElement) {
    const el = frame.current;
    if (!el || target === el || !target.matches(":focus-visible")) return;
    const a = el.getBoundingClientRect(), b = target.getBoundingClientRect();
    const dx = b.left < a.left ? a.left - b.left + EDGE : b.right > a.right ? a.right - b.right - EDGE : 0;
    const dy = b.top < a.top ? a.top - b.top + EDGE : b.bottom > a.bottom ? a.bottom - b.bottom - EDGE : 0;
    if (dx || dy) { touched.current = true; show(view.current.x + dx, view.current.y + dy, view.current.k); }
  }

  const button = "grid h-9 w-9 place-items-center text-ink-2 hover:bg-soft";
  // As high as the map needs when it is as wide as the page, up to the most it may take.
  const natural = Math.max(200, height * (room.w ? clamp((room.w - EDGE * 2) / width, READABLE, 1) : 1) + EDGE * 2);
  return (
    <div className={full ? "fixed inset-0 z-[90] flex flex-col bg-surface" : "relative"} data-testid="map-canvas" data-full={full}>
      <div
        ref={frame}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Drag to move it, arrow keys work too.`}
        data-testid="network-map"
        className={`relative cursor-grab select-none active:cursor-grabbing ${full ? "min-h-0 flex-1" : "rounded-2xl"}`}
        style={{ overflow: "clip", /* Out of sight nothing moves, so many maps on one page stay light. */ contentVisibility: "auto", touchAction: "none", height: full ? undefined : `min(${Math.round(natural)}px, ${tallest}px, ${room.w && room.w < 640 ? 58 : 72}vh)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={(e) => { if (!moved.current) up(e); }}
        onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); } }}
        onDragStart={(e) => e.preventDefault()}
        onKeyDown={keys}
        onFocus={(e) => focused(e.target as HTMLElement)}
      >
        <div ref={sheet} className="absolute left-0 top-0" style={{ width, height, transformOrigin: "0 0" }}>{children}</div>
      </div>
      <div className="absolute right-2.5 top-2.5 flex items-center divide-x divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm" data-testid="map-tools">
        <button type="button" className={button} onClick={() => zoom(1 / 1.25)} aria-label="Smaller" title="Smaller" data-testid="map-zoom-out"><Minus size={16} /></button>
        <span className="hidden w-12 text-center text-xs font-semibold tabular-nums text-muted sm:block" data-testid="map-percent">{percent}%</span>
        <button type="button" className={button} onClick={() => zoom(1.25)} aria-label="Bigger" title="Bigger" data-testid="map-zoom-in"><Plus size={16} /></button>
        <button type="button" className={button} onClick={() => { touched.current = true; fit(); }} aria-label="Show all of it" title="Show all of it" data-testid="map-fit"><Scan size={16} /></button>
        <button type="button" className={button} onClick={() => { touched.current = false; setFull((f) => !f); }} aria-label={full ? "Close full screen" : "Full screen"} title={full ? "Close full screen" : "Full screen"} data-testid="map-full">{full ? <X size={16} /> : <Expand size={16} />}</button>
      </div>
      {foot && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex" data-testid="map-trail">
          <div className="flex max-w-full flex-wrap items-center gap-x-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink shadow-sm">
            {foot}
            {full && <button type="button" onClick={() => { touched.current = false; setFull(false); }} data-testid="map-see-details" className="pointer-events-auto ml-2 rounded-md bg-primary px-2.5 py-1 font-bold text-on-primary hover:bg-primary-hover">See details</button>}
          </div>
        </div>
      )}
    </div>
  );
}
