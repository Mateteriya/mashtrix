import { useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html, RoundedBox, Text } from "@react-three/drei";
import { URLS } from "./sections";
import monoton from "@fontsource/monoton/files/monoton-latin-400-normal.woff?url";
import pacifico from "@fontsource/pacifico/files/pacifico-latin-400-normal.woff?url";
import orbitron from "@fontsource/orbitron/files/orbitron-latin-700-normal.woff?url";
import comfortaa from "@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff?url";
import unboundedLatin from "@fontsource/unbounded/files/unbounded-latin-800-normal.woff?url";
import unboundedCyr from "@fontsource/unbounded/files/unbounded-cyrillic-600-normal.woff?url";
import manrope from "@fontsource/manrope/files/manrope-latin-700-normal.woff?url";

type Vec3 = [number, number, number];
type Mode = "steady" | "breathe" | "flicker" | "fire";
type Mount = "acrylic" | "plate" | "raw";

export interface Mood {
  name: string;
  key: string;
  fill: string;
  party?: boolean;
}

export const MOODS: Mood[] = [
  { name: "Сумерки", key: "#ffb86b", fill: "#7c3aed" },
  { name: "Аметист", key: "#c084fc", fill: "#4c1d95" },
  { name: "Лагуна", key: "#5eead4", fill: "#1e3a8a" },
  { name: "Фламинго", key: "#f9a8d4", fill: "#9d174d" },
  { name: "Глубина", key: "#60a5fa", fill: "#0b1446" },
  { name: "Праздник", key: "#ff6ad5", fill: "#6d28d9", party: true },
];

export const ANCHORS: { panel: THREE.Object3D | null } = { panel: null };

function tint(hex: string, toWhite: number) {
  return new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), toWhite);
}

let spillTexture: THREE.CanvasTexture | null = null;
function getSpill() {
  if (spillTexture) return spillTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  spillTexture = new THREE.CanvasTexture(c);
  return spillTexture;
}

function useLife(mode: Mode, party: boolean, hover: boolean) {
  const level = useRef(1);
  const seed = useMemo(() => Math.random() * 100, []);
  return (time: number, dt: number) => {
    let goal = 1;
    if (mode === "breathe") goal = 0.8 + 0.2 * Math.sin(time * 1.3 + seed);
    if (mode === "flicker") {
      const n = Math.sin(time * 37 + seed) * Math.sin(time * 11.3 + seed * 2);
      goal = n > 0.94 ? 0.2 : 1;
    }
    if (mode === "fire") goal = 0.82 + 0.1 * Math.sin(time * 9 + seed) + 0.08 * Math.sin(time * 23.7 + seed);
    if (party) goal *= 0.55 + 0.45 * Math.abs(Math.sin(time * 3 + seed));
    if (hover) goal *= 1.3;
    level.current += (goal - level.current) * Math.min(1, dt * (mode === "flicker" ? 30 : 8));
    return level.current;
  };
}

function open(href: string | undefined, e: ThreeEvent<MouseEvent>) {
  e.stopPropagation();
  if (!href || e.delta > 6) return;
  if (href.startsWith("mailto:")) window.location.href = href;
  else window.open(href, "_blank", "noopener");
}

function hoverHandlers(set: (v: boolean) => void, clickable: boolean) {
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      set(true);
      if (clickable) document.body.style.cursor = "pointer";
    },
    onPointerOut: () => {
      set(false);
      document.body.style.cursor = "";
    },
  };
}

const chrome = <meshStandardMaterial color="#e4e0f0" emissive="#3a3650" emissiveIntensity={0.6} metalness={0.45} roughness={0.25} />;

function Standoffs({ w, h, depth }: { w: number; h: number; depth: number }) {
  const at: [number, number][] = [[-w / 2, h / 2], [w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]];
  return (
    <>
      {at.map(([x, y], i) => (
        <group key={i} position={[x, y, depth / 2]}>
          <mesh rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.0035, 0.0035, depth, 12]} />
            {chrome}
          </mesh>
          <mesh position-z={depth / 2 + 0.002} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.006, 0.006, 0.004, 16]} />
            {chrome}
          </mesh>
        </group>
      ))}
    </>
  );
}

