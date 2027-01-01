import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useOverlay } from "./Overlay";
import { isArrange } from "./layout";

/** Visitor's own turn and zoom of the island view, read by the camera every frame. */
export const VIEW = { yaw: 0, pitch: 0, zoom: 1, held: false };

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.6;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function turnView(dx: number, dy: number) {
  VIEW.yaw -= dx * 0.008;
  VIEW.pitch = Math.min(0.9, Math.max(-0.6, VIEW.pitch + dy * 0.006));
  notify();
}

export function zoomView(factor: number) {
  VIEW.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, VIEW.zoom * factor));
  notify();
}

export function resetView() {
  VIEW.yaw = 0;
  VIEW.pitch = 0;
  VIEW.zoom = 1;
  notify();
}

const moved = () => Math.abs(VIEW.yaw) > 0.001 || Math.abs(VIEW.pitch) > 0.001 || Math.abs(VIEW.zoom - 1) > 0.001;

/** Cosmic grab handle: drag the orb to turn the island, use the buttons or wheel to zoom. */
export function ViewHandle({ raised = false, onHome }: { raised?: boolean; onHome?: () => void }) {
  const overlay = useOverlay<HTMLDivElement>("view", "Космическая ручка");
  const knob = useRef<HTMLSpanElement>(null);
  const [held, setHeld] = useState(false);
  const [changed, setChanged] = useState(moved);

  useEffect(() => {
    const fn = () => {
      setChanged(moved());
      knob.current?.style.setProperty("--yaw", `${(-VIEW.yaw * 180) / Math.PI}deg`);
      knob.current?.style.setProperty("--pitch", `${(VIEW.pitch * 180) / Math.PI}deg`);
    };
    listeners.add(fn);
    fn();
    return () => { listeners.delete(fn); };
  }, []);

  useEffect(() => {
    const el = overlay.ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (isArrange()) return;
      e.preventDefault();
      e.stopPropagation();
      zoomView(1 + Math.max(-0.15, Math.min(0.15, e.deltaY / 800)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [overlay.ref]);

  const grab = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (isArrange() || e.button !== 0) return;
    e.preventDefault();
    const id = e.pointerId;
    try { e.currentTarget.setPointerCapture(id); } catch { /* window listeners still track the drag */ }
    let x = e.clientX;
    let y = e.clientY;
    VIEW.held = true;
    setHeld(true);
    document.body.classList.add("is-grabbing-view");
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - x;
      const dy = ev.clientY - y;
      if (dx || dy) turnView(dx, dy);
      x = ev.clientX;
      y = ev.clientY;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (ev.type === "pointerup") move(ev);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      VIEW.held = false;
      setHeld(false);
      document.body.classList.remove("is-grabbing-view");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const keys = (e: KeyboardEvent) => {
    if (isArrange()) return;
    const map: Record<string, () => void> = {
      ArrowLeft: () => turnView(-20, 0),
      ArrowRight: () => turnView(20, 0),
      ArrowUp: () => turnView(0, -12),
      ArrowDown: () => turnView(0, 12),
      "+": () => zoomView(0.85),
      "=": () => zoomView(0.85),
      "-": () => zoomView(1 / 0.85),
    };
    const fn = map[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
  };

  return (
    <div className={`view-handle${held ? " is-held" : ""}${raised ? " is-raised" : ""}`} role="group" aria-label="Вид острова" {...overlay}>
      <button type="button" className="view-home" onClick={() => onHome?.()} aria-label="В начало" title="В начало">
        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10.5 10 5l6 5.5V16H4z" />
        </svg>
      </button>
      <button type="button" className="view-zoom" onClick={() => zoomView(0.82)} aria-label="Приблизить" title="Приблизить">+</button>
      <button
        type="button"
        className="view-orb"
        onPointerDown={grab}
        onDoubleClick={resetView}
        onKeyDown={keys}
        aria-label="Повернуть остров"
        title="Тяните, чтобы повернуть остров. Колесо — ближе или дальше. Двойной щелчок — вернуть вид"
      >
        <span className="view-knob" ref={knob} aria-hidden>
          <i className="view-ring" />
          <i className="view-ring view-ring--b" />
          <i className="view-core" />
        </span>
      </button>
      <button type="button" className="view-zoom" onClick={() => zoomView(1 / 0.82)} aria-label="Отдалить" title="Отдалить">−</button>
      {changed && (
        <button type="button" className="view-reset" onClick={resetView} aria-label="Вернуть вид" title="Вернуть вид">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
            <path d="M3.2 8a4.8 4.8 0 1 0 1.6-3.6M3 2.2v3h3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}
