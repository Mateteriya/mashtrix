import { useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, Line, RoundedBox, Text } from "@react-three/drei";
import { URLS } from "./sections";
import { playCue } from "./audio/cues";
import { getPose } from "./layout";
import monoton from "@fontsource/monoton/files/monoton-latin-400-normal.woff?url";
import pacifico from "@fontsource/pacifico/files/pacifico-latin-400-normal.woff?url";
import orbitron from "@fontsource/orbitron/files/orbitron-latin-700-normal.woff?url";
import comfortaa from "@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff?url";
import unboundedLatin from "@fontsource/unbounded/files/unbounded-latin-800-normal.woff?url";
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
  { name: "Сумерки", key: "#ff9a3c", fill: "#7c3aed" },
  { name: "Аметист", key: "#b45cff", fill: "#5b21b6" },
  { name: "Лагуна", key: "#22e6c4", fill: "#1e40af" },
  { name: "Фламинго", key: "#ff5fb0", fill: "#be185d" },
  { name: "Глубина", key: "#3d8bff", fill: "#122080" },
  { name: "Праздник", key: "#ff47d1", fill: "#7c3aed", party: true },
];

export const ANCHORS: { panel: THREE.Object3D | null; room: THREE.Object3D | null } = { panel: null, room: null };

const PANEL_POS: Vec3 = [0, -0.24, -0.6];

export type GlanceKind = "light" | "neon" | "strip" | "sway";

export const GLANCE_POSES: Record<GlanceKind, { pos: Vec3; look: Vec3 }> = {
  light: { pos: [0, 0.2, 0.55], look: [0, -0.15, -0.5] },
  neon: { pos: [0.35, 0.05, 0.25], look: [-0.84, 0.05, -0.05] },
  strip: { pos: [0, 0.3, 0.45], look: [0, -0.58, -0.25] },
  sway: { pos: [0.35, 0.06, 0.35], look: [0.84, 0.1, -0.09] },
};

export const GLANCE: { kind: GlanceKind | null; start: number; duration: number; seen: Set<string> } = { kind: null, start: 0, duration: 2.1, seen: new Set() };

export function resetGlances() {
  GLANCE.seen.clear();
  GLANCE.kind = null;
}

export function requestGlance(kind: GlanceKind, variant = "", duration = 2.1) {
  const key = `${kind}:${variant}`;
  if (GLANCE.seen.has(key)) return;
  GLANCE.seen.add(key);
  GLANCE.kind = kind;
  GLANCE.start = performance.now() / 1000;
  GLANCE.duration = duration;
}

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

export function ignitionDelay(p: Vec3) {
  return Math.hypot(p[0] - PANEL_POS[0], p[1] - PANEL_POS[1], p[2] - PANEL_POS[2]) * 0.85;
}

export function ignition(time: number, onAt: number) {
  if (time < onAt) return 0;
  const t = time - onAt;
  if (t > 0.55) return 1;
  return Math.sin(t * 71 + onAt * 13) > 0.1 - t * 1.6 ? 1 : 0.08;
}

function useLife(mode: Mode, party: boolean, hover: boolean, power = true, delay = 0) {
  const level = useRef(1);
  const seed = useMemo(() => Math.random() * 100, []);
  const was = useRef(power);
  const onAt = useRef(-1);
  return (time: number, dt: number) => {
    if (power && !was.current) onAt.current = time + delay;
    was.current = power;
    let goal = 1;
    if (mode === "breathe") goal = 0.8 + 0.2 * Math.sin(time * 1.3 + seed);
    if (mode === "flicker") {
      const n = Math.sin(time * 37 + seed) * Math.sin(time * 11.3 + seed * 2);
      goal = n > 0.94 ? 0.2 : 1;
    }
    if (mode === "fire") goal = 0.82 + 0.1 * Math.sin(time * 9 + seed) + 0.08 * Math.sin(time * 23.7 + seed);
    if (party) goal *= 0.55 + 0.45 * Math.abs(Math.sin(time * 3 + seed));
    if (hover) goal *= 1.3;
    const spark = power ? ignition(time, onAt.current) : 0;
    if (!power || spark < 1) goal = Math.max(0.05, goal * spark);
    level.current += (goal - level.current) * Math.min(1, dt * (mode === "flicker" || (spark < 1 && power) ? 30 : 8));
    return level.current;
  };
}