function roundedRect(w: number, h: number, r: number) {
  const pts: THREE.Vector3[] = [];
  const corner = (cx: number, cy: number, start: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = start + (i / 8) * (Math.PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0));
    }
  };
  corner(w / 2 - r, h / 2 - r, 0);
  corner(-w / 2 + r, h / 2 - r, Math.PI / 2);
  corner(-w / 2 + r, -h / 2 + r, Math.PI);
  corner(w / 2 - r, -h / 2 + r, (3 * Math.PI) / 2);
  return new THREE.CatmullRomCurve3(pts, true, "centripetal", 0.2);
}

function polyline(points: [number, number][], closed = false) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = points.map(([x, y]) => new THREE.Vector3(x, y, 0));
  if (closed) v.push(v[0].clone());
  for (let i = 0; i < v.length - 1; i++) path.add(new THREE.LineCurve3(v[i], v[i + 1]));
  return path;
}

function Tube({ curve, radius = 0.0035, color, level, segments = 64 }: { curve: THREE.Curve<THREE.Vector3>; radius?: number; color: THREE.Color; level: React.MutableRefObject<number>; segments?: number }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curve, segments, radius, 8, false), [curve, radius, segments]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => mat.current?.color.copy(color).multiplyScalar(1.8 * level.current));
  return (
    <mesh geometry={geo}>
      <meshBasicMaterial ref={mat} toneMapped={false} />
    </mesh>
  );
}

interface SignProps {
  text: string;
  font: string;
  size: number;
  color: string;
  position: Vec3;
  rotationY: number;
  href?: string;
  mode?: Mode;
  mount?: Mount;
  frame?: boolean;
  party?: boolean;
  spacing?: number;
  extra?: (bounds: { w: number; h: number }, color: THREE.Color, level: React.MutableRefObject<number>) => ReactNode;
}

function NeonSign({ text, font, size, color, position, rotationY, href, mode = "steady", mount = "acrylic", frame = false, party = false, spacing = 0, extra }: SignProps) {
  const [hover, setHover] = useState(false);
  const [bounds, setBounds] = useState({ w: size * text.length * 0.6, h: size });
  const life = useLife(mode, party, hover);
  const level = useRef(1);
  const core = useMemo(() => new THREE.Color(), []);
  const base = useMemo(() => tint(color, 0.28), [color]);
  const hue = useMemo(() => new THREE.Color(color), [color]);
  const textMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const spill = useRef<THREE.MeshBasicMaterial>(null);
  const lift = mount === "raw" ? 0.012 : 0.026;

  useFrame(({ clock }, dt) => {
    const l = life(clock.elapsedTime, dt);
    level.current = l;
    core.copy(base).multiplyScalar(1.35 * l);
    textMat.color.copy(core);
    if (spill.current) spill.current.opacity = 0.34 * l;
  });

  const padW = bounds.w + size * 0.7;
  const padH = bounds.h + size * 0.55;
  const frameCurve = useMemo(() => (frame ? roundedRect(bounds.w + size * 0.55, bounds.h + size * 0.45, Math.min(0.03, (bounds.h + size * 0.45) * 0.3)) : null), [frame, bounds.w, bounds.h, size]);

  return (
    <group position={position} rotation-y={rotationY} onClick={(e) => open(href, e)} {...hoverHandlers(setHover, !!href)}>
      <mesh position-z={0.002} renderOrder={5}>
        <planeGeometry args={[padW * 1.7, padH * 2.4]} />
        <meshBasicMaterial ref={spill} map={getSpill()} color={hue} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      {mount === "acrylic" && (
        <>
          <RoundedBox args={[padW, padH, 0.005]} radius={0.0024} smoothness={3} position-z={lift - 0.006}>
            <meshPhysicalMaterial color="#e8e4ff" transparent opacity={0.16} roughness={0.06} metalness={0} clearcoat={1} clearcoatRoughness={0.05} depthWrite={false} />
          </RoundedBox>
          <Standoffs w={padW - 0.024} h={padH - 0.02} depth={lift - 0.008} />
        </>
      )}
      {mount === "plate" && (
        <>
          <RoundedBox args={[padW, padH, 0.01]} radius={0.004} smoothness={3} position-z={lift - 0.01}>
            <meshStandardMaterial color="#231d30" emissive="#0e0a18" emissiveIntensity={1} metalness={0.55} roughness={0.35} />
          </RoundedBox>
          <Standoffs w={padW - 0.03} h={padH - 0.026} depth={lift - 0.015} />
        </>
      )}
      {mount === "raw" && <Standoffs w={bounds.w * 0.7} h={0} depth={lift - 0.002} />}

      <Text
        font={font}
        fontSize={size}
        letterSpacing={spacing}
        anchorX="center"
        anchorY="middle"
        position-z={lift}
        material={textMat}
        outlineWidth={size * 0.06}
        outlineBlur={size * 0.22}
        outlineColor={color}
        outlineOpacity={0.55}
        onSync={(t: { textRenderInfo?: { blockBounds: number[] } }) => {
          const b = t.textRenderInfo?.blockBounds;
          if (b) {
            const w = b[2] - b[0], h = b[3] - b[1];
            if (Math.abs(w - bounds.w) > 0.002 || Math.abs(h - bounds.h) > 0.002) setBounds({ w, h });
          }
        }}
      >
        {text}
      </Text>
      {frameCurve && (
        <group position-z={lift}>
          <Tube curve={frameCurve} color={hue} level={level} segments={160} />
        </group>
      )}
      {extra && <group position-z={lift}>{extra(bounds, hue, level)}</group>}
    </group>
  );
}

