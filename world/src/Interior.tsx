import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { URLS } from "./sections";

type Vec3 = [number, number, number];
type Mode = "steady" | "breathe" | "flicker";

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
  { name: "Праздник", key: "#ffffff", fill: "#6d28d9", party: true },
];

function mix(hex: string, amount: number) {
  return "#" + new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), amount).getHexString();
}

function useCanvasTexture(draw: (ctx: CanvasRenderingContext2D, final: boolean) => { w: number; h: number }, fonts: string[], deps: unknown[]) {
  const [state, setState] = useState<{ texture: THREE.CanvasTexture; aspect: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const build = () => {
      if (!alive) return;
      const probe = document.createElement("canvas").getContext("2d")!;
      const { w, h } = draw(probe, false);
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(w);
      canvas.height = Math.ceil(h);
      draw(canvas.getContext("2d")!, true);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      setState((old) => {
        old?.texture.dispose();
        return { texture, aspect: canvas.width / canvas.height };
      });
    };
    Promise.all(fonts.map((f) => document.fonts.load(f))).then(build, build);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

function glowText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.shadowColor = color;
  ctx.fillStyle = color;
  ctx.shadowBlur = 34;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 14;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 4;
  ctx.fillStyle = mix(color, 0.45);
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}

function roundedRectCurve(w: number, h: number, r: number) {
  const pts: THREE.Vector3[] = [];
  const corner = (cx: number, cy: number, start: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = start + (i / 6) * (Math.PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0));
    }
  };
  corner(w / 2 - r, h / 2 - r, 0);
  corner(-w / 2 + r, h / 2 - r, Math.PI / 2);
  corner(-w / 2 + r, -h / 2 + r, Math.PI);
  corner(w / 2 - r, -h / 2 + r, (3 * Math.PI) / 2);
  return new THREE.CatmullRomCurve3(pts, true, "centripetal");
}

function useSignLife(mode: Mode, party: boolean, hover: boolean) {
  const level = useRef(1);
  const seed = useMemo(() => Math.random() * 100, []);
  return (time: number, dt: number) => {
    let goal = 1;
    if (mode === "breathe") goal = 0.78 + 0.22 * Math.sin(time * 1.3 + seed);
    if (mode === "flicker") {
      const n = Math.sin(time * 37 + seed) * Math.sin(time * 11.3 + seed * 2);
      goal = n > 0.93 ? 0.25 : 1;
    }
    if (party) goal *= 0.55 + 0.45 * Math.abs(Math.sin(time * 3 + seed));
    if (hover) goal *= 1.35;
    level.current += (goal - level.current) * Math.min(1, dt * (mode === "flicker" ? 30 : 6));
    return level.current;
  };
}

function open(href: string | undefined, e: ThreeEvent<MouseEvent>) {
  e.stopPropagation();
  if (!href || e.delta > 6) return;
  if (href.startsWith("mailto:")) window.location.href = href;
  else window.open(href, "_blank", "noopener");
}

interface SignProps {
  text: string;
  font: string;
  color: string;
  width: number;
  position: Vec3;
  rotationY: number;
  href?: string;
  mode?: Mode;
  tube?: boolean;
  party?: boolean;
  tilt?: number;
}

function NeonSign({ text, font, color, width, position, rotationY, href, mode = "steady", tube = false, party = false, tilt = 0 }: SignProps) {
  const [hover, setHover] = useState(false);
  const life = useSignLife(mode, party, hover);
  const textMat = useRef<THREE.MeshBasicMaterial>(null);
  const tubeMat = useRef<THREE.MeshBasicMaterial>(null);
  const size = 150;
  const [weight, family] = font.includes(" ") ? font.split(/ (.+)/) : ["400", font];
  const fontSpec = `${weight} ${size}px ${family}`;
  const tex = useCanvasTexture(
    (ctx, final) => {
      ctx.font = fontSpec;
      const w = ctx.measureText(text).width + 120;
      const h = size * 1.7;
      if (final) {
        ctx.font = fontSpec;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        glowText(ctx, text, ctx.canvas.width / 2, ctx.canvas.height / 2 + size * 0.04, color);
      }
      return { w, h };
    },
    [fontSpec],
    [text, fontSpec, color],
  );
  const height = tex ? width / tex.aspect : width * 0.3;
  const frame = useMemo(() => (tube ? new THREE.TubeGeometry(roundedRectCurve(width * 1.02, height * 0.92, Math.min(0.04, height * 0.3)), 120, 0.0045, 8, true) : null), [tube, width, height]);
  const tubeColor = useMemo(() => new THREE.Color(mix(color, 0.25)), [color]);

  useFrame(({ clock }, dt) => {
    const l = life(clock.elapsedTime, dt);
    textMat.current?.color.setScalar(1.05 * l);
    tubeMat.current?.color.copy(tubeColor).multiplyScalar(1.7 * l);
  });

  if (!tex) return null;
  return (
    <group
      position={position}
      rotation={[0, rotationY, tilt]}
      onClick={(e) => open(href, e)}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        if (href) document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = "";
      }}
    >
      <mesh position={[0, 0, -0.004]}>
        <planeGeometry args={[width * 1.08, height * 1.0]} />
        <meshStandardMaterial color="#0a0616" roughness={0.25} metalness={0.4} transparent opacity={0.72} />
      </mesh>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial ref={textMat} map={tex.texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {frame && (
        <mesh geometry={frame} position={[0, 0, 0.002]}>
          <meshBasicMaterial ref={tubeMat} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

function MailBeacon({ position, rotationY, party }: { position: Vec3; rotationY: number; party: boolean }) {
  const [hover, setHover] = useState(false);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const dot = useRef<THREE.MeshBasicMaterial>(null);
  const life = useSignLife("steady", party, hover);
  const email = URLS.mail.replace("mailto:", "");
  const color = "#fcd34d";
  const tex = useCanvasTexture(
    (ctx, final) => {
      const w = 900;
      const h = 620;
      if (final) {
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        const ex = 250, ey = 70, ew = 400, eh = 270;
        const stroke = (blur: number, style: string, width: number) => {
          ctx.shadowColor = color;
          ctx.shadowBlur = blur;
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.roundRect(ex, ey, ew, eh, 26);
          ctx.moveTo(ex + 14, ey + 18);
          ctx.lineTo(ex + ew / 2, ey + eh * 0.58);
          ctx.lineTo(ex + ew - 14, ey + 18);
          ctx.moveTo(ex + 20, ey + eh - 18);
          ctx.lineTo(ex + ew * 0.38, ey + eh * 0.5);
          ctx.moveTo(ex + ew - 20, ey + eh - 18);
          ctx.lineTo(ex + ew * 0.62, ey + eh * 0.5);
          ctx.stroke();
        };
        stroke(34, color, 16);
        stroke(10, mix(color, 0.5), 8);
        ctx.font = "600 62px Manrope";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        glowText(ctx, email, w / 2, 470, "#fde68a");
        ctx.font = "500 40px Manrope";
        glowText(ctx, "написать мне", w / 2, 560, "#c4b5fd");
      }
      return { w, h };
    },
    ["600 62px Manrope", "500 40px Manrope"],
    [email],
  );

  useFrame(({ clock }, dt) => {
    const l = life(clock.elapsedTime, dt);
    mat.current?.color.setScalar(1.0 * l);
    const blink = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4);
    dot.current?.color.setRGB(2.8 * blink + 0.3, 0.5 * blink, 0.6 * blink);
  });

  if (!tex) return null;
  const width = 0.3;
  const height = width / tex.aspect;
  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => open(URLS.mail, e)}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = "";
      }}
    >
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial ref={mat} map={tex.texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[width * 0.24, height * 0.36, 0.006]}>
        <circleGeometry args={[0.016, 24]} />
        <meshBasicMaterial ref={dot} toneMapped={false} />
      </mesh>
    </group>
  );
}

