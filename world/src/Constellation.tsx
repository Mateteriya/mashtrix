import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { IndexItem } from "./sections";
import { screenRects, type ScreenRect } from "./screenRects";
import { bendPath, type Pt } from "./bendPath";
import { isResting } from "./wake";
import { getPicked, getResetTick, isArrange, localStars, pick, savedStars, storeLocalStars, useLayoutVersion } from "./layout";

export interface Spot {
  x: number;
  y: number;
  side: "l" | "r";
  /** Label and dot size relative to the default star. */
  scale?: number;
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
  zoom: number;
  amp: number;
  rot: number;
  hot: boolean;
  drag: { sx: number; sy: number; ox: number; oy: number; tx: number; ty: number; moved: boolean } | null;
}

interface Props {
  items: IndexItem[];
  /** Anchors in % of the container. */
  spots: Spot[];
  /** Indices joined by the decorative chain. */
  chains: number[][];
  /** Thin beaded return paths through these indices, bent around the labels and `avoid` objects. */
  loops?: number[][];
  /** Keys of `screenRects` the loops keep clear of. */
  avoid?: string[];
  store: string;
  onExhibit?: (id: string) => void;
}

const BEAD_GAP = 11;
const COMET_TAIL = 8;
/** Room kept between a loop and anything it bends around, px. */
const CLEARANCE = 12;
/** Layout is re-read this often, in frames; boxes are carried along with the stars in between. */
const MEASURE_EVERY = 30;

const hexRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixHex = (a: number[], b: number[], f: number) =>
  `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",")})`;

const inflate = (r: ScreenRect, m: number, dx = 0, dy = 0): ScreenRect =>
  ({ l: r.l - m + dx, t: r.t - m + dy, r: r.r + m + dx, b: r.b + m + dy });

/**
 * Floating, draggable project stars joined by a live chain.
 * Positions are written straight to the DOM every frame, React only renders the markup.
 */
