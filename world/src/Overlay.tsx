import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { getOverlay, getPicked, isArrange, pick, setOverlay, useLayoutVersion, type OverlayPose } from "./layout";

const EDGE = 8;

/** Keeps a moved label inside its screen when the window differs from the one it was arranged on. */
function fit(el: HTMLElement, p: OverlayPose) {
  let x = p.x * innerWidth;
  let y = p.y * innerHeight;
  const frame = el.closest<HTMLElement>(".hero-wrap") ?? document.documentElement;
  if ((p.x || p.y) && el.isConnected) {
    el.style.translate = el.style.scale = el.style.rotate = "none";
    const r = el.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    el.style.translate = el.style.scale = el.style.rotate = "";
    const left = r.left - f.left;
    const top = r.top - f.top;
    const w = r.width * p.scale;
    const h = r.height * p.scale;
    const fw = frame.clientWidth || innerWidth;
    const fh = frame.clientHeight || innerHeight;
    x = Math.min(Math.max(x, EDGE - left), Math.max(EDGE - left, fw - EDGE - left - w));
    y = Math.min(Math.max(y, EDGE - top), Math.max(EDGE - top, fh - EDGE - top - h));
  }
  return { x, y };
}

function place(el: HTMLElement, p: OverlayPose) {
  const { x, y } = fit(el, p);
  el.style.setProperty("--ox", `${x}px`);
  el.style.setProperty("--oy", `${y}px`);
  el.style.setProperty("--os", String(p.scale));
  el.style.setProperty("--or", `${p.rotate}deg`);
}

const clampScale = (s: number) => Math.min(2.5, Math.max(0.4, s));

/** Props that let a page label be moved, scaled and turned in arrange mode. */
export function useOverlay<T extends HTMLElement>(id: string, label: string) {
  useLayoutVersion();
  const ref = useRef<T>(null);
  const pose = getOverlay(id);
  const arranging = isArrange();
  const chosen = arranging && getPicked()?.key === id;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => place(el, getOverlay(id));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", apply);
    const frame = el.closest(".hero-wrap");
    frame?.addEventListener("animationend", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", apply);
      frame?.removeEventListener("animationend", apply);
    };
  }, [id, pose]);

  const choose = () => pick({
    key: id,
    label,
    nudge: (dx, dy) => {
      const p = getOverlay(id);
      setOverlay(id, { x: p.x + dx / innerWidth, y: p.y + dy / innerHeight });
    },
    zoom: (f) => setOverlay(id, { scale: clampScale(getOverlay(id).scale * f) }),
    turn: (deg) => setOverlay(id, { rotate: getOverlay(id).rotate + deg }),
  });

  const onPointerDown = (e: ReactPointerEvent<T>) => {
    if (!isArrange() || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    const el = e.currentTarget;
    const stored = getOverlay(id);
    const shown = fit(el, stored);
    const start = { ...stored, x: shown.x / innerWidth, y: shown.y / innerHeight };
    const sx = e.clientX;
    const sy = e.clientY;
    const turn = e.shiftKey;
    if (getPicked()?.key !== id) choose();
    document.body.classList.add("is-dragging-star");
    let next = start;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      next = turn
        ? { ...start, rotate: start.rotate + dx * 0.25 }
        : { ...start, x: start.x + dx / innerWidth, y: start.y + dy / innerHeight };
      setOverlay(id, next, true);
      place(el, next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.classList.remove("is-dragging-star");
      if (next !== start) setOverlay(id, next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  return {
    ref,
    "data-overlay": id,
    "data-arranging": arranging ? (chosen ? "chosen" : "on") : undefined,
    onPointerDown,
    onClickCapture: (e: MouseEvent<T>) => {
      if (!isArrange()) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