function open(href: string | undefined, e: ThreeEvent<MouseEvent>) {
  e.stopPropagation();
  if (!href || e.delta > 6) return;
  playCue("link.open");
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

function Standoffs({ w, h, depth, at: points }: { w: number; h: number; depth: number; at?: [number, number][] }) {
  const at: [number, number][] = points ?? [[-w / 2, h / 2], [w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]];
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
  hint?: string;
  mode?: Mode;
  mount?: Mount;
  frame?: boolean;
  party?: boolean;
  spacing?: number;
  extra?: (bounds: { w: number; h: number }, color: THREE.Color, level: React.MutableRefObject<number>) => ReactNode;
  power?: boolean;
}

function NeonSign({ text, font, size, color, position, rotationY, href, hint, mode = "steady", mount = "acrylic", frame = false, party = false, spacing = 0, extra, power = true }: SignProps) {
  const [hover, setHover] = useState(false);
  const [bounds, setBounds] = useState({ w: size * text.length * 0.6, h: size });
  const life = useLife(mode, party, hover, power, ignitionDelay(position));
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
            <meshStandardMaterial color="#e8e4ff" transparent opacity={0.1} roughness={0.75} metalness={0} depthWrite={false} />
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
      {mount === "raw" && (
        <Standoffs
          w={0}
          h={0}
          depth={lift - 0.002}
          at={
            frame
              ? [[-(bounds.w + size * 0.55) / 2, 0], [(bounds.w + size * 0.55) / 2, 0]]
              : [[-(bounds.w / 2 + size * 0.32), 0], [bounds.w / 2 + size * 0.32, 0]]
          }
        />
      )}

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
      {hover && href && (
        <Html position={[0, -padH / 2 - 0.028, lift]} center distanceFactor={0.8 * getPose("calm").scale} zIndexRange={[30, 20]} style={{ pointerEvents: "none" }}>
          <div className="sign-hint" style={{ "--sign": color } as React.CSSProperties}>
            {hint ?? text}
            <span className="sign-hint__go">↗</span>
          </div>
        </Html>
      )}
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
          <meshStandardMaterial color="#231833" roughness={0.55} metalness={0.2} />
        </RoundedBox>
        <group position-z={0.0045}>
          <Tube curve={edge} color={gold} level={level} radius={0.0028} segments={80} />
          <Tube curve={folds} color={gold} level={level} radius={0.0022} segments={40} />
        </group>
        <Text font={manrope} fontSize={0.034} position={[0, 0.026, 0.0046]} anchorX="center" anchorY="middle" material={atMat} outlineWidth={0.002} outlineBlur={0.008} outlineColor="#b48cff" outlineOpacity={0.6}>
          @
        </Text>
        <group ref={flap} position={[0, H / 2, 0.0055]}>
          <mesh geometry={flapGeo}>
            <meshStandardMaterial color="#2c1f40" roughness={0.55} metalness={0.2} side={THREE.DoubleSide} />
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
        <meshStandardMaterial color="#120c1c" roughness={0.5} />
      </RoundedBox>
      <Text font={manrope} fontSize={0.019} position={[0, -0.075, 0.0165]} anchorX="center" anchorY="middle" material={emailMat}>
        {email}
      </Text>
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
    <group position={[0, -0.03, 0.935]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 6) onEnter();
        }}
        {...hoverHandlers(setHover, true)}
      >
        <planeGeometry args={[0.44, 0.66]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position-z={-0.03}>
        <planeGeometry args={[0.5, 0.76]} />
        <meshBasicMaterial ref={glow} map={getSpill()} color="#ffcf8a" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {hover && (
        <Html position={[0, -0.42, 0.02]} center distanceFactor={9} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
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
      goalKey.setHSL((clock.elapsedTime * 0.12) % 1, 0.95, 0.6);
      goalFill.setHSL((clock.elapsedTime * 0.12 + 0.45) % 1, 0.9, 0.45);
    }
    const k = Math.min(1, dt * 3);
    key.current?.color.lerp(goalKey, k);
    fill.current?.color.lerp(goalFill, k);
    const lit = on && mood !== null;
    const s = getPose("calm").scale;
    const g = s * s;
    if (key.current) {
      key.current.distance = 2.4 * s;
      key.current.intensity += ((lit ? 1.7 * g : 0) - key.current.intensity) * k;
    }
    if (fill.current) {
      fill.current.distance = 1.6 * s;
      fill.current.intensity += (((lit ? 1.1 : on ? 0.12 : 0) * g) - fill.current.intensity) * k;
    }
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
    hole.moveTo(-0.21, -0.36);
    hole.lineTo(0.21, -0.36);
    hole.lineTo(0.21, 0.1);
    hole.absarc(0, 0.1, 0.21, 0, Math.PI, false);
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
  neon?: boolean;
  strip?: boolean;
}

const STRIP_HALF = 0.8;

function stripHalf(side: 1 | -1) {
  const h = STRIP_HALF;
  const r = 0.06;
  const pts: THREE.Vector3[] = [new THREE.Vector3(0, h, 0)];
  const corner = (cx: number, cy: number, from: number, to: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = from + (i / 8) * (to - from);
      pts.push(new THREE.Vector3((cx + Math.cos(a) * r) * side, cy + Math.sin(a) * r, 0));
    }
  };
  corner(h - r, h - r, Math.PI / 2, 0);
  corner(h - r, -h + r, 0, -Math.PI / 2);
  pts.push(new THREE.Vector3(0, -h, 0));
  return new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.2);
}

