import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Movable } from "./Arrange";
import { isArrange } from "./layout";
import { BRAIN_TOP } from "./BrainLandscape";
import { inVista } from "./vista";
import { shownLevel } from "./wake";
import { playCue } from "./audio/cues";
import "./drawPad.css";

const W = 1.5, H = 0.92, TOP = 0.085;
const CW = 640, CH = 392;
export const none = () => null;

export const palette = /* glsl */ `
  vec3 pal(float t) {
    vec3 a = vec3(0.0, 0.85, 1.0), b = vec3(0.45, 0.2, 1.0), c = vec3(1.0, 0.15, 0.6), d = vec3(1.0, 0.7, 0.25);
    t = fract(t) * 4.0;
    if (t < 1.0) return mix(a, b, smoothstep(0.0, 1.0, t));
    if (t < 2.0) return mix(b, c, smoothstep(1.0, 2.0, t));
    if (t < 3.0) return mix(c, d, smoothstep(2.0, 3.0, t));
    return mix(d, a, smoothstep(3.0, 4.0, t));
  }`;

export const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  void main() {
    vUv = uv;
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const uniforms = () => ({
  uT: { value: 0 },
  uHover: { value: 0 },
  uLive: { value: 0 },
  uTip: { value: new THREE.Vector3() },
  uFlash: { value: 0 },
});

/** Frame with running comets and a soft halo around the pad. */
const haloFrag = /* glsl */ `
  uniform float uT; uniform float uHover; uniform float uLive;
  varying vec2 vP;
  ${palette}
  void main() {
    vec2 q = abs(vP) - vec2(0.8, 0.5);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.03;
    float a = atan(vP.y * 1.6, vP.x) / 6.2832;
    float run = fract(a * 2.0 - uT * 0.35);
    float comet = pow(run, 6.0) + pow(run, 40.0);
    float breath = 0.5 + 0.5 * sin(uT * 2.0);
    float line = exp(-d * d * 2600.0);
    float out1 = max(d, 0.0);
    float halo = exp(-out1 * mix(9.0, 4.5, uLive)) * step(-0.02, d);
    float echo = fract(uT * 0.6);
    float rq = (d - echo * 0.55) * 30.0; float ring = exp(-rq * rq) * (1.0 - echo) * uLive;
    vec3 col = pal(a + uT * 0.08);
    float k = line * (0.45 + comet * 1.6 + uHover * 0.4 + uLive * 0.4)
      + halo * (0.16 + breath * 0.12 + comet * 0.25 + uHover * 0.25 + uLive * 0.25) + ring * 0.6;
    float edge = 1.0 - smoothstep(0.3, 0.75, out1);
    gl_FragColor = vec4(col * k * edge, 1.0);
    #include <colorspace_fragment>
  }`;

const faceFrag = /* glsl */ `
  uniform float uT; uniform float uHover; uniform float uLive; uniform float uFlash;
  uniform vec3 uTip;
  uniform sampler2D uInk;
  varying vec2 vUv; varying vec2 vP;
  ${palette}
  void main() {
    vec3 ink = texture2D(uInk, vUv).rgb;
    vec2 g = abs(fract(vP * 10.0) - 0.5);
    float dots = 1.0 - smoothstep(0.05, 0.12, length(g));
    float sq = (vP.x + vP.y * 0.5 - (fract(uT * 0.3) * 4.0 - 2.0)) * 5.0; float sweep = exp(-sq * sq);
    float tip = exp(-length(vP - uTip.xy) * 7.0) * uTip.z;
    vec2 e = abs(vP) / vec2(0.75, 0.46);
    float rim = pow(max(e.x, e.y), 6.0);
    vec3 col = vec3(0.012, 0.005, 0.04) + vec3(0.05, 0.02, 0.14) * uLive;
    col += pal(vP.x * 0.4 + uT * 0.1) * (dots * (0.08 + sweep * 0.5 + uLive * 0.25) + sweep * 0.05 + rim * (0.08 + uHover * 0.15 + uLive * 0.2) + tip * 0.25);
    col += ink * (0.9 + uLive * 0.6 + uFlash * 1.5);
    col += pal(vP.x + uT) * uFlash * (0.12 + rim * 0.6);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

const beamFrag = /* glsl */ `
  uniform float uT; uniform float uLive; uniform float uShow;
  varying vec2 vUv;
  ${palette}
  void main() {
    float s = 0.6 + 0.4 * sin(vUv.x * 60.0 + uT * 2.0);
    float k = (1.0 - vUv.y) * (1.0 - vUv.y) * s * 0.22 * uShow;
    gl_FragColor = vec4(pal(vUv.x + uT * 0.1) * k, 1.0);
    #include <colorspace_fragment>
  }`;

const trailVert = /* glsl */ `
  attribute float along;
  attribute float side;
  varying float vA; varying float vS;
  void main() {
    vA = along; vS = side;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const trailFrag = /* glsl */ `
  uniform float uHead; uniform float uFade; uniform float uHue;
  varying float vA; varying float vS;
  ${palette}
  void main() {
    if (vA > uHead) discard;
    float core = exp(-vS * vS * 18.0);
    float glow = exp(-vS * vS * 3.5) * 0.4;
    float hot = exp(-(uHead - vA) * 14.0);
    vec3 col = pal(uHue + vA * 0.5) * (core * 1.3 + glow) + vec3(1.0) * core * hot;
    gl_FragColor = vec4(col * uFade, 1.0);
    #include <colorspace_fragment>
  }`;

const sparkVert = /* glsl */ `
  attribute vec3 tint; attribute float size;
  uniform float uPx;
  varying vec3 vC;
  void main() {
    vC = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uPx / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const sparkFrag = /* glsl */ `
  varying vec3 vC;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = dot(p, p);
    float star = max(exp(-abs(p.x) * 14.0) * (1.0 - abs(p.y)), exp(-abs(p.y) * 14.0) * (1.0 - abs(p.x)));
    float k = (exp(-r * 9.0) + max(star, 0.0) * 0.7) * step(r, 1.0);
    gl_FragColor = vec4(vC * k, 1.0);
    #include <colorspace_fragment>
  }`;

const skyFrag = /* glsl */ `
  uniform sampler2D uSky; uniform float uT; uniform float uAge;
  varying vec2 vUv;
  ${palette}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float gone = clamp((uAge - 5.0) / 2.6, 0.0, 1.0);
    vec2 uv = vUv;
    uv.y -= gone * gone * 0.08;
    uv.x += sin(uv.y * 20.0 + uT * 3.0) * 0.012 * gone;
    vec3 ink = texture2D(uSky, uv).rgb;
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854;
      glow += texture2D(uSky, uv + vec2(cos(a), sin(a) * 1.6) * (0.018 + gone * 0.03)).rgb;
    }
    glow /= 8.0;
    float n = noise(vUv * vec2(16.0, 10.0)) * 0.65 + noise(vUv * vec2(48.0, 30.0)) * 0.35;
    float cut = gone * 1.3 - 0.15;
    float keep = smoothstep(cut, cut + 0.12, n);
    float burn = (1.0 - smoothstep(0.0, 0.12, abs(n - cut - 0.06))) * step(0.001, gone);
    float flash = exp(-max(uAge - 0.9, 0.0) * 3.0) * smoothstep(0.5, 0.9, uAge);
    float shimmer = 0.85 + 0.25 * sin(vUv.x * 9.0 + vUv.y * 5.0 - uT * 2.5);
    float m = max(glow.r, max(glow.g, glow.b));
    vec3 col = (ink * shimmer * (0.75 + flash * 1.0) + glow * (0.8 + flash * 1.6)) * keep;
    col += pal(n * 2.0 + uT * 0.3) * burn * min(1.0, m * 4.0) * 2.0;
    gl_FragColor = vec4(col * smoothstep(0.0, 0.5, uAge), 1.0);
    #include <colorspace_fragment>
  }`;

type Curve = (t: number) => [number, number];
const TAU = Math.PI * 2;
const CURVES: Curve[] = [
  (t) => { const a = t * TAU; const r = 0.5 * Math.cos(a * 2.5); return [Math.sin(a * 2) * 0.5 * (0.8 + r * 0.3), Math.cos(a * 3) * 0.42]; },
  (t) => { const a = t * TAU * 3; const r = 0.05 + t * 0.42; return [Math.cos(a) * r, Math.sin(a) * r]; },
  (t) => {
    const f = Math.min(t, 0.9999) * 5, i = Math.floor(f), u = f - i;
    const pt = (n: number) => { const a = Math.PI / 2 + n * 2 * TAU / 5; return [Math.cos(a) * 0.52, Math.sin(a) * 0.52]; };
    const p = pt(i), q = pt(i + 1);
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  },
];

function ribbon(curve: Curve) {
  const n = 220, pos: number[] = [], along: number[] = [], side: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y] = curve(t);
    const [x0, y0] = curve(Math.max(0, t - 0.004));
    const [x1, y1] = curve(Math.min(1, t + 0.004));
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / l * 0.07, ny = (x1 - x0) / l * 0.07;
    pos.push(x - nx, y - ny, 0, x + nx, y + ny, 0);
    along.push(t, t);
    side.push(-1, 1);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute("side", new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  return g;
}

export const glowMat = (fragmentShader: string, u: Record<string, THREE.IUniform>, vertexShader = vert) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

const SPARKS = 90;
const CYCLE = 6;
/** Quiet seconds after each sketch, varied so the rhythm feels less mechanical. */
const RESTS = [3, 4.5, 3.5];
const LOOP = RESTS.reduce((a, b) => a + CYCLE + b, 0);
function sketchAt(t: number) {
  let n = Math.floor(t / LOOP) * RESTS.length, u = t % LOOP;
  for (const rest of RESTS) {
    if (u < CYCLE + rest) break;
    u -= CYCLE + rest; n++;
  }
  return { n, c: u / CYCLE };
}

const STORE = "mashter.drawing.v1";
const GLYPHS = {
  clear: ["Стереть всё", "M8 20h12M5.5 14.5l8-8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L12 20H9l-3.5-3.2a1.6 1.6 0 0 1 0-2.3ZM10 10l6.5 6.5"],
  done: ["Готово", "M5 12.5l4.5 4.5L19 7.5"],
  close: ["Закрыть", "M7 7l10 10M17 7L7 17"],
} as const;
type Tool = keyof typeof GLYPHS;
function makeTools(act: (tool: Tool) => void) {
  const bar = document.createElement("div");
  bar.className = "pad-tools";
  for (const id of Object.keys(GLYPHS) as Tool[]) {
    const [label, d] = GLYPHS[id];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pad-tool pad-tool--" + id;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    b.addEventListener("click", () => act(id));
    bar.appendChild(b);
  }
  document.body.appendChild(bar);
  return bar;
}

/** The drawing plate: a floating quill invites visitors, and the plate grows and glows while they draw. */
export function DrawPad() {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const hitBox = useRef<THREE.Mesh>(null);
  const holo = useRef<THREE.Group>(null);
  const trail = useRef<THREE.Mesh>(null);
  const quill = useRef<THREE.Group>(null);
  const holoHit = useRef<THREE.Mesh>(null);
  const penMat = useRef<THREE.MeshBasicMaterial>(null);
  const get = useThree((s) => s.get);
  const sky = useRef<THREE.Mesh>(null);
  const tools = useRef<HTMLDivElement | null>(null);

  const fx = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CW; canvas.height = CH;
    const ctx = canvas.getContext("2d")!;
    const kept = document.createElement("canvas");
    kept.width = CW; kept.height = CH;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, CW, CH);
    kept.getContext("2d")!.drawImage(canvas, 0, 0);
    const skyTex = new THREE.CanvasTexture(kept);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    ctx.lineCap = ctx.lineJoin = "round";
    const ink = new THREE.CanvasTexture(canvas);
    ink.colorSpace = THREE.SRGBColorSpace;
    const u = uniforms();
    const sparks = new THREE.BufferGeometry();
    sparks.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    sparks.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    sparks.setAttribute("size", new THREE.BufferAttribute(new Float32Array(SPARKS), 1));
    return {
      ctx, kept, ink, u, skyTex,
      skyGeo: (() => {
        // Bent like a strip of the sky dome.
        const g = new THREE.PlaneGeometry(W, H, 24, 1), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 0.45);
        return g;
      })(),
      sky: glowMat(skyFrag, { uT: u.uT, uAge: { value: 0 }, uSky: { value: skyTex } }),
      halo: glowMat(haloFrag, u),
      face: new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: faceFrag, uniforms: { ...u, uInk: { value: ink } } }),
      beam: glowMat(beamFrag, { ...u, uShow: { value: 1 } }),
      trail: glowMat(trailFrag, { uHead: { value: 0 }, uFade: { value: 0 }, uHue: { value: 0 } }, trailVert),
      ribbons: CURVES.map(ribbon),
      sparks,
      sparkMat: glowMat(sparkFrag, { uPx: { value: 500 } }, sparkVert),
      parts: Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color(), life: 0, max: 1, size: 0 })),
      next: 0,
    };
  }, []);

  const st = useRef({
    hover: false, fresh: true, down: -1, open: false, sky: -1, from: new THREE.Vector3(), to: new THREE.Vector3(), span: 8, scale: 1, live: 0, hov: 0, show: 1,
    rise: new THREE.Vector3(), tilt: new THREE.Quaternion(), tip: new THREE.Vector2(), last: new THREE.Vector2(),
    hue: 0.5, grow: 1.8, emit: 0,
  });

  const emit = (x: number, y: number, z: number, hue: number, speed: number, size: number) => {
    const s = fx.parts[fx.next++ % SPARKS];
    s.p.set(x, y, z);
    s.v.set((Math.random() - 0.5) * speed, Math.random() * speed + 0.15, (Math.random() - 0.5) * speed);
    s.c.setHSL(hue % 1, 1, 0.6).multiplyScalar(1.4);
    s.max = s.life = 0.6 + Math.random() * 0.7;
    s.size = size * (0.6 + Math.random() * 0.8);
  };

  useEffect(() => {
    const s = st.current;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane();
    const at = new THREE.Vector3();
    const up = new THREE.Vector3();
    const cls = document.body.classList;
    const usable = () => !isArrange() && !inVista() && shownLevel() > 0;
    const { ctx, kept } = fx;
    const put = (to: CanvasRenderingContext2D, from: CanvasImageSource) => {
      to.globalCompositeOperation = "copy";
      to.drawImage(from, 0, 0, CW, CH);
      to.globalCompositeOperation = "source-over";
      fx.ink.needsUpdate = true;
    };
    try {
      const saved = localStorage.getItem(STORE);
      if (saved) {
        const img = new Image();
        img.onload = () => { put(kept.getContext("2d")!, img); put(ctx, kept); };
        img.src = saved;
      }
    } catch { /* storage may be blocked */ }
    const burst = () => { for (let i = 0; i < 40; i++) emit((Math.random() - 0.5) * W, TOP + 0.05, (Math.random() - 0.5) * H, Math.random(), 0.8, 0.12); };
    const act = (tool: Tool) => {
      if (!s.open) return;
      if (tool === "clear") {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, CW, CH);
        fx.ink.needsUpdate = true;
        burst();
        playCue("panel.button");
        return;
      }
      if (tool === "done") {
        put(kept.getContext("2d")!, ctx.canvas);
        try { localStorage.setItem(STORE, kept.toDataURL("image/jpeg", 0.9)); } catch { /* storage may be blocked */ }
        fx.u.uFlash.value = 1;
        const px = kept.getContext("2d")!.getImageData(0, 0, CW, CH).data;
        let any = false;
        for (let i = 0; i < px.length && !any; i += 12) any = px[i] + px[i + 1] + px[i + 2] > 150;
        if (any) {
          fx.skyTex.needsUpdate = true;
          s.sky = 0;
          body.current!.getWorldPosition(s.from);
          // Hang it in the sky behind the island, far enough for buildings to pass in front.
          const { camera, size } = get();
          const cam = camera as THREE.PerspectiveCamera;
          const ahead = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
          const along = Math.max(0, new THREE.Vector3(1, BRAIN_TOP, 1).sub(cam.position).dot(ahead));
          const dist = Math.max(along + 9, 26);
          const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist, aspect = size.width / size.height;
          s.span = Math.min(half * 2 * aspect * (aspect < 1 ? 0.6 : 0.26), half * 0.75);
          const probe = new THREE.Vector3(0, aspect < 1 ? 0.3 : 0.58, 0.5).unproject(cam).sub(cam.position).normalize();
          s.to.copy(cam.position).addScaledVector(probe, dist);
        }
        burst();
        playCue("panel.button");
      } else put(ctx, kept);
      s.open = false;
      s.down = -1;
      s.hover = false;
      cursor();
    };
    const bar = tools.current = makeTools(act);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") act("close"); };
    const cursor = () => {
      cls.toggle("pad-hover", s.hover || s.down >= 0);
      cls.toggle("pad-draw", s.down >= 0);
    };
    const aim = (e: PointerEvent) => {
      const { gl, camera } = get();
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const onScene = (e: PointerEvent) => {
      const t = e.target;
      const { events, gl } = get();
      if (!(t instanceof Element)) return false;
      if (t.closest("button, a, input, label, [data-overlay], .star-body, .scene-sheet, .hero .stars")) return false;
      const host = (events.connected as HTMLElement | undefined) ?? gl.domElement;
      return t === gl.domElement || host.contains(t);
    };
    const over = (e: PointerEvent) => {
      const box = hitBox.current;
      if (!box || !usable() || !onScene(e)) return false;
      aim(e);
      const mine = ray.intersectObject(box, false)[0] ?? (holo.current!.visible ? ray.intersectObject(holoHit.current!, false)[0] : undefined);
      if (!mine) return false;
      const others = get().internal.interaction.filter((o) => !isInside(root.current!, o) && !isInside(o, root.current!));
      const first = ray.intersectObjects(others, true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible && !isInside(h.object, root.current!));
      return !first || first.distance > mine.distance - 0.05;
    };
    const locate = (e: PointerEvent) => {
      const b = body.current!;
      aim(e);
      b.updateWorldMatrix(true, false);
      up.set(0, 1, 0).transformDirection(b.matrixWorld);
      plane.setFromNormalAndCoplanarPoint(up, b.localToWorld(at.set(0, TOP, 0)));
      if (!ray.ray.intersectPlane(plane, at)) return false;
      b.worldToLocal(at);
      s.tip.set(at.x, at.z);
      return true;
    };
    const stroke = (fresh: boolean) => {
      const x = (s.tip.x / W + 0.5) * CW, y = (s.tip.y / H + 0.5) * CH;
      const { ctx } = fx;
      const fx0 = fresh ? x : s.last.x, fy0 = fresh ? y : s.last.y;
      const len = Math.hypot(x - fx0, y - fy0);
      if (!fresh && len < 1.5) return;
      s.hue += len * 0.0012;
      const deg = (s.hue % 1) * 360;
      ctx.beginPath();
      ctx.moveTo(fx0, fy0);
      ctx.lineTo(x + 0.01, y);
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `hsla(${deg},100%,55%,0.12)`;
      ctx.lineWidth = 26;
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = `hsl(${deg},100%,62%)`;
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = `hsl(${deg},100%,88%)`;
      ctx.lineWidth = 4;
      ctx.stroke();
      s.last.set(x, y);
      fx.ink.needsUpdate = true;
      emit(s.tip.x, TOP + 0.03, s.tip.y, s.hue, 0.7, 0.16);
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || s.down >= 0 || !e.isPrimary || !over(e)) return;
      const r = root.current!;
      locate(e);
      const call = Math.abs(s.tip.x) > 0.95 || Math.abs(s.tip.y) > 0.65;
      if (call) s.tip.set(0, 0);
      if (s.live < 0.2) {
        // Rise toward the viewer and turn to face them, clearing nearby buildings.
        const { camera, size } = get();
        const cam = camera as THREE.PerspectiveCamera;
        const inv = r.getWorldQuaternion(new THREE.Quaternion()).invert();
        const face = inv.multiply(camera.getWorldQuaternion(new THREE.Quaternion()));
        s.tilt.copy(face).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 - 0.12));
        const eye = r.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
        const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(face);
        const dist = eye.length();
        const near = dist * 0.55;
        const seen = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * near;
        const phone = size.width <= 720;
        const width = Math.min(seen * (size.width / size.height) * (phone ? 0.8 : 0.36), seen * 0.9);
        s.grow = width / W;
        const goal = eye.clone().addScaledVector(ahead, near);
        s.rise.copy(goal).lerp(eye.clone().multiplyScalar(1 - 0.55), phone ? 0 : 0.35);
      }
      e.stopPropagation();
      e.preventDefault();
      s.open = true;
      if (call) return;
      window.getSelection()?.removeAllRanges();
      s.down = e.pointerId;
      s.hue += 0.17;
      s.fresh = true;
      if (s.live > 0.9) { stroke(true); s.fresh = false; }
      cursor();
    };
    const move = (e: PointerEvent) => {
      if (s.down >= 0) {
        if (e.pointerId !== s.down) return;
        e.stopPropagation();
        if (s.live > 0.9 && locate(e)) { stroke(s.fresh); s.fresh = false; }
        return;
      }
      if (e.pointerType === "touch" || e.buttons) return;
      const now = over(e);
      if (now) locate(e);
      if (now !== s.hover) { s.hover = now; cursor(); }
    };
    const upH = (e: PointerEvent) => {
      if (e.pointerId !== s.down) return;
      s.down = -1;
      if (e.pointerType === "touch") s.hover = false;
      else s.hover = over(e);
      cursor();
    };
    const swallow = (e: Event) => { if (s.down >= 0) e.stopPropagation(); };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", upH, true);
    window.addEventListener("pointercancel", upH, true);
    window.addEventListener("touchstart", swallow, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", upH, true);
      window.removeEventListener("pointercancel", upH, true);
      window.removeEventListener("touchstart", swallow, true);
      window.removeEventListener("keydown", key);
      bar.remove();
      cls.remove("pad-hover", "pad-draw");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx, get]);

  const tmp = useMemo(() => ({ v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() }), []);

  useFrame(({ clock, camera, size, gl }, delta) => {
    const s = st.current, b = body.current, h = holo.current, r = root.current;
    if (!b || !h || !r) return;
    const dt = Math.min(delta, 0.05), t = clock.elapsedTime;
    const ease = (v: number, to: number, k: number) => v + (to - v) * (1 - Math.exp(-dt * k));
    if (isArrange() || inVista()) { s.hover = false; s.open = false; }
    const open = s.open;
    fx.u.uFlash.value = ease(fx.u.uFlash.value, 0, 2.5);
    s.live = ease(s.live, open ? 1 : 0, open ? 10 : 4);
    s.hov = ease(s.hov, s.hover ? 1 : 0, 8);
    s.show = ease(s.show, open ? 0 : 1, 6);
    s.scale = ease(s.scale, open ? s.grow : s.hover ? 1.1 : 1, open ? 10 : 4);
    b.scale.setScalar(s.scale);
    b.quaternion.identity().slerp(s.tilt, s.live);
    b.position.copy(s.rise).multiplyScalar(s.live);

    fx.u.uT.value = t;
    fx.u.uHover.value = s.hov;
    fx.u.uLive.value = s.live;
    fx.u.uTip.value.set(s.tip.x, -s.tip.y, Math.max(s.hov * 0.6, s.down >= 0 ? 1 : 0));
    const bar = tools.current;
    if (bar) {
      const on = open && s.live > 0.6;
      bar.classList.toggle("is-on", on);
      if (on) {
        b.updateWorldMatrix(true, false);
        const rect = gl.domElement.getBoundingClientRect();
        const px = (x: number, z: number) => {
          b.localToWorld(tmp.v.set(x, TOP, z)).project(camera);
          tmp.v.x = rect.left + ((tmp.v.x + 1) / 2) * rect.width;
          tmp.v.y = rect.top + ((1 - tmp.v.y) / 2) * rect.height;
          return tmp.v;
        };
        const { x: l, y: top } = px(-0.85, -0.55);
        const { x: right, y: bottom } = px(0.85, 0.55);
        bar.classList.toggle("is-above", size.width <= 720);
        bar.style.transform = `translate(${l}px, ${top}px)`;
        bar.style.width = `${right - l}px`;
        bar.style.height = `${bottom - top}px`;
      }
    }

    // The quill sketches a shape in the air, facing the visitor.
    const sk = sky.current!;
    sk.visible = s.sky >= 0;
    if (sk.visible) {
      s.sky += dt;
      if (s.sky > 7.6 || inVista()) s.sky = -1;
      fx.sky.uniforms.uAge.value = Math.max(s.sky, 0);
      const fly = THREE.MathUtils.smoothstep(s.sky, 0, 1.6);
      tmp.v.lerpVectors(s.from, s.to, fly);
      tmp.v.y += Math.sin(fly * Math.PI) * 2 + Math.sin(t * 0.8) * 0.15;
      sk.position.copy(r.worldToLocal(tmp.v));
      sk.lookAt(camera.getWorldPosition(tmp.w));
      sk.rotateY(0.22);
      sk.scale.setScalar((s.span / W / r.getWorldScale(tmp.w).x) * (0.3 + 0.7 * fly) * (1 + Math.max(0, s.sky - 5) * 0.04));
    }

    const { n, c } = sketchAt(t);
    const head = Math.min(1, c / 0.5);
    const fade = Math.max(0, Math.min(1, (1 - c) / 0.2)) * s.show;
    fx.beam.uniforms.uShow.value = s.show * (c < 1 ? Math.min(1, c * 6, (1 - c) * 5) : 0);
    h.visible = s.sky < 0 && c < 1 && s.show > 0.02 && shownLevel() > 0;
    if (h.visible) {
      r.getWorldQuaternion(tmp.q).invert();
      camera.getWorldQuaternion(tmp.q2);
      h.quaternion.copy(tmp.q.multiply(tmp.q2));
      h.position.y = 1.25 + Math.sin(t * 1.3) * 0.05;
      h.scale.setScalar((1.35 + s.hov * 0.15) * (0.6 + 0.4 * s.show));
      const k = n % CURVES.length;
      trail.current!.geometry = fx.ribbons[k];
      const tu = fx.trail.uniforms;
      tu.uHead.value = head;
      tu.uFade.value = fade * (1 + s.hov * 0.4);
      tu.uHue.value = n * 0.23;
      const [x, y] = CURVES[k](head);
      const lift = c > 0.5 ? Math.sin(Math.min(1, (c - 0.5) / 0.5) * Math.PI) * 0.25 : 0;
      quill.current!.position.set(x + lift * 0.6, y + lift, 0.05);
      quill.current!.rotation.z = -0.6 + Math.sin(t * 9) * (head < 1 ? 0.08 : 0.02);
      quill.current!.scale.setScalar(Math.max(0.001, Math.min(1, c * 12, (1 - c) * 6)));
      penMat.current?.color.setHSL((0.5 + n * 0.23 + head * 0.4) % 1, 1, 0.6);
      if (head < 1 && Math.random() < dt * 25) {
        b.worldToLocal(h.localToWorld(tmp.v.set(x, y, 0)));
        emit(tmp.v.x, tmp.v.y, tmp.v.z, 0.5 + n * 0.23 + head * 0.4, 0.4, 0.14);
      }
    }
    s.emit += dt * (open ? 22 : 7);
    while (s.emit > 1) {
      s.emit--;
      const a = Math.random() * TAU;
      emit(Math.cos(a) * 0.85, 0.1, Math.sin(a) * 0.55, 0.5 + Math.random() * 0.45, 0.25, 0.12);
    }
    const P = fx.sparks.attributes.position as THREE.BufferAttribute;
    const C = fx.sparks.attributes.tint as THREE.BufferAttribute;
    const S = fx.sparks.attributes.size as THREE.BufferAttribute;
    const awake = shownLevel() > 0 ? 1 : 0;
    fx.parts.forEach((p, i) => {
      p.life -= dt;
      if (p.life <= 0) { S.setX(i, 0); return; }
      p.p.addScaledVector(p.v, dt);
      const k = Math.sin((p.life / p.max) * Math.PI) * awake;
      P.setXYZ(i, p.p.x, p.p.y, p.p.z);
      C.setXYZ(i, p.c.r * k, p.c.g * k, p.c.b * k);
      S.setX(i, p.size);
    });
    P.needsUpdate = C.needsUpdate = S.needsUpdate = true;
    const fov = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov);
    fx.sparkMat.uniforms.uPx.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan(fov / 2)) * r.getWorldScale(tmp.v).x * s.scale;
  });

  return (
    <Movable id="plate" lift={0.02}>
      <group ref={root} userData={{ noBatch: true }}>
        <group ref={body}>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[1.7, 0.08, 1.1]} />
            <meshStandardMaterial color="#1a0c34" emissive="#3b1dff" emissiveIntensity={0.5} metalness={0.12} roughness={0.42} />
          </mesh>
          <mesh material={fx.face} position={[0, TOP, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[W, H]} />
          </mesh>
          <mesh material={fx.halo} position={[0, 0.1, 0]} rotation-x={-Math.PI / 2} raycast={none} renderOrder={6}>
            <planeGeometry args={[3.3, 2.7]} />
          </mesh>
          <mesh material={fx.beam} position={[0, 0.6, 0]} scale={[1, 1.3, 0.65]} raycast={none} renderOrder={6}>
            <cylinderGeometry args={[0.55, 0.8, 0.8, 32, 1, true]} />
          </mesh>
          <points geometry={fx.sparks} material={fx.sparkMat} frustumCulled={false} raycast={none} renderOrder={8} />
          <mesh ref={hitBox} position={[0, 0.1, 0]} visible={false}>
            <boxGeometry args={[1.8, 0.3, 1.2]} />
          </mesh>
        </group>
        <mesh ref={sky} geometry={fx.skyGeo} material={fx.sky} visible={false} raycast={none} renderOrder={9} frustumCulled={false} />
        <group ref={holo}>
          <mesh ref={holoHit} visible={false} raycast={THREE.Mesh.prototype.raycast}>
            <circleGeometry args={[0.5, 16]} />
          </mesh>
          <mesh ref={trail} geometry={fx.ribbons[0]} material={fx.trail} raycast={none} renderOrder={7} frustumCulled={false} />
          <group ref={quill}>
            <mesh position={[0, 0.06, 0]} rotation-x={Math.PI} raycast={none}>
              <coneGeometry args={[0.045, 0.12, 12]} />
              <meshBasicMaterial ref={penMat} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.15, 0]} raycast={none}>
              <cylinderGeometry args={[0.04, 0.045, 0.07, 12]} />
              <meshBasicMaterial color="#ffd27a" toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.36, 0]} raycast={none}>
              <cylinderGeometry args={[0.025, 0.04, 0.36, 12]} />
              <meshBasicMaterial color="#c9b8ff" toneMapped={false} />
            </mesh>
          </group>
        </group>
      </group>
    </Movable>
  );
}

function isInside(o: THREE.Object3D, root: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === root) return true;
  return false;
}