function RoomLights({ mood, on }: { mood: Mood; on: boolean }) {
  const key = useRef<THREE.PointLight>(null);
  const fill = useRef<THREE.PointLight>(null);
  const goalKey = useMemo(() => new THREE.Color(), []);
  const goalFill = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }, dt) => {
    goalKey.set(mood.key);
    goalFill.set(mood.fill);
    if (mood.party) {
      goalKey.setHSL((clock.elapsedTime * 0.12) % 1, 0.8, 0.65);
      goalFill.setHSL((clock.elapsedTime * 0.12 + 0.45) % 1, 0.8, 0.45);
    }
    const k = Math.min(1, dt * 3);
    key.current?.color.lerp(goalKey, k);
    fill.current?.color.lerp(goalFill, k);
    if (key.current) key.current.intensity += ((on ? 1.1 : 0) - key.current.intensity) * k;
    if (fill.current) fill.current.intensity += ((on ? 0.7 : 0) - fill.current.intensity) * k;
  });
  return (
    <>
      <pointLight ref={key} position={[0, 0.18, 0.15]} intensity={0} distance={2.4} decay={2} />
      <pointLight ref={fill} position={[0, -0.32, 0.6]} intensity={0} distance={1.6} decay={2} />
    </>
  );
}

const W = 0.83;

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

export function CalmInterior({ mood, lit }: { mood: number; lit: boolean }) {
  const m = MOODS[mood] ?? MOODS[0];
  const party = !!m.party;
  const L = Math.PI / 2;
  const R = -Math.PI / 2;
  return (
    <group>
      <RoomLights mood={m} on={lit} />
      <FrontWall />

      <NeonSign text="DREAMROOM" font="Monoton" color="#c084fc" width={0.95} position={[-W, 0.43, 0]} rotationY={L} mode="breathe" party={party} />
      <NeonSign text="wantom." font="Pacifico" color="#fda4af" width={0.42} position={[-W, -0.3, 0.38]} rotationY={L} party={party} />
      <NeonSign text="Огненная Лошадь" font="600 Unbounded" color="#fb923c" width={0.55} position={[-W, -0.3, -0.34]} rotationY={L} mode="breathe" party={party} />

      <NeonSign text="GitHub" font="700 Orbitron" color="#7dd3fc" width={0.5} position={[W, 0.43, 0]} rotationY={R} href={URLS.github} tube party={party} />
      <NeonSign text="Up&Down" font="800 Unbounded" color="#fde047" width={0.48} position={[W, -0.3, -0.36]} rotationY={R} href={URLS.updown} mode="flicker" party={party} />
      <NeonSign text="Mult-terra" font="700 Comfortaa" color="#f0abfc" width={0.5} position={[W, -0.3, 0.36]} rotationY={R} href={URLS.mult} tube party={party} />

      <NeonSign text="Cosmos of Hopes" font="Pacifico" color="#93c5fd" width={0.5} position={[0.56, 0.38, W]} rotationY={Math.PI} href={URLS.cosmos} party={party} />
      <NeonSign text="ProText" font="700 Orbitron" color="#86efac" width={0.38} position={[-0.56, 0.38, W]} rotationY={Math.PI} href={URLS.protext} tube party={party} />

      <MailBeacon position={[-0.66, 0.36, -W]} rotationY={0} party={party} />
    </group>
  );
}