function Chevron({ x, up, color, level }: { x: number; up: boolean; color: string; level: React.MutableRefObject<number> }) {
  const curve = useMemo(() => polyline(up ? [[-0.018, -0.01], [0, 0.012], [0.018, -0.01]] : [[-0.018, 0.01], [0, -0.012], [0.018, 0.01]]), [up]);
  const c = useMemo(() => new THREE.Color(color), [color]);
  return (
    <group position-x={x}>
      <Tube curve={curve} color={c} level={level} radius={0.003} />
    </group>
  );
}

function Cursor({ x, color, level }: { x: number; color: THREE.Color; level: React.MutableRefObject<number> }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const on = Math.sin(clock.elapsedTime * 5) > 0 ? 1 : 0.08;
    mat.current?.color.copy(color).multiplyScalar(1.7 * on * level.current);
  });
  return (
    <mesh position-x={x}>
      <boxGeometry args={[0.012, 0.05, 0.004]} />
      <meshBasicMaterial ref={mat} toneMapped={false} />
    </mesh>
  );
}

function Twinkle({ at, color }: { at: [number, number]; color: string }) {
  const g = useRef<THREE.Group>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  const c = useMemo(() => tint(color, 0.3).multiplyScalar(1.8), [color]);
  useFrame(({ clock }) => {
    const s = 0.4 + 0.6 * Math.max(0, Math.sin(clock.elapsedTime * 1.7 + seed));
    g.current?.scale.setScalar(s);
  });
  return (
    <group ref={g} position={[at[0], at[1], 0.002]}>
      {[0, Math.PI / 2].map((r) => (
        <mesh key={r} rotation-z={r}>
          <planeGeometry args={[0.03, 0.004]} />
          <meshBasicMaterial color={c} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function MailBox({ position, party }: { position: Vec3; party: boolean }) {
  const [hover, setHover] = useState(false);
  const life = useLife("steady", party, hover);
  const level = useRef(1);
  const body = useRef<THREE.Group>(null);
  const flap = useRef<THREE.Group>(null);
  const card = useRef<THREE.Group>(null);
  const badge = useRef<THREE.Mesh>(null);
  const badgeMat = useRef<THREE.MeshBasicMaterial>(null);
  const spill = useRef<THREE.MeshBasicMaterial>(null);
  const emailMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const atMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const gold = useMemo(() => new THREE.Color("#ffc34d"), []);
  const W = 0.16, H = 0.104;
  const edge = useMemo(() => polyline([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], true), []);
  const folds = useMemo(() => polyline([[-W / 2 + 0.006, -H / 2 + 0.006], [0, 0.002], [W / 2 - 0.006, -H / 2 + 0.006]]), []);
  const flapEdge = useMemo(() => polyline([[-W / 2, 0], [0, -0.062], [W / 2, 0]]), []);
  const flapGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-W / 2, 0);
    s.lineTo(W / 2, 0);
    s.lineTo(0, -0.062);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  }, []);
  const email = URLS.mail.replace("mailto:", "");

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    level.current = life(t, dt);
    const k = 1 - Math.exp(-dt * 6);
    if (body.current) {
      body.current.position.y = 0.035 + Math.sin(t * 1.1) * 0.004;
      body.current.rotation.y = Math.sin(t * 0.6) * 0.08;
    }
    if (flap.current) flap.current.rotation.x += ((hover ? -2.5 : 0) - flap.current.rotation.x) * k;
    if (card.current) card.current.position.y += ((hover ? 0.06 : 0) - card.current.position.y) * k;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    badge.current?.scale.setScalar(1 + pulse * 0.18);
    badgeMat.current?.color.setRGB(2.4 + pulse, 0.25 + pulse * 0.2, 0.45);
    emailMat.color.copy(gold).multiplyScalar(hover ? 1.6 : 1.1);
    atMat.color.setRGB(0.9, 0.75, 2.2);
    if (spill.current) spill.current.opacity = (0.28 + pulse * 0.06) * level.current;
  });

  return (
    <group position={position} onClick={(e) => open(URLS.mail, e)} {...hoverHandlers(setHover, true)}>
      <mesh position={[0, 0.01, 0.002]} renderOrder={5}>
        <planeGeometry args={[0.42, 0.36]} />
        <meshBasicMaterial ref={spill} map={getSpill()} color="#ffb340" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      <group ref={body} position-z={0.05}>
        <RoundedBox args={[W, H, 0.008]} radius={0.003} smoothness={3}>
          <meshPhysicalMaterial color="#231833" roughness={0.3} metalness={0.2} clearcoat={0.8} />
        </RoundedBox>
        <group position-z={0.0045}>
          <Tube curve={edge} color={gold} level={level} radius={0.0028} segments={80} />
          <Tube curve={folds} color={gold} level={level} radius={0.0022} segments={40} />
        </group>
        <group ref={card} position-z={-0.001}>
          <mesh position-y={0.01}>
            <planeGeometry args={[W * 0.82, H * 0.8]} />
            <meshStandardMaterial color="#f4ecff" emissive="#b9a6ff" emissiveIntensity={0.25} roughness={0.7} />
          </mesh>
          <Text font={manrope} fontSize={0.04} position={[0, 0.02, 0.002]} anchorX="center" anchorY="middle" material={atMat}>
            @
          </Text>
        </group>
        <group ref={flap} position={[0, H / 2, 0.0055]}>
          <mesh geometry={flapGeo}>
            <meshPhysicalMaterial color="#2c1f40" roughness={0.3} metalness={0.2} clearcoat={0.8} side={THREE.DoubleSide} />
          </mesh>
          <group position-z={0.002}>
            <Tube curve={flapEdge} color={gold} level={level} radius={0.0024} segments={40} />
          </group>
        </group>
        <mesh ref={badge} position={[W / 2 - 0.004, H / 2 - 0.002, 0.012]}>
          <sphereGeometry args={[0.012, 24, 16]} />
          <meshBasicMaterial ref={badgeMat} toneMapped={false} />
        </mesh>
      </group>

      <RoundedBox args={[0.28, 0.046, 0.006]} radius={0.003} smoothness={3} position={[0, -0.075, 0.01]}>
        <meshStandardMaterial color="#c9a25a" emissive="#6a4614" emissiveIntensity={0.9} metalness={0.5} roughness={0.3} />
      </RoundedBox>
      <RoundedBox args={[0.266, 0.034, 0.006]} radius={0.002} smoothness={3} position={[0, -0.075, 0.0125]}>
        <meshPhysicalMaterial color="#120c1c" roughness={0.15} clearcoat={1} />
      </RoundedBox>
      <Text font={manrope} fontSize={0.019} position={[0, -0.075, 0.0165]} anchorX="center" anchorY="middle" material={emailMat}>
        {email}
      </Text>
    </group>
  );
}