export function Constellation({ items: all, spots: authored, chains, loops = [], avoid = [], store, onExhibit }: Props) {
  useLayoutVersion();
  const items = all.slice(0, authored.length);
  const saved = savedStars(store);
  const spots = authored.map((s, i) => {
    const o = items[i] && saved[items[i].title];
    return o ? { ...s, x: s.x + o.x * 100, y: s.y + o.y * 100, scale: (s.scale ?? 1) * o.scale } : s;
  });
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
  const rings = loops.filter((l) => l.every((i) => i < items.length));
  const bonds = [...segments, ...rings.flatMap((l) => l.slice(1).map((b, k) => [l[k], b] as const))];
  const loopHot = useRef<boolean[]>([]);

  const resetAt = useRef(getResetTick());
  if (bodies.current.length !== items.length) {
    const pins = localStars(store);
    bodies.current = items.map((it) => {
      const p = pins[it.title];
      return {
        x: 0, y: 0, vx: 0, vy: 0, amp: 1, rot: 0, hot: false, drag: null,
        pin: p && (p.x || p.y) ? [p.x, p.y] : null,
        zoom: p?.scale ?? 1,
      };
    });
  } else if (resetAt.current !== getResetTick()) {
    bodies.current.forEach((b) => {
      b.pin = null;
      b.zoom = 1;
      b.x = b.y = b.vx = b.vy = 0;
    });
  }
  resetAt.current = getResetTick();

  const savePins = () => {
    const out: Record<string, { x: number; y: number; scale: number }> = {};
    bodies.current.forEach((b, i) => {
      if (b.pin || b.zoom !== 1) out[items[i].title] = { x: b.pin?.[0] ?? 0, y: b.pin?.[1] ?? 0, scale: b.zoom };
    });
    storeLocalStars(store, out);
  };

  const choose = (i: number) => {
    const b = bodies.current[i];
    const root = rootRef.current!;
    pick({
      key: `${store}:${items[i].title}`,
      label: items[i].title,
      nudge: (dx, dy) => {
        const [x, y] = b.pin ?? [0, 0];
        b.pin = [x + dx / root.clientWidth, y + dy / root.clientHeight];
        savePins();
      },
      zoom: (f) => {
        b.zoom = Math.min(2.2, Math.max(0.5, b.zoom * f));
        starRefs.current[i]?.style.setProperty("--star-scale", String((spotsRef.current[i].scale ?? 1) * b.zoom));
        savePins();
      },
    });
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const svg = root.querySelector<SVGSVGElement>(".stars-lines")!;
    const lines = Array.from(svg.querySelectorAll<SVGLineElement>(":scope > line"));
    const grads = Array.from(svg.querySelectorAll<SVGLinearGradientElement>(":scope > defs > linearGradient"));
    const sparks = Array.from(svg.querySelectorAll<SVGCircleElement>(":scope > circle"));
    const loopEls = Array.from(svg.querySelectorAll<SVGGElement>(":scope > .loop")).map((g) => ({
      g,
      grad: g.querySelector("linearGradient")!,
      thread: g.querySelector<SVGPathElement>(".loop-thread")!,
      hit: g.querySelector<SVGPathElement>(".loop-hit")!,
      beads: g.querySelector<SVGGElement>(".loop-beads")!,
      comet: Array.from(g.querySelectorAll<SVGCircleElement>(".loop-comet circle")),
      pool: [] as SVGCircleElement[],
      phase: Math.random(),
    }));
    const ringColors = rings.map((l) => [hexRgb(items[l[0]].color ?? "#ffffff"), hexRgb(items[l[l.length - 1]].color ?? "#ffffff")]);
    let tick = 0;
    let labelBoxes: (ScreenRect | null)[] = [];
    let fixedBoxes: ScreenRect[] = [];
    let floatingBoxes: ScreenRect[] = [];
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
      if (isResting(now) && now - last < 31) return;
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
      const sp = spotsRef.current;
      const pos = (i: number): Pt => [(sp[i].x / 100) * w + bs[i].x, (sp[i].y / 100) * h + bs[i].y];
      // Read before this frame's writes, so the read does not force an extra layout.
      const box = rings.length ? root.getBoundingClientRect() : null;
      if (box && tick-- <= 0) {
        tick = MEASURE_EVERY;
        labelBoxes = items.map((it, i) => {
          const el = els[i]?.querySelector(".star-label");
          if (!el || it.ghost) return null;
          const r = el.getBoundingClientRect();
          const [x, y] = pos(i);
          return { l: r.left - box.left - x, t: r.top - box.top - y, r: r.right - box.left - x, b: r.bottom - box.top - y };
        });
        const head = root.parentElement?.querySelector(".scene-head")?.getBoundingClientRect();
        fixedBoxes = head ? [{ l: head.left - box.left, t: head.top - box.top, r: head.right - box.left, b: head.bottom - box.top }] : [];
        floatingBoxes = Array.from(document.querySelectorAll(".place-label"), (el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
          .map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
      }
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
          for (const [a, c] of bonds) {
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

      if (box) rings.forEach((ring, k) => {
        const el = loopEls[k];
        const obstacles: ScreenRect[] = [];
        labelBoxes.forEach((lb, i) => {
          if (!lb) return;
          const [x, y] = pos(i);
          obstacles.push(inflate(lb, CLEARANCE, x, y));
        });
        fixedBoxes.forEach((r) => obstacles.push(inflate(r, CLEARANCE)));
        floatingBoxes.forEach((r) => obstacles.push(inflate(r, CLEARANCE, -box.left, -box.top)));
        for (const id of avoid) {
          const r = screenRects.get(id);
          if (r) obstacles.push(inflate(r, CLEARANCE, -box.left, -box.top));
        }
        const pts = bendPath(ring.map(pos), obstacles);
        const d = "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
        el.thread.setAttribute("d", d);
        el.hit.setAttribute("d", d);
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[pts.length - 1];
        el.grad.setAttribute("x1", x1.toFixed(1));
        el.grad.setAttribute("y1", y1.toFixed(1));
        el.grad.setAttribute("x2", x2.toFixed(1));
        el.grad.setAttribute("y2", y2.toFixed(1));

        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        const total = cum[cum.length - 1] || 1;
        const at = (s: number): Pt => {
          let lo = 0;
          let hi = cum.length - 1;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] <= s) lo = mid; else hi = mid;
          }
          const f = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
          return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f];
        };

        const hot = !!loopHot.current[k] || ring.some((i) => bs[i].hot);
        el.g.classList.toggle("is-hot", hot);
        const [ca, cb] = ringColors[k];
        const n = Math.floor(total / BEAD_GAP);
        while (el.pool.length < n) {
          const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          el.beads.appendChild(c);
          el.pool.push(c);
        }
        el.pool.forEach((c, j) => {
          if (j >= n) { c.style.display = "none"; return; }
          c.style.display = "";
          const s = ((j + 0.5) * total) / n;
          const [x, y] = at(s);
          // Pulses run towards the first star, the direction the cycle goes.
          const wave = calm.matches ? 0.35 : Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (s / 190 - t * 0.55)), 6);
          c.setAttribute("cx", x.toFixed(1));
          c.setAttribute("cy", y.toFixed(1));
          c.setAttribute("r", (0.95 + wave * 0.9 + (hot ? 0.25 : 0)).toFixed(2));
          c.style.opacity = (0.3 + 0.7 * wave).toFixed(3);
          c.setAttribute("fill", mixHex(ca, cb, s / total));
        });

        el.phase += dt / (hot ? 3.4 : 6.5);
        const u = (el.phase % 1) / 0.45;
        const eased = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2;
        el.comet.forEach((c, j) => {
          const s = eased * total - j * 7;
          if (calm.matches || u >= 1 || s < 0) { c.style.opacity = "0"; return; }
          const [x, y] = at(s);
          c.setAttribute("cx", x.toFixed(1));
          c.setAttribute("cy", y.toFixed(1));
          c.setAttribute("r", (2.6 - j * 0.26).toFixed(2));
          c.setAttribute("fill", j === 0 ? "#fff" : mixHex(ca, cb, s / total));
          c.style.opacity = ((1 - j / COMET_TAIL) * Math.sin(Math.PI * u) ** 0.6).toFixed(3);
        });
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

  const hoverLoop = (k: number, on: boolean) => {
    loopHot.current[k] = on;
    rings[k].forEach((i) => setHot(i, on));
  };

  const onPointerDown = (i: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || matchMedia(MOBILE).matches) return;
    // Otherwise the press starts a text selection, and the next press drags that selection natively.
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    if (isArrange()) choose(i);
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
    bodies.current[i].zoom = 1;
    starRefs.current[i]?.style.setProperty("--star-scale", String(spotsRef.current[i].scale ?? 1));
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
        {rings.map((ring, k) => (
          <g key={`loop-${k}`} className="loop">
            <linearGradient id={`${uid}-loop-${k}`} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor={items[ring[0]].color ?? "#fff"} />
              <stop offset="1" stopColor={items[ring[ring.length - 1]].color ?? "#fff"} />
            </linearGradient>
            <path className="loop-thread" stroke={`url(#${uid}-loop-${k})`} />
            <g className="loop-beads" />
            <g className="loop-comet">
              {Array.from({ length: COMET_TAIL }, (_, j) => <circle key={j} />)}
            </g>
            <path className="loop-hit" onPointerEnter={() => hoverLoop(k, true)} onPointerLeave={() => hoverLoop(k, false)} />
          </g>
        ))}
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
            "--star-scale": (spot.scale ?? 1) * (bodies.current[i]?.zoom ?? 1),
          } as CSSProperties;
          const pinned = !!bodies.current[i]?.pin;
          return (
            <li
              key={item.title}
              ref={(el) => { starRefs.current[i] = el; }}
              className={`star star--${spot.side}${item.accent ? " star--key" : ""}${item.ghost ? " star--ghost" : ""}${pinned ? " is-pinned" : ""}${isArrange() && getPicked()?.key === `${store}:${item.title}` ? " is-chosen" : ""}`}
              style={style}
            >
              <div
                className="star-body"
                onPointerDown={onPointerDown(i)}
                onPointerEnter={() => setHot(i, true)}
                onPointerLeave={() => setHot(i, false)}
                onClickCapture={(e) => { if (suppressClick.current || isArrange()) { e.preventDefault(); e.stopPropagation(); } }}
                onClick={() => { if (!suppressClick.current && item.exhibit && onExhibit) onExhibit(item.exhibit); }}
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
                  {item.exhibit && onExhibit ? (
                    <button
                      type="button"
                      className="star-title"
                      draggable={false}
                      onClick={(e) => { e.stopPropagation(); if (!suppressClick.current) onExhibit(item.exhibit!); }}
                    >
                      <span className="star-name gloss">{item.title}</span>
                    </button>
                  ) : item.href ? (
                    <a className="star-title" href={item.href} target="_blank" rel="noreferrer" draggable={false}>
                      <span className="star-name gloss">{item.title}</span>
                      <span className="panel-go" aria-hidden>↗</span>
                    </a>
                  ) : (
                    <b className="star-title"><span className="star-name gloss">{item.title}</span></b>
                  )}
                  {item.note && <span className="star-note">{item.note}</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
