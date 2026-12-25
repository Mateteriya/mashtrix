import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { IndexItem } from "./sections";

export interface Spot {
  x: number;
  y: number;
  side: "l" | "r";
}

const DRAG_START = 5;
/** Share of a neighbour's displacement a star follows; below 1/1.62 keeps the chain stable. */
const SYMPATHY = 0.22;
const MOBILE = "(max-width: 720px)";

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Pinned offset as a share of the screen, so it survives resizes. */
  pin: [number, number] | null;
  amp: number;
  rot: number;
  hot: boolean;
  drag: { sx: number; sy: number; ox: number; oy: number; tx: number; ty: number; moved: boolean } | null;
}

function loadPins(store: string): Record<string, [number, number]> {
  try {
    return JSON.parse(localStorage.getItem(store) ?? "{}");
  } catch {
    return {};
  }
}

interface Props {
  items: IndexItem[];
  /** Anchors in % of the container. */
  spots: Spot[];
  /** Indices joined by the decorative chain. */
  chains: number[][];
  store: string;
}

/**
 * Floating, draggable project stars joined by a live chain.
 * Positions are written straight to the DOM every frame, React only renders the markup.
 */
export function Constellation({ items: all, spots, chains, store }: Props) {
  const items = all.slice(0, spots.length);
  const uid = store.replace(/\W/g, "-");
  const rootRef = useRef<HTMLDivElement>(null);
  const starRefs = useRef<(HTMLLIElement | null)[]>([]);
  const bodies = useRef<Body[]>([]);
  const suppressClick = useRef(false);
  const spotsRef = useRef(spots);
  spotsRef.current = spots;

  const segments = chains
    .flatMap((c) => c.slice(1).map((b, k) => [c[k], b] as const))
    .filter(([a, b]) => a < items.length && b < items.length);

  if (bodies.current.length !== items.length) {
    const pins = loadPins(store);
    bodies.current = items.map((it) => ({
      x: 0, y: 0, vx: 0, vy: 0, amp: 1, rot: 0, hot: false, drag: null,
      pin: pins[it.title] ?? null,
    }));
  }

  const savePins = () => {
    const out: Record<string, [number, number]> = {};
    bodies.current.forEach((b, i) => { if (b.pin) out[items[i].title] = b.pin; });
    try { localStorage.setItem(store, JSON.stringify(out)); } catch { /* storage may be blocked */ }
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const svg = root.querySelector<SVGSVGElement>(".stars-lines")!;
    const lines = Array.from(svg.querySelectorAll<SVGLineElement>("line"));
    const grads = Array.from(svg.querySelectorAll<SVGLinearGradientElement>("linearGradient"));
    const sparks = Array.from(svg.querySelectorAll<SVGCircleElement>("circle"));
    const mobile = matchMedia(MOBILE);
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let w = root.clientWidth;
    let h = root.clientHeight;
    let visible = true;
    const ro = new ResizeObserver(() => { w = root.clientWidth; h = root.clientHeight; });
    ro.observe(root);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(root);

    const seeds = bodies.current.map((_, i) => ({
      w1: (2 * Math.PI) / (9 + ((i * 3.7) % 5)),
      w2: (2 * Math.PI) / (11 + ((i * 2.3) % 4)),
      p: i * 1.9,
    }));
    bodies.current.forEach((b) => {
      if (b.pin) { b.x = b.pin[0] * w; b.y = b.pin[1] * h; }
    });

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const els = starRefs.current;
      if (mobile.matches) {
        els.forEach((el) => el?.style.removeProperty("--t"));
        return;
      }
      if (!visible) return;
      const t = now / 1000;
      const bs = bodies.current;
      const rest = bs.map((b, i) => {
        const s = seeds[i];
        const target = calm.matches || b.pin || b.drag ? 0 : b.hot ? 0.3 : 1;
        b.amp += (target - b.amp) * Math.min(1, dt * 2.5);
        const px = b.pin ? b.pin[0] * w : 0;
        const py = b.pin ? b.pin[1] * h : 0;
        return [
          px + Math.sin(t * s.w1 + s.p) * 9 * b.amp,
          py + Math.cos(t * s.w2 + s.p * 0.7) * 7 * b.amp + (b.hot && !b.drag ? -4 : 0),
        ];
      });
      const dev = bs.map((b, i) => [b.x - rest[i][0], b.y - rest[i][1]]);
      bs.forEach((b, i) => {
        let tx: number, ty: number;
        if (b.drag) {
          tx = b.drag.tx;
          ty = b.drag.ty;
        } else {
          tx = rest[i][0];
          ty = rest[i][1];
          for (const [a, c] of segments) {
            const j = a === i ? c : c === i ? a : -1;
            if (j < 0) continue;
            tx += dev[j][0] * SYMPATHY;
            ty += dev[j][1] * SYMPATHY;
          }
        }
        const k = b.drag ? 280 : 95;
        const damp = b.drag ? 24 : 11;
        b.vx += (k * (tx - b.x) - damp * b.vx) * dt;
        b.vy += (k * (ty - b.y) - damp * b.vy) * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const tilt = Math.max(-12, Math.min(12, b.vx * 0.014));
        b.rot += (tilt - b.rot) * Math.min(1, dt * 10);
        els[i]?.style.setProperty("--t", `translate3d(${b.x.toFixed(2)}px, ${b.y.toFixed(2)}px, 0) rotate(${b.rot.toFixed(2)}deg)`);
      });

      const sp = spotsRef.current;
      const pos = (i: number) => [(sp[i].x / 100) * w + bs[i].x, (sp[i].y / 100) * h + bs[i].y];
      segments.forEach(([a, b], k) => {
        const [x1, y1] = pos(a);
        const [x2, y2] = pos(b);
        for (const el of [lines[k], grads[k]]) {
          el.setAttribute("x1", x1.toFixed(1));
          el.setAttribute("y1", y1.toFixed(1));
          el.setAttribute("x2", x2.toFixed(1));
          el.setAttribute("y2", y2.toFixed(1));
        }
        lines[k].classList.toggle("is-hot", bs[a].hot || bs[b].hot);
        const f = (t / 3.4 + k * 0.37) % 1;
        const u = k % 2 ? 1 - f : f;
        sparks[k].setAttribute("cx", (x1 + (x2 - x1) * u).toFixed(1));
        sparks[k].setAttribute("cy", (y1 + (y2 - y1) * u).toFixed(1));
        sparks[k].style.opacity = calm.matches ? "0" : Math.sin(Math.PI * f).toFixed(3);
      });
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const setHot = (i: number, hot: boolean) => {
    const b = bodies.current[i];
    b.hot = hot || !!b.drag;
    starRefs.current[i]?.classList.toggle("is-hot", b.hot);
  };

  const onPointerDown = (i: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || matchMedia(MOBILE).matches) return;
    // Otherwise the press starts a text selection, and the next press drags that selection natively.
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    const b = bodies.current[i];
    const root = rootRef.current!;
    const el = starRefs.current[i]!;
    b.drag = { sx: e.clientX, sy: e.clientY, ox: b.x, oy: b.y, tx: b.x, ty: b.y, moved: false };
    const move = (ev: PointerEvent) => {
      const d = b.drag!;
      const dx = ev.clientX - d.sx;
      const dy = ev.clientY - d.sy;
      if (!d.moved && Math.hypot(dx, dy) < DRAG_START) return;
      if (!d.moved) {
        d.moved = true;
        root.classList.add("is-dragging");
        document.body.classList.add("is-dragging-star");
        el.classList.add("is-held");
      }
      const hx = (spotsRef.current[i].x / 100) * root.clientWidth;
      const hy = (spotsRef.current[i].y / 100) * root.clientHeight;
      d.tx = Math.max(16, Math.min(root.clientWidth - 16, hx + d.ox + dx)) - hx;
      d.ty = Math.max(84, Math.min(root.clientHeight - 40, hy + d.oy + dy)) - hy;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const d = b.drag!;
      b.drag = null;
      root.classList.remove("is-dragging");
      document.body.classList.remove("is-dragging-star");
      el.classList.remove("is-held");
      if (d.moved) {
        b.pin = [d.tx / root.clientWidth, d.ty / root.clientHeight];
        el.classList.add("is-pinned");
        savePins();
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
      }
      setHot(i, el.matches(":hover"));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const unpin = (i: number) => {
    bodies.current[i].pin = null;
    starRefs.current[i]?.classList.remove("is-pinned");
    savePins();
  };

  return (
    <div ref={rootRef} className="constellation">
      <svg className="stars-lines" aria-hidden>
        <defs>
          {segments.map(([a, b], k) => (
            <linearGradient key={k} id={`${uid}-seg-${k}`} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor={items[a].color ?? "#e8b9ff"} />
              <stop offset="1" stopColor={items[b].color ?? "#e8b9ff"} />
            </linearGradient>
          ))}
        </defs>
        {segments.map((_, k) => (
          <line key={k} stroke={`url(#${uid}-seg-${k})`} />
        ))}
        {segments.map(([a, b], k) => {
          const c = (k % 2 ? items[a] : items[b]).color ?? "#fff";
          return <circle key={k} r="1.8" fill="#fff" style={{ color: c }} />;
        })}
      </svg>

      <ul className="stars">
        {items.map((item, i) => {
          const spot = spots[i];
          const style = {
            "--x": `${spot.x}%`,
            "--y": `${spot.y}%`,
            "--c": item.color ?? "#e8b9ff",
            "--c2": item.tint ?? item.color ?? "#ffd9a8",
            "--d": i,
          } as CSSProperties;
          const pinned = !!bodies.current[i]?.pin;
          return (
            <li
              key={item.title}
              ref={(el) => { starRefs.current[i] = el; }}
              className={`star star--${spot.side}${item.accent ? " star--key" : ""}${pinned ? " is-pinned" : ""}`}
              style={style}
            >
              <div
                className="star-body"
                onPointerDown={onPointerDown(i)}
                onPointerEnter={() => setHot(i, true)}
                onPointerLeave={() => setHot(i, false)}
                onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}
              >
                <span className="star-grip" onDoubleClick={() => unpin(i)} aria-hidden>
                  {item.accent && (
                    <>
                      <i className="star-orbit" />
                      <i className="star-orbit star-orbit--back" />
                      <i className="star-spark" style={{ "--a": "-30deg", "--s": "0s" } as CSSProperties} />
                      <i className="star-spark" style={{ "--a": "110deg", "--s": "-1.4s" } as CSSProperties} />
                      <i className="star-spark" style={{ "--a": "220deg", "--s": "-2.9s" } as CSSProperties} />
                    </>
                  )}
                  <i className="star-halo" />
                  <i className="star-dot" />
                </span>
                <div className="star-label">
                  {item.href ? (
                    <a className="star-title" href={item.href} target="_blank" rel="noreferrer" draggable={false}>
                      <span className="star-name gloss">{item.title}</span>
                      <span className="panel-go" aria-hidden>↗</span>
                    </a>
                  ) : (
                    <b className="star-title"><span className="star-name gloss">{item.title}</span></b>
                  )}
                  <span className="star-note">{item.note}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