export function useStripProgress(on: boolean) {
  const progress = useRef(on ? 1 : 0);
  return (dt: number) => {
    progress.current = THREE.MathUtils.clamp(progress.current + (on ? dt / 1.3 : -dt / 0.6), 0, 1);
    return progress.current;
  };
}

function FloorStrip({ on, mood }: { on: boolean; mood: Mood | null }) {
  const geos = useMemo(() => [stripHalf(1), stripHalf(-1)].map((c) => new THREE.TubeGeometry(c, 120, 0.006, 8, false)), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const advance = useStripProgress(on);
  const goal = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }, dt) => {
    const p = advance(dt);
    const eased = p * p * (3 - 2 * p);
    for (const g of geos) g.setDrawRange(0, Math.floor((g.index!.count * eased) / 6) * 6);
    const m = mood ?? MOODS[1];
    if (m.party) goal.setHSL((clock.elapsedTime * 0.12) % 1, 0.9, 0.6);
    else goal.set(m.key);
    mat.color.lerp(goal.multiplyScalar(1.6), Math.min(1, dt * 3));
    mat.visible = p > 0.001;
  });
  return (
    <group position-y={-0.572} rotation-x={-Math.PI / 2}>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} frustumCulled={false} />
      ))}
    </group>
  );
}

const HORSE_S = 0.19;
const horsePts = (pts: [number, number][]) => pts.map(([x, y]) => new THREE.Vector3(x * HORSE_S, y * HORSE_S, 0));
const HORSE_BODY = new THREE.CatmullRomCurve3(
  horsePts([
    [0.3, -0.5], [0.27, -0.22], [0.2, 0.02], [0.12, 0.22], [0.1, 0.36], [0.16, 0.53], [0.03, 0.42],
    [-0.06, 0.38], [-0.2, 0.26], [-0.33, 0.1], [-0.42, 0], [-0.43, -0.09], [-0.35, -0.14],
    [-0.22, -0.1], [-0.1, -0.06], [-0.04, -0.2], [-0.08, -0.5],
  ]),
  false,
  "centripetal",
);
const HORSE_DETAILS = [
  new THREE.EllipseCurve(-0.1 * HORSE_S, 0.2 * HORSE_S, 0.032 * HORSE_S, 0.032 * HORSE_S, 0, Math.PI * 2),
  new THREE.CatmullRomCurve3(horsePts([[-0.37, 0.02], [-0.33, -0.03], [-0.36, -0.07]])),
].map((c) => (c instanceof THREE.EllipseCurve ? new THREE.CatmullRomCurve3(c.getPoints(16).map((p) => new THREE.Vector3(p.x, p.y, 0)), true) : c));
const HORSE_FLAMES = [
  [[0.12, 0.3], [0.26, 0.36], [0.3, 0.46], [0.44, 0.58]],
  [[0.18, 0.1], [0.34, 0.14], [0.4, 0.26], [0.56, 0.36]],
  [[0.24, -0.08], [0.4, -0.06], [0.48, 0.04], [0.62, 0.12]],
  [[0.28, -0.28], [0.42, -0.26], [0.5, -0.18], [0.6, -0.1]],
].map((p) => new THREE.CatmullRomCurve3(horsePts(p as [number, number][]), false, "centripetal"));
const HORSE_TONGUES = [
  [[0.22, 0.24], [0.3, 0.3], [0.34, 0.38]],
  [[0.27, 0.04], [0.38, 0.1], [0.44, 0.18]],
  [[0.32, -0.16], [0.44, -0.12], [0.5, -0.04]],
].map((p) => new THREE.CatmullRomCurve3(horsePts(p as [number, number][]), false, "centripetal"));