const WINDOW_SHADER = {
  vertex: `
    uniform mat4 uToLocal;
    varying vec2 vUv;
    varying vec3 vLocal;
    void main() {
      vUv = uv;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vLocal = (uToLocal * w).xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragment: `
    uniform sampler2D map;
    uniform float uOpacity;
    uniform float uBright;
    varying vec2 vUv;
    varying vec3 vLocal;
    void main() {
      vec2 p = vLocal.xz;
      bool inL = abs(p.x + 0.42) < 0.255 && abs(p.y) < 0.205;
      bool inR = abs(p.x - 0.42) < 0.255 && abs(p.y) < 0.205;
      if (!(inL || inR)) discard;
      vec4 c = texture2D(map, vUv);
      gl_FragColor = vec4(c.rgb * uBright, c.a * uOpacity);
      #include <colorspace_fragment>
    }`,
};

function drawTexture(size: [number, number], draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  [c.width, c.height] = size;
  draw(c.getContext("2d")!, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SKY_OBJECTS = [
  {
    key: "saturn",
    size: [0.2, 0.12] as [number, number],
    from: [-0.75, -0.12] as [number, number],
    to: [-0.05, 0.12] as [number, number],
    period: 26,
    travel: 16,
    offset: 2,
    bright: 1.4,
    texture: () =>
      drawTexture([512, 300], (ctx, w, h) => {
        const cx = w / 2, cy = h / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.25);
        ctx.strokeStyle = "rgba(236,200,140,0.85)";
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.ellipse(0, 0, 220, 56, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        const g = ctx.createRadialGradient(-30, -40, 10, 0, 0, 110);
        g.addColorStop(0, "#ffe7b0");
        g.addColorStop(0.6, "#d9a35b");
        g.addColorStop(1, "#7a4a22");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 105, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = "#7a4a22";
        for (const y of [-40, -8, 26, 58]) ctx.fillRect(-105, y, 210, 10);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(246,214,160,0.95)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 220, 56, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
      }),
  },
  {
    key: "violet",
    size: [0.12, 0.12] as [number, number],
    from: [0.78, 0.16] as [number, number],
    to: [0.08, -0.14] as [number, number],
    period: 31,
    travel: 19,
    offset: 12,
    bright: 1.5,
    texture: () =>
      drawTexture([256, 256], (ctx) => {
        const glow = ctx.createRadialGradient(128, 128, 70, 128, 128, 128);
        glow.addColorStop(0, "rgba(190,120,255,0.6)");
        glow.addColorStop(1, "rgba(190,120,255,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 256, 256);
        const g = ctx.createRadialGradient(100, 96, 8, 128, 128, 84);
        g.addColorStop(0, "#f0d2ff");
        g.addColorStop(0.5, "#a35cff");
        g.addColorStop(1, "#3b137a");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(128, 128, 80, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(60,20,110,0.35)";
        for (const [x, y, r] of [[150, 110, 12], [110, 160, 9], [160, 160, 7]]) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }),
  },
  {
    key: "comet",
    size: [0.22, 0.05] as [number, number],
    from: [-0.85, 0.16] as [number, number],
    to: [0.85, -0.1] as [number, number],
    period: 11,
    travel: 3.2,
    offset: 5,
    bright: 2.4,
    texture: () =>
      drawTexture([512, 120], (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, "rgba(120,200,255,0)");
        g.addColorStop(0.75, "rgba(170,225,255,0.55)");
        g.addColorStop(1, "rgba(230,245,255,1)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w - 40, h / 2 - 18);
        ctx.lineTo(w - 40, h / 2 + 18);
        ctx.closePath();
        ctx.fill();
        const head = ctx.createRadialGradient(w - 40, h / 2, 0, w - 40, h / 2, 40);
        head.addColorStop(0, "rgba(255,255,255,1)");
        head.addColorStop(0.4, "rgba(190,230,255,0.8)");
        head.addColorStop(1, "rgba(150,210,255,0)");
        ctx.fillStyle = head;
        ctx.fillRect(w - 80, 0, 80, h);
      }),
  },
];

function CeilingSky() {
  const root = useRef<THREE.Group>(null);
  const toLocal = useMemo(() => ({ value: new THREE.Matrix4() }), []);
  const items = useMemo(
    () =>
      SKY_OBJECTS.map((o) => ({
        ...o,
        material: new THREE.ShaderMaterial({
          uniforms: { map: { value: o.texture() }, uOpacity: { value: 0 }, uBright: { value: o.bright }, uToLocal: toLocal },
          vertexShader: WINDOW_SHADER.vertex,
          fragmentShader: WINDOW_SHADER.fragment,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        angle: Math.atan2(o.to[1] - o.from[1], o.to[0] - o.from[0]),
      })),
    [toLocal],
  );
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    if (!root.current) return;
    toLocal.value.copy(root.current.matrixWorld).invert();
    const t = clock.elapsedTime;
    items.forEach((o, i) => {
      const m = meshes.current[i];
      if (!m) return;
      const p = ((t + o.offset) % o.period) / o.travel;
      const visible = p <= 1;
      o.material.uniforms.uOpacity.value = visible ? Math.min(1, Math.sin(Math.PI * p) * 3) : 0;
      m.visible = visible;
      m.position.set(THREE.MathUtils.lerp(o.from[0], o.to[0], p), 0.6318, THREE.MathUtils.lerp(o.from[1], o.to[1], p));
    });
  });
  return (
    <group ref={root}>
      {items.map((o, i) => (
        <mesh
          key={o.key}
          ref={(m) => { meshes.current[i] = m; }}
          material={o.material}
          rotation={[Math.PI / 2, 0, o.key === "comet" ? o.angle : 0]}
          renderOrder={14}
        >
          <planeGeometry args={o.size} />
        </mesh>
      ))}
    </group>
  );
}

function DoorHit({ onEnter }: { onEnter: () => void }) {
  const [hover, setHover] = useState(false);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    if (glow.current) glow.current.opacity += ((hover ? 0.55 : 0) - glow.current.opacity) * Math.min(1, dt * 8);
  });
  return (
    <group position={[0, -0.13, 0.935]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 6) onEnter();
        }}
        {...hoverHandlers(setHover, true)}
      >
        <planeGeometry args={[0.44, 0.5]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position-z={-0.03}>
        <planeGeometry args={[0.5, 0.6]} />
        <meshBasicMaterial ref={glow} map={getSpill()} color="#ffcf8a" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {hover && (
        <Html position={[0, -0.32, 0.02]} center distanceFactor={9} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
          <div className="door-hint">войти</div>
        </Html>
      )}
    </group>
  );
}

function RoomLights({ mood, on }: { mood: Mood | null; on: boolean }) {
  const key = useRef<THREE.PointLight>(null);
  const fill = useRef<THREE.PointLight>(null);
  const goalKey = useMemo(() => new THREE.Color(), []);
  const goalFill = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }, dt) => {
    const m = mood ?? MOODS[0];
    goalKey.set(m.key);
    goalFill.set(m.fill);
    if (m.party) {
      goalKey.setHSL((clock.elapsedTime * 0.12) % 1, 0.8, 0.65);
      goalFill.setHSL((clock.elapsedTime * 0.12 + 0.45) % 1, 0.8, 0.45);
    }
    const k = Math.min(1, dt * 3);
    key.current?.color.lerp(goalKey, k);
    fill.current?.color.lerp(goalFill, k);
    const lit = on && mood !== null;
    if (key.current) key.current.intensity += ((lit ? 1.1 : 0) - key.current.intensity) * k;
    if (fill.current) fill.current.intensity += ((lit ? 0.7 : on ? 0.12 : 0) - fill.current.intensity) * k;
  });
  return (
    <>
      <pointLight ref={key} position={[0, 0.18, 0.15]} intensity={0} distance={2.4} decay={2} />
      <pointLight ref={fill} position={[0, -0.32, 0.6]} intensity={0} distance={1.6} decay={2} />
    </>
  );
}

const WALL = 0.83;

function FrontWall() {
  const geometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.84, -0.58);
    s.lineTo(0.84, -0.58);
    s.lineTo(0.84, 0.7);
    s.lineTo(-0.84, 0.7);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-0.21, -0.37);
    hole.lineTo(0.21, -0.37);
    hole.lineTo(0.21, -0.1);
    hole.absarc(0, -0.1, 0.21, 0, Math.PI, false);
    hole.closePath();
    s.holes.push(hole);
    return new THREE.ShapeGeometry(s, 24);
  }, []);
  return (
    <mesh geometry={geometry} position={[0, 0, 0.84]} rotation-y={Math.PI}>
      <meshStandardMaterial color="#d9c9e6" emissive="#c9a0dc" emissiveIntensity={0.04} roughness={0.9} metalness={0.05} />
    </mesh>
  );
}

interface CalmInteriorProps {
  mood: number;
  lit: boolean;
  onEnter?: () => void;
}

export function CalmInterior({ mood, lit, onEnter }: CalmInteriorProps) {
  const m = mood >= 0 ? MOODS[mood] ?? MOODS[0] : null;
  const party = !!m?.party;
  const L = Math.PI / 2;
  const R = -Math.PI / 2;
  return (
    <group>
      <RoomLights mood={m} on={lit} />
      <FrontWall />
      <CeilingSky />
      <object3D ref={(o) => { ANCHORS.panel = o; }} position={[0, -0.24, -0.6]} />
      {onEnter && <DoorHit onEnter={onEnter} />}

      <NeonSign text="DREAMROOM" font={monoton} size={0.1} color="#b46bff" position={[-WALL, 0.43, 0]} rotationY={L} mode="breathe" mount="acrylic" party={party} spacing={0.04} />
      <NeonSign text="wantom." font={pacifico} size={0.075} color="#ff7fa8" position={[-WALL, -0.3, 0.36]} rotationY={L} mount="raw" party={party} />
      <NeonSign text="Огненная Лошадь" font={unboundedCyr} size={0.036} color="#ff6a2b" position={[-WALL, -0.3, -0.33]} rotationY={L} mode="fire" mount="plate" party={party} />

      <NeonSign
        text="GitHub"
        font={orbitron}
        size={0.07}
        color="#5ccfff"
        position={[WALL, 0.43, 0]}
        rotationY={R}
        href={URLS.github}
        mount="raw"
        frame
        party={party}
        spacing={0.06}
      />
      <NeonSign
        text="Up&Down"
        font={unboundedLatin}
        size={0.052}
        color="#ffd23f"
        position={[WALL, -0.3, -0.34]}
        rotationY={R}
        href={URLS.updown}
        mode="flicker"
        mount="plate"
        party={party}
        extra={(b, _c, level) => (
          <>
            <Chevron x={-b.w / 2 - 0.035} up color="#3dff8f" level={level} />
            <Chevron x={b.w / 2 + 0.035} up={false} color="#ff8a3d" level={level} />
          </>
        )}
      />
      <NeonSign text="Mult-terra" font={comfortaa} size={0.058} color="#ff74d4" position={[WALL, -0.3, 0.34]} rotationY={R} href={URLS.mult} mount="acrylic" party={party} />

      <NeonSign
        text="Cosmos of Hopes"
        font={pacifico}
        size={0.056}
        color="#79b8ff"
        position={[0.56, 0.38, WALL]}
        rotationY={Math.PI}
        href={URLS.cosmos}
        mount="raw"
        party={party}
        extra={(b) => (
          <>
            <Twinkle at={[-b.w / 2 - 0.02, b.h / 2]} color="#cfe3ff" />
            <Twinkle at={[b.w / 2 + 0.015, -b.h / 3]} color="#cfe3ff" />
          </>
        )}
      />
      <NeonSign
        text="ProText"
        font={orbitron}
        size={0.05}
        color="#4dffa6"
        position={[-0.56, 0.38, WALL]}
        rotationY={Math.PI}
        href={URLS.protext}
        mount="plate"
        party={party}
        extra={(b, c, level) => <Cursor x={b.w / 2 + 0.018} color={c} level={level} />}
      />

      <MailBox position={[-0.64, 0.33, -WALL]} party={party} />
    </group>
  );
}
