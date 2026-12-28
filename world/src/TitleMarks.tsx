import { useEffect, useRef, type CSSProperties } from "react";
import { useOverlay } from "./Overlay";
import { screenRects } from "./screenRects";
import { isResting } from "./wake";

const DEPTH = [8, 7, 6, 5, 4, 3, 2, 1];

/** Volumetric iridescent wordmark for the corner brand. */
export function BrandMark({ text }: { text: string }) {
  return (
    <span className="brand-mark" aria-hidden>
      <span className="brand-word">
        <i className="brand-glow" data-text={text} />
        <i className="brand-rim" data-text={text} />
        <i className="brand-depth">
          {DEPTH.map((d) => (
            <i key={d} data-text={text} style={{ "--z": d } as CSSProperties} />
          ))}
        </i>
        <b className="brand-face">{text}</b>
        <i className="brand-sheen" data-text={text} />
      </span>
    </span>
  );
}

const GLYPHS = "01アイウエオカキクケコサシスセソЖЯФЦШ<>/\\=+*#";
const FONT = '"Tektur", "Unbounded", "Manrope", sans-serif';

function layer(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function tint(mask: HTMLCanvasElement, fill: string | ((g: CanvasRenderingContext2D) => CanvasGradient)) {
  const [c, g] = layer(mask.width, mask.height);
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = typeof fill === "string" ? fill : fill(g);
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

interface Cell { x: number; y: number; col: number; row: number; seed: number }

/** Deep neon ramp taken from the island: emerald, electric blue, violet, magenta. */
const RAMP: [number, number, number][] = [
  [0, 214, 120],
  [0, 170, 255],
  [60, 90, 255],
  [160, 50, 255],
  [235, 20, 170],
];

function ramp(u: number, gain: number) {
  const p = Math.min(0.9999, Math.max(0, u)) * (RAMP.length - 1);
  const i = Math.floor(p);
  const k = p - i;
  const c = RAMP[i].map((v, j) => Math.min(255, Math.round((v + (RAMP[i + 1][j] - v) * k) * gain)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function rampFill(g: CanvasRenderingContext2D, x0: number, x1: number, gain: number) {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  RAMP.forEach((_, i) => gr.addColorStop(i / (RAMP.length - 1), ramp(i / (RAMP.length - 1), gain)));
  return gr;
}

/** Techno-matrix title: extruded neon letters filled with falling light and short bursts of interference. */
export function MatrixTitle({ text, ready }: { text: string; ready: boolean }) {
  const word = text.toUpperCase();
  const sizer = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLSpanElement>(null);
  const tether = useRef<SVGPathElement>(null);
  const overlay = useOverlay<HTMLHeadingElement>("hero.title", text);

  useEffect(() => {
    const box = sizer.current;
    const out = canvas.current;
    const node = stage.current;
    if (!box || !out || !node || !ready) return;
    const aim = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e: PointerEvent) => {
      aim.tx = (e.clientX / innerWidth) * 2 - 1;
      aim.ty = (e.clientY / innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    const ctx = out.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let alive = true;
    let visible = true;
    let draw: ((t: number) => void) | null = null;
    const start = performance.now();
    let last = 0;

    const build = () => {
      const cs = getComputedStyle(box);
      const size = parseFloat(cs.fontSize);
      const bw = box.offsetWidth;
      const bh = box.offsetHeight;
      if (!bw || !bh) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const padX = Math.round(size * 0.5);
      const padY = Math.round(size * 0.5);
      const padB = Math.round(size * 0.75);
      const W = Math.ceil((bw + padX * 2) * dpr);
      const H = Math.ceil((bh + padY + padB) * dpr);
      out.width = W;
      out.height = H;
      out.style.width = `${bw + padX * 2}px`;
      out.style.height = `${bh + padY + padB}px`;
      out.style.left = `${-padX}px`;
      out.style.top = `${-padY}px`;

      const fs = size * dpr;
      const ox = padX * dpr;
      const oy = padY * dpr;
      const font = `800 ${fs}px ${FONT}`;
      const spacing = cs.letterSpacing === "normal" ? "0px" : `${parseFloat(cs.letterSpacing) * dpr}px`;

      const [mask, m] = layer(W, H);
      m.font = font;
      m.letterSpacing = spacing;
      m.textBaseline = "alphabetic";
      const metrics = m.measureText(word);
      const asc = metrics.fontBoundingBoxAscent ?? fs * 0.8;
      const desc = metrics.fontBoundingBoxDescent ?? fs * 0.2;
      const base = oy + (bh * dpr - (asc + desc)) / 2 + asc;
      m.fillStyle = "#fff";
      m.fillText(word, ox, base);

      const top = base - metrics.actualBoundingBoxAscent;
      const bottom = base + metrics.actualBoundingBoxDescent;
      const left = ox;
      const right = ox + metrics.width;

      const step = Math.max(2, Math.round(fs / 26));
      const pixels = m.getImageData(0, 0, W, H).data;
      const cells: Cell[] = [];
      const cols = Math.ceil(W / step);
      const rows = Math.ceil(H / step);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = col * step;
          const y = row * step;
          const sx = Math.min(W - 1, x + (step >> 1));
          const sy = Math.min(H - 1, y + (step >> 1));
          if (pixels[(sy * W + sx) * 4 + 3] > 110) cells.push({ x, y, col, row, seed: Math.random() });
        }
      }

      const depth = Math.max(5, Math.round(fs * 0.2));
      const [body, b] = layer(W, H);
      const side = tint(mask, (g) => rampFill(g, left, right, 0.22));
      const rim = tint(mask, (g) => rampFill(g, left, right, 1));
      b.shadowColor = "rgba(60, 80, 255, 0.9)";
      b.shadowBlur = fs * 0.12;
      b.drawImage(rim, depth * 0.6 + dpr, depth + dpr);
      b.shadowBlur = 0;
      b.shadowColor = "transparent";
      for (let i = depth; i >= 1; i--) b.drawImage(side, i * 0.6, i);
      // A few lit strata inside the extrusion.
      b.globalAlpha = 0.28;
      for (let i = depth; i > 1; i -= Math.max(2, Math.round(depth / 5))) b.drawImage(rim, i * 0.6, i);
      b.globalAlpha = 1;

      const [glow, gl] = layer(W, H);
      gl.filter = `blur(${fs * 0.18}px)`;
      gl.drawImage(rim, depth * 0.3, depth * 0.5);
      gl.filter = "none";

      const face = tint(mask, (g) => rampFill(g, left, right, 0.42));

      const [edge, e] = layer(W, H);
      e.font = font;
      e.letterSpacing = spacing;
      e.lineJoin = "round";
      e.lineWidth = Math.max(1, fs * 0.02);
      e.strokeStyle = rampFill(e, left, right, 1.15);
      e.strokeText(word, ox, base);

      const cyan = tint(mask, "#0a6bff");
      const magenta = tint(mask, "#e0109a");

      // Pre-rendered LED grid; only the moving light is drawn per frame.
      const dot = step <= 2 ? step * 0.8 : step - Math.max(1, Math.round(step * 0.22));
      const [leds, l] = layer(W, H);
      const [hot, hc] = layer(W, H);
      const byCol: Cell[][] = Array.from({ length: cols }, () => []);
      for (const cell of cells) {
        const u = Math.min(1, Math.max(0, (cell.x - left) / Math.max(1, right - left)));
        const v = (cell.y - top) / Math.max(1, bottom - top);
        l.fillStyle = ramp(u, 0.82 + 0.22 * (1 - v) + cell.seed * 0.1);
        l.fillRect(cell.x, cell.y, dot, dot);
        hc.fillStyle = ramp(u, 1.45);
        hc.fillRect(cell.x, cell.y, dot, dot);
        byCol[cell.col].push(cell);
      }

      // Holographic floor under the word, echoing the island's rings.
      const floorY = bottom + depth + fs * 0.02;
      const floorX = (left + right) / 2 + depth * 0.3;
      const floorR = (right - left) * 0.52;
      const [floor, fl] = layer(W, H);
      fl.save();
      fl.translate(floorX, floorY);
      fl.scale(1, 0.11);
      const pool = fl.createRadialGradient(0, 0, 0, 0, 0, floorR);
      pool.addColorStop(0, "rgba(40, 60, 255, 0.4)");
      pool.addColorStop(0.6, "rgba(110, 30, 255, 0.14)");
      pool.addColorStop(1, "rgba(110, 30, 255, 0)");
      fl.fillStyle = pool;
      fl.beginPath();
      fl.arc(0, 0, floorR, 0, Math.PI * 2);
      fl.fill();
      fl.restore();
      const beam = fl.createLinearGradient(0, top, 0, floorY);
      beam.addColorStop(0, "rgba(40, 80, 255, 0)");
      beam.addColorStop(1, "rgba(40, 120, 255, 0.16)");
      fl.fillStyle = beam;
      fl.beginPath();
      fl.moveTo(left + fs * 0.1, top);
      fl.lineTo(right - fs * 0.1, top);
      fl.lineTo(floorX + floorR * 0.8, floorY);
      fl.lineTo(floorX - floorR * 0.8, floorY);
      fl.closePath();
      fl.fill();
      const [light, lc] = layer(W, H);
      const [trail, tc] = layer(1, 64);
      const tg = tc.createLinearGradient(0, 0, 0, 64);
      tg.addColorStop(0, "rgba(255,255,255,0)");
      tg.addColorStop(1, "rgba(255,255,255,1)");
      tc.fillStyle = tg;
      tc.fillRect(0, 0, 1, 64);
      const [sweep, sc] = layer(1, 64);
      const swg = sc.createLinearGradient(0, 0, 0, 64);
      swg.addColorStop(0, "rgba(255,255,255,0)");
      swg.addColorStop(0.5, "rgba(255,255,255,0.8)");
      swg.addColorStop(1, "rgba(255,255,255,0)");
      sc.fillStyle = swg;
      sc.fillRect(0, 0, 1, 64);

      const [frame, f] = layer(W, H);

      const drops = Array.from({ length: cols }, () => ({
        speed: 6 + Math.random() * 14,
        offset: Math.random() * rows * 2,
        len: 5 + Math.random() * 10,
      }));
      const rainStep = Math.max(8, Math.round(fs * 0.2));
      const rainCols = Math.ceil(W / rainStep);
      const rainRows = Math.ceil(H / rainStep);
      const rain = Array.from({ length: rainCols }, () => ({
        speed: 3 + Math.random() * 7,
        offset: Math.random() * 20,
        len: 3 + Math.floor(Math.random() * 5),
        chars: Array.from({ length: rainRows + 1 }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]),
      }));

      let burstAt = 1.6;
      let burstLen = 0.32;
      let slices: { y: number; h: number; dx: number }[] = [];
      let sliceTick = -1;

      draw = (t: number) => {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(floor, 0, 0);
        for (let i = 0; i < 3; i++) {
          const k = (t * 0.22 + i / 3) % 1;
          ctx.strokeStyle = ramp(0.25 + i * 0.3, 1);
          ctx.globalAlpha = Math.sin(Math.PI * k) * 0.38;
          ctx.lineWidth = Math.max(1, fs * 0.018);
          ctx.beginPath();
          ctx.ellipse(floorX, floorY, floorR * (0.55 + k * 0.45), floorR * 0.11 * (0.55 + k * 0.45), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Faint code rain behind the letters.
        ctx.font = `600 ${rainStep * 0.82}px "Consolas", monospace`;
        ctx.textBaseline = "top";
        for (let c = 0; c < rainCols; c++) {
          const r = rain[c];
          const head = (t * r.speed + r.offset) % (rainRows + r.len);
          const x = c * rainStep;
          const edgeFade = Math.sin(Math.PI * Math.min(1, Math.max(0, x / W)));
          for (let k = 0; k < r.len; k++) {
            const row = Math.floor(head) - k;
            if (row < 0 || row > rainRows) continue;
            const y = row * rainStep;
            const vFade = Math.sin(Math.PI * Math.min(1, y / H));
            const a = (1 - k / r.len) * 0.34 * edgeFade * edgeFade * vFade * vFade;
            if (a < 0.02) continue;
            if (!still && Math.random() < 0.02) r.chars[row] = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            ctx.fillStyle = k === 0 ? `rgba(0,230,160,${a * 1.5})` : `rgba(30,120,255,${a * 1.2})`;
            ctx.fillText(r.chars[row], x, y);
          }
        }

        if (!still && t > burstAt + burstLen) {
          burstAt = t + 2.6 + Math.random() * 3.4;
          burstLen = 0.22 + Math.random() * 0.3;
        }
        const glitch = !still && ((t >= burstAt && t < burstAt + burstLen) || (t > 0.4 && t < 0.75));
        const reveal = still ? 1 : Math.min(1, t / 1.3);

        f.clearRect(0, 0, W, H);
        f.globalAlpha = 0.7 + 0.12 * Math.sin(t * 2.1);
        f.drawImage(glow, 0, 0);
        f.globalAlpha = 1;

        const split = (glitch ? fs * 0.07 : fs * 0.018 + Math.sin(t * 1.3) * fs * 0.006);
        f.globalCompositeOperation = "lighter";
        f.globalAlpha = glitch ? 0.8 : 0.35;
        f.drawImage(cyan, -split, 0);
        f.drawImage(magenta, split, glitch ? fs * 0.02 : 0);
        f.globalAlpha = 1;
        f.globalCompositeOperation = "source-over";

        f.drawImage(body, 0, 0);
        f.drawImage(face, 0, 0);

        const front = left + (right - left) * reveal * 1.15;
        f.save();
        if (reveal < 1) {
          f.beginPath();
          f.rect(0, 0, front, H);
          f.clip();
        }
        f.drawImage(leds, 0, 0);

        lc.globalCompositeOperation = "source-over";
        lc.clearRect(0, 0, W, H);
        for (let c = 0; c < cols; c++) {
          if (!byCol[c].length) continue;
          const d = drops[c];
          const head = ((t * d.speed + d.offset) % (rows + d.len)) * step;
          const len = d.len * step;
          lc.drawImage(trail, c * step, head - len, step, len);
        }
        const scan = top + ((t * 0.45) % 1.4) * (bottom - top);
        const band = fs * 0.12;
        lc.drawImage(sweep, 0, scan - band, W, band * 2);
        if (reveal < 1) {
          lc.fillStyle = "#fff";
          lc.fillRect(front - (right - left) * 0.12, 0, (right - left) * 0.12, H);
        }
        lc.globalCompositeOperation = "source-in";
        lc.drawImage(hot, 0, 0);
        f.drawImage(light, 0, 0);
        f.restore();

        f.globalAlpha = 0.45 + 0.2 * Math.sin(t * 2.4);
        f.drawImage(edge, 0, 0);
        f.globalAlpha = 1;

        if (!glitch) {
          ctx.drawImage(frame, 0, 0);
        } else {
          const tick = Math.floor(t * 24);
          if (tick !== sliceTick) {
            sliceTick = tick;
            slices = [];
            let y = 0;
            while (y < H) {
              const h = Math.max(2, Math.round(fs * (0.05 + Math.random() * 0.22)));
              slices.push({ y, h, dx: Math.random() < 0.55 ? (Math.random() - 0.5) * fs * 0.4 : 0 });
              y += h;
            }
          }
          for (const s of slices) ctx.drawImage(frame, 0, s.y, W, s.h, s.dx, s.y, W, s.h);
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < 4; i++) {
            const y = top + Math.random() * (bottom - top);
            const x = left + Math.random() * (right - left);
            ctx.fillStyle = i % 2 ? "rgba(230,20,160,0.6)" : "rgba(20,110,255,0.6)";
            ctx.fillRect(x, y, fs * (0.3 + Math.random() * 1.2), Math.max(1, fs * 0.03));
          }
          ctx.globalCompositeOperation = "source-over";
        }
      };
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || !draw || now - last < (isResting(now) ? 66 : 33)) return;
      last = now;
      const t = (now - start) / 1000;
      draw(t);

      // Drift with the same rhythm as the island camera.
      aim.x += (aim.tx - aim.x) * 0.08;
      aim.y += (aim.ty - aim.y) * 0.08;
      const clock = now / 1000;
      const dx = Math.sin(clock * 0.18) * 3 + aim.x * 6;
      const dy = Math.sin(clock * 0.23) * 2 + aim.y * 4;
      node.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotateX(${(12 - aim.y * 5).toFixed(2)}deg) rotateY(${(-12 + aim.x * 8 + Math.sin(clock * 0.4) * 3).toFixed(2)}deg)`;

      const path = tether.current;
      const host = path?.ownerSVGElement?.parentElement;
      const target = screenRects.get("core");
      if (path && host) {
        if (!target) path.setAttribute("d", "");
        else {
          const h = host.getBoundingClientRect();
          const r = box.getBoundingClientRect();
          const x0 = r.right - h.left - r.width * 0.08;
          const y0 = r.bottom - h.top + r.height * 0.18;
          const x1 = (target.l + target.r) / 2 - h.left;
          const y1 = target.t + (target.b - target.t) * 0.35 - h.top;
          const mx = (x0 + x1) / 2;
          path.setAttribute("d", `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${mx.toFixed(1)} ${y0.toFixed(1)}, ${x1.toFixed(1)} ${(y0 + (y1 - y0) * 0.2).toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`);
        }
      }
    };

    const rebuild = () => {
      if (!alive) return;
      build();
      if (still && draw) draw(4);
    };

    rebuild();
    document.fonts.load(`800 40px ${FONT}`, word).then(rebuild, () => undefined);
    const ro = new ResizeObserver(rebuild);
    ro.observe(box);
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    io.observe(out);
    if (!still) raf = requestAnimationFrame(loop);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onPointer);
    };
  }, [word, ready]);

  return (
    <>
    <svg className="matrix-tether" aria-hidden>
      <path ref={tether} />
    </svg>
    <h1 className="hero-title matrix-title" aria-label={text} {...overlay}>
      <svg className="hero-orbit" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden>
        <path id="hero-orbit-path" d="M 4 30 A 96 22 0 1 0 196 30 A 96 22 0 1 0 4 30" />
        <circle r="2.2">
          <animateMotion dur="14s" repeatCount="indefinite">
            <mpath href="#hero-orbit-path" />
          </animateMotion>
        </circle>
      </svg>
      <span ref={stage} className="matrix-stage" aria-hidden>
        <span ref={sizer} className="matrix-sizer">{word}</span>
        <canvas ref={canvas} className="matrix-canvas" />
      </span>
    </h1>
    </>
  );
}