/** Fire horse — a neon line glyph instead of a caption. */
function HorseGlyph({ color, position, rotationY, party, power }: { color: string; position: Vec3; rotationY: number; party: boolean; power: boolean }) {
  const life = useLife("fire", party, false, power, ignitionDelay(position));
  const level = useRef(1);
  const flame = useRef(1);
  const hue = useMemo(() => new THREE.Color(color), [color]);
  const hot = useMemo(() => new THREE.Color("#ffc94a"), []);
  const spill = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const l = life(t, dt);
    level.current = l;
    flame.current = l * (0.78 + 0.22 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1)));
    if (spill.current) spill.current.opacity = 0.36 * l;
  });
  const r = 0.14;
  const cy = 0.008;
  const lift = 0.016;
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh position={[0, cy, 0.002]} renderOrder={5}>
        <planeGeometry args={[r * 3.4, r * 3.4]} />
        <meshBasicMaterial ref={spill} map={getSpill()} color={hue} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh position={[0, cy, lift - 0.006]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[r, r, 0.008, 72]} />
        <meshStandardMaterial color="#1c1626" emissive="#0c0814" emissiveIntensity={1} metalness={0.5} roughness={0.42} />
      </mesh>
      <mesh position={[0, cy, lift - 0.002]}>
        <torusGeometry args={[r - 0.002, 0.0022, 8, 96]} />
        <meshStandardMaterial color="#3a2a40" emissive={hue} emissiveIntensity={0.12} metalness={0.7} roughness={0.3} />
      </mesh>
      <group position={[-0.02, 0, lift]}>
        <Tube curve={HORSE_BODY} color={hue} level={level} radius={0.0032} segments={120} />
        {HORSE_DETAILS.map((c, i) => (
          <Tube key={`d${i}`} curve={c} color={hue} level={level} radius={0.0026} segments={24} />
        ))}
        {HORSE_FLAMES.map((c, i) => (
          <Tube key={`f${i}`} curve={c} color={hue} level={flame} radius={0.003} segments={40} />
        ))}
        {HORSE_TONGUES.map((c, i) => (
          <Tube key={`t${i}`} curve={c} color={hot} level={flame} radius={0.0024} segments={24} />
        ))}
      </group>
    </group>
  );
}

const SPOTS = {
  dream: { pos: [-WALL, 0.43, 0] as Vec3, color: "#b46bff" },
  wantom: { pos: [-WALL, -0.3, 0.36] as Vec3, color: "#ff7fa8" },
  horse: { pos: [-WALL, -0.3, -0.33] as Vec3, color: "#ff6a2b" },
  github: { pos: [WALL, 0.43, 0] as Vec3, color: "#5ccfff" },
  updown: { pos: [WALL, -0.3, -0.34] as Vec3, color: "#ffd23f" },
  mult: { pos: [WALL, -0.3, 0.34] as Vec3, color: "#ff74d4" },
  cosmos: { pos: [0.56, 0.38, WALL] as Vec3, color: "#79b8ff" },
  protext: { pos: [-0.56, 0.38, WALL] as Vec3, color: "#4dffa6" },
};

const SCHEMA = 0.084;
const SK = SCHEMA / 2 / 0.84;
const toSchema = (x: number, z: number): [number, number] => [x * SK, -z * SK];

function SchemaTick({ spot, power }: { spot: { pos: Vec3; color: string }; power: boolean }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const hue = useMemo(() => new THREE.Color(spot.color), [spot.color]);
  const life = useLife("steady", false, false, power, ignitionDelay(spot.pos));
  useFrame(({ clock }, dt) => {
    mat.color.copy(hue).multiplyScalar(0.15 + 1.6 * life(clock.elapsedTime, dt));
  });
  const [x, y] = toSchema(spot.pos[0], spot.pos[2]);
  const side = Math.abs(spot.pos[0]) > 0.8;
  const inset = 0.0035;
  const px = side ? x - Math.sign(x) * inset : x;
  const py = side ? y : y - Math.sign(y) * inset;
  return (
    <mesh position={[px, py, 0.0018]} material={mat}>
      <planeGeometry args={side ? [0.0028, 0.014] : [0.016, 0.0028]} />
    </mesh>
  );
}

export function RoomSchema({ mood, neon, strip }: { mood: number; neon: boolean; strip: boolean }) {
  const m = mood >= 0 ? MOODS[mood] ?? MOODS[0] : null;
  const h = SCHEMA / 2;
  const door = 0.2 * SK;
  const fill = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.08, toneMapped: false }), []);
  const fillGoal = useMemo(() => new THREE.Color(), []);
  const stripRef = useRef<{ material: THREE.Material & { color: THREE.Color; opacity: number } } | null>(null);
  const stripGoal = useMemo(() => new THREE.Color(), []);
  const advance = useStripProgress(strip);
  const dot = useRef<THREE.Group>(null);
  const cam = useMemo(() => new THREE.Vector3(), []);
  const camera = useThree((s) => s.camera);
  const outline = useMemo<[number, number, number][]>(() => [[door, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0], [-h, -h, 0], [-door, -h, 0]], [door, h]);
  const bed = useMemo<[number, number, number][]>(() => {
    const [x0, y0] = toSchema(-0.3, -0.82);
    const [x1, y1] = toSchema(0.3, -0.15);
    return [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0]];
  }, []);
  const stripPts = useMemo<[number, number, number][]>(() => {
    const s = STRIP_HALF * SK * 0.86;
    return [[0, s, 0], [s, s, 0], [s, -s, 0], [-s, -s, 0], [-s, s, 0], [0, s, 0]];
  }, []);
  const [, panelY] = toSchema(0, PANEL_POS[2]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const k = Math.min(1, dt * 3);
    if (m?.party) fillGoal.setHSL((t * 0.12) % 1, 0.75, 0.45);
    else fillGoal.set(m ? m.fill : "#1a1030");
    fill.color.lerp(fillGoal, k);
    fill.opacity += ((m ? 0.75 : 0.12) - fill.opacity) * k;
    const p = advance(dt);
    const line = stripRef.current?.material;
    if (line) {
      if (m?.party) stripGoal.setHSL((t * 0.12) % 1, 0.9, 0.6);
      else stripGoal.set(m ? m.key : MOODS[1].key);
      line.color.lerp(stripGoal.multiplyScalar(1.5), k);
      line.opacity = p;
    }
    if (dot.current && ANCHORS.room) {
      ANCHORS.room.worldToLocal(cam.copy(camera.position));
      const inRoom = Math.abs(cam.x) < 0.84 && Math.abs(cam.z) < 0.84;
      dot.current.visible = inRoom;
      const [x, y] = toSchema(cam.x, cam.z);
      const kd = Math.min(1, dt * 3);
      dot.current.position.x += (x - dot.current.position.x) * kd;
      dot.current.position.y += (y - dot.current.position.y) * kd;
      dot.current.scale.setScalar(1 + 0.25 * Math.sin(t * 4));
    }
  });

  return (
    <group>
      <mesh position-z={-0.002}>
        <planeGeometry args={[SCHEMA + 0.012, SCHEMA + 0.012]} />
        <meshBasicMaterial color="#b98cff" transparent opacity={0.45} toneMapped={false} />
      </mesh>
      <mesh position-z={-0.001}>
        <planeGeometry args={[SCHEMA + 0.009, SCHEMA + 0.009]} />
        <meshBasicMaterial color="#05030b" />
      </mesh>
      <mesh material={fill}>
        <planeGeometry args={[SCHEMA, SCHEMA]} />
      </mesh>
      <Line points={outline} color="#d9c8ff" lineWidth={1.3} position-z={0.0015} />
      <Line points={bed} color="#8e7fc0" lineWidth={1} position-z={0.0015} />
      <Line ref={stripRef as never} points={stripPts} color="#ffffff" lineWidth={1.4} transparent toneMapped={false} position-z={0.002} />
      <mesh position={[0, panelY, 0.0022]}>
        <planeGeometry args={[0.72 * SK, 0.003]} />
        <meshBasicMaterial color={[2, 1.6, 0.8]} toneMapped={false} />
      </mesh>
      {Object.values(SPOTS).map((s) => (
        <SchemaTick key={s.color} spot={s} power={neon} />
      ))}
      <mesh position={[...toSchema(-0.64, -WALL), 0.0018] as Vec3}>
        <planeGeometry args={[0.008, 0.0028]} />
        <meshBasicMaterial color={[2, 1.7, 0.6]} toneMapped={false} />
      </mesh>
      <group ref={dot} position-z={0.0028}>
        <mesh>
          <circleGeometry args={[0.0024, 20]} />
          <meshBasicMaterial color={[2.4, 2.4, 2.4]} toneMapped={false} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.0034, 0.0042, 24]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.6} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

const NO_BATCH = { noBatch: true };

export function CalmInterior({ mood, lit, onEnter, neon = true, strip = true }: CalmInteriorProps) {
  const m = mood >= 0 ? MOODS[mood] ?? MOODS[0] : null;
  const party = !!m?.party;
  const L = Math.PI / 2;
  const R = -Math.PI / 2;
  return (
    <group userData={NO_BATCH}>
      {lit && <RoomLights mood={m} on={lit} />}
      <FrontWall />
      <object3D ref={(o) => { ANCHORS.room = o; }} />
      <object3D ref={(o) => { ANCHORS.panel = o; }} position={PANEL_POS} />
      {onEnter && <DoorHit onEnter={onEnter} />}

      <NeonSign text="DREAMROOM" font={monoton} size={0.1} color={SPOTS.dream.color} position={SPOTS.dream.pos} rotationY={L} mode="breathe" mount="acrylic" party={party} power={neon} spacing={0.04} />
      <NeonSign text="wantom." font={pacifico} size={0.075} color={SPOTS.wantom.color} position={SPOTS.wantom.pos} rotationY={L} mount="raw" party={party} power={neon} />
      <HorseGlyph color={SPOTS.horse.color} position={SPOTS.horse.pos} rotationY={L} party={party} power={neon} />

      <NeonSign
        text="GitHub"
        font={orbitron}
        size={0.07}
        color={SPOTS.github.color}
        position={SPOTS.github.pos}
        rotationY={R}
        href={URLS.github}
        hint="GitHub · все проекты"
        mount="raw"
        frame
        party={party} power={neon}
        spacing={0.06}
      />
      <NeonSign
        text="Up&Down"
        font={unboundedLatin}
        size={0.052}
        color={SPOTS.updown.color}
        position={SPOTS.updown.pos}
        rotationY={R}
        href={URLS.updown}
        hint="Up&Down · играть на up2down.ru"
        mode="flicker"
        mount="plate"
        party={party} power={neon}
        extra={(b, _c, level) => (
          <>
            <Chevron x={-b.w / 2 - 0.035} up color="#3dff8f" level={level} />
            <Chevron x={b.w / 2 + 0.035} up={false} color="#ff8a3d" level={level} />
          </>
        )}
      />
      <NeonSign text="Mult-terra" font={comfortaa} size={0.058} color={SPOTS.mult.color} position={SPOTS.mult.pos} rotationY={R} href={URLS.mult} hint="Mult-terra · редактор мультфильмов" mount="acrylic" party={party} power={neon} />

      <NeonSign
        text="Cosmos of Hopes"
        font={pacifico}
        size={0.056}
        color={SPOTS.cosmos.color}
        position={SPOTS.cosmos.pos}
        rotationY={Math.PI}
        href={URLS.cosmos}
        hint="Cosmos of Hopes · открыть"
        mount="raw"
        party={party} power={neon}
        extra={(b) => (
          <>
            <Twinkle at={[-b.w / 2 - 0.05, b.h / 2]} color="#cfe3ff" />
            <Twinkle at={[b.w / 2 + 0.05, -b.h / 3]} color="#cfe3ff" />
          </>
        )}
      />
      <NeonSign
        text="ProText"
        font={orbitron}
        size={0.05}
        color={SPOTS.protext.color}
        position={SPOTS.protext.pos}
        rotationY={Math.PI}
        href={URLS.protext}
        hint="ProText · открыть (лучше с компьютера)"
        mount="plate"
        party={party} power={neon}
        extra={(b, c, level) => <Cursor x={b.w / 2 + 0.018} color={c} level={level} />}
      />

      <MailBox position={[-0.64, 0.33, -WALL]} party={party} />
      <FloorStrip on={strip} mood={m} />
    </group>
  );
}
