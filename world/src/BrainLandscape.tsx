import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { GROUND_IDS, useLayoutVersion } from "./layout";
import { HOUSE_HOME_X, HOUSE_HOME_Z, inVista, sceneLayout, setVista } from "./vista";
import { WAKE } from "./wake";

/** Высота площадок, на которых стоят здания. */
export const BRAIN_TOP = 2.42;
/** Насколько ландшафт выше прежних плоских островков. */
export const LAND_LIFT = BRAIN_TOP - 0.28;
/** Вода у самых площадок: здания стоят на поверхности, а не парят над ней. */
export const WATER_Y = BRAIN_TOP - 0.04;

export const RX = 12.2;
export const RZ = 9.6;

const padsNow = (): [number, number][] => {
  const layout = sceneLayout();
  return [...GROUND_IDS].map((id) => [layout[id].x, layout[id].z]);
};
const padKey = (pads: [number, number][]) => pads.map(([x, z]) => `${x.toFixed(2)}:${z.toFixed(2)}`).join("|");

let PADS = padsNow();
let padsAt = padKey(PADS);

/** Moves the flat pads under the buildings to where the buildings stand now. */
export function syncPads() {
  const next = padsNow();
  const key = padKey(next);
  if (key !== padsAt) {
    PADS = next;
    padsAt = key;
  }
  return padsAt;
}

function onPad(x: number, z: number) {
  return PADS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.7);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Меньше единицы — внутри мозга. Две доли и выемка по средней линии. */
export function brainRadius(x: number, z: number) {
  const left = ((x + 1.85) / (RX * 0.9)) ** 2 + ((z + 0.15) / (RZ * 0.94)) ** 2;
  const right = ((x - 1.85) / (RX * 0.9)) ** 2 + ((z + 0.15) / (RZ * 0.94)) ** 2;
  let d = Math.sqrt(Math.min(left, right));
  const midline = Math.exp(-x * x * 0.55);
  if (z > 5.2) d += midline * 0.16 * ((z - 5.2) / 4);
  if (z < -5.4) d += midline * 0.1;
  return d;
}

export function gyri(x: number, z: number) {
  const wx = x + Math.sin(z * 0.38) * 1.15;
  const wz = z + Math.sin(x * 0.34) * 1.05;
  const a = Math.sin(wx * 0.78 + Math.sin(wz * 0.5) * 1.8);
  const b = Math.sin(wz * 0.92 - Math.sin(wx * 0.42) * 1.55);
  const c = Math.sin((wx * 0.7 + wz) * 1.35);
  const ridge = (1 - Math.abs(a)) ** 1.25 * 0.72 + (1 - Math.abs(b)) ** 1.4 * 0.42 + (1 - Math.abs(c)) ** 1.8 * 0.16;
  const fissure = Math.exp(-x * x * 0.22) * 0.55;
  return ridge - fissure;
}

function biomeColor(x: number, z: number, target: THREE.Color) {
  const deep = new THREE.Color("#070214");
  const mid = new THREE.Color("#1a0a3a");
  const ridge = new THREE.Color("#4a2a88");
  const dust = new THREE.Color("#7ad7ff");
  const d = brainRadius(x, z);
  const h = clamp01((brainSurfaceY(x, z) - (BRAIN_TOP - 0.4)) / 0.9);
  target.copy(deep).lerp(mid, clamp01(1 - d) * 0.7).lerp(ridge, h * 0.55).lerp(dust, h * 0.12);
  return target;
}

export function makeDust(clearHouse = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < 2400; i++) {
    const x = (Math.random() - 0.5) * RX * 2.2;
    const z = (Math.random() - 0.5) * RZ * 2.3;
    if (brainRadius(x, z) > 1.04) continue;
    if (clearHouse && Math.hypot(x - HOUSE_HOME_X, z - HOUSE_HOME_Z) < 3.2) continue;
    const y = brainSurfaceY(x, z) + 0.12 + Math.random() * 2.1;
    positions.push(x, y, z);
    const glow = Math.random();
    color.set(glow > 0.72 ? "#c8f4ff" : glow > 0.4 ? "#e0d2ff" : "#8d6bff");
    colors.push(color.r, color.g, color.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function shoreY(x: number, z: number) {
  const d = brainRadius(x, z);
  if (d > 1.04) return BRAIN_TOP - 2.8;
  const edge = smooth(clamp01((1.02 - d) / 0.28));
  return BRAIN_TOP + gyri(x, z) * (0.45 + 0.55 * edge) - (1 - edge) * 2.35;
}

export function brainSurfaceY(x: number, z: number) {
  let y = shoreY(x, z);
  for (const [px, pz] of PADS) {
    const dist = Math.hypot(x - px, z - pz);
    const w = 1 - smooth(clamp01((dist - 0.85) / 1.05));
    y += (BRAIN_TOP - y) * w;
  }
  return y;
}

export function makeLandscape() {
  const nx = 168;
  const nz = 136;
  const x0 = -RX * 1.18;
  const z0 = -RZ * 1.22;
  const x1 = RX * 1.18;
  const z1 = RZ * 1.18;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const inside: boolean[] = [];
  const color = new THREE.Color();
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ((x1 - x0) * ix) / nx;
      const z = z0 + ((z1 - z0) * iz) / nz;
      const ok = brainRadius(x, z) <= 1.02 || onPad(x, z);
      inside.push(ok);
      positions.push(x, ok ? brainSurfaceY(x, z) : BRAIN_TOP - 1.8, z);
      biomeColor(x, z, color);
      colors.push(color.r, color.g, color.b);
    }
  }
  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (inside[a] && inside[b] && inside[c] && inside[d]) {
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function foldShell(geo: THREE.BufferGeometry, tight = 1) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const fissure = Math.exp(-v.x * v.x * 12) * Math.max(0, v.y);
    let x = v.x * (1.08 - fissure * 0.1);
    let y = v.y * 0.78 - fissure * 0.14;
    let z = v.z * 0.98;
    if (v.z > 0.15) x *= 1 - (v.z - 0.15) * 0.1;
    const temporal = Math.exp(-((v.y + 0.2) ** 2) * 7) * Math.abs(v.x);
    x += Math.sign(v.x || 1) * temporal * 0.07;
    const fold =
      Math.sin(v.x * 8 * tight + Math.sin(v.z * 3) * 1.4) * 0.07 +
      Math.sin(v.z * 9 * tight - v.y * 4) * 0.055 +
      Math.sin((v.x + v.y) * 12 * tight) * 0.03;
    const r = 1 + fold;
    p.setXYZ(i, x * r, y * r, z * r);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeRimCurve() {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    let lo = 0;
    let hi = 16;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      if (brainRadius(Math.cos(a) * mid, Math.sin(a) * mid) < 1) lo = mid;
      else hi = mid;
    }
    const x = Math.cos(a) * lo;
    const z = Math.sin(a) * lo;
    pts.push(new THREE.Vector3(x, shoreY(x * 0.98, z * 0.98) + 0.025, z));
  }
  const raw = new THREE.CatmullRomCurve3(pts, true, "centripetal");
  return new THREE.CatmullRomCurve3(raw.getSpacedPoints(240), true, "centripetal");
}

export function makeRim() {
  return new THREE.TubeGeometry(makeRimCurve(), 280, 0.026, 6, true);
}

export function makeRimGlow() {
  return new THREE.TubeGeometry(makeRimCurve(), 220, 0.07, 6, true);
}

export function BrainLandscape({ rich = true, vista = false }: { rich?: boolean; vista?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshPhysicalMaterial>(null);
  const tick = useLayoutVersion();
  const [pads, setPads] = useState(padsAt);
  useLayoutEffect(() => {
    setVista(vista);
    setPads(syncPads());
  }, [vista]);
  useEffect(() => {
    const id = window.setTimeout(() => setPads(syncPads()), 120);
    return () => clearTimeout(id);
  }, [tick]);
  const lands = useMemo(() => new Map<string, THREE.BufferGeometry>(), []);
  const landscape = useMemo(() => {
    const key = syncPads();
    const slot = inVista() ? "vista" : "island";
    const hit = lands.get(`${slot}|${key}`);
    if (hit) return hit;
    for (const [k, g] of lands) {
      if (k.startsWith(`${slot}|`)) {
        g.dispose();
        lands.delete(k);
      }
    }
    const next = makeLandscape();
    lands.set(`${slot}|${key}`, next);
    return next;
  }, [pads, lands]);
  useEffect(() => () => {
    lands.forEach((g) => g.dispose());
  }, [lands]);
  const dust = useMemo(() => makeDust(), []);
  const vistaDust = useMemo(() => makeDust(true), []);
  const dustDot = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }, []);
  const cortex = useMemo(() => foldShell(new THREE.SphereGeometry(1, 84, 60)), []);
  const cerebellum = useMemo(() => foldShell(new THREE.SphereGeometry(1, 48, 32), 1.7), []);
  const rim = useMemo(() => makeRim(), []);
  const rimGlow = useMemo(() => makeRimGlow(), []);
  const dustMat = useRef<THREE.PointsMaterial>(null);
  const rimMat = useRef<THREE.MeshBasicMaterial>(null);
  const rimGlowMat = useRef<THREE.MeshBasicMaterial>(null);
  const plain = useRef<THREE.MeshBasicMaterial>(null);
  const lamp = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (group.current) {
      const pulse = 1 + Math.sin(t * 0.45) * 0.006;
      group.current.scale.setScalar(pulse);
    }
    if (glow.current) glow.current.emissiveIntensity = 0.16 + Math.sin(t * 0.7) * 0.05;
    if (dustMat.current) dustMat.current.opacity = (0.72 + Math.sin(t * 0.55) * 0.12) * (0.55 + 0.45 * WAKE.light);
    if (rimMat.current) rimMat.current.opacity = 0.4 + 0.38 * WAKE.light;
    if (rimGlowMat.current) rimGlowMat.current.opacity = 0.08 + 0.16 * WAKE.links;
    if (plain.current) plain.current.opacity = 0.12 + 0.16 * WAKE.light;
    if (lamp.current) lamp.current.intensity = 3.4 * WAKE.links;
  });

  return (
    <group ref={group}>
      {!rich ? (
      <mesh geometry={landscape}>
        <meshBasicMaterial ref={plain} vertexColors color="#6a4ac8" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      ) : (
      <mesh geometry={landscape} receiveShadow>
        <meshPhysicalMaterial
          ref={glow}
          vertexColors
          color="#2a1658"
          transparent
          opacity={0.28}
          transmission={0.86}
          thickness={1.6}
          roughness={0.86}
          metalness={0}
          ior={1.08}
          clearcoat={0.06}
          clearcoatRoughness={0.8}
          attenuationColor="#12081f"
          attenuationDistance={1.4}
          emissive="#3a1d78"
          emissiveIntensity={0.16}
          depthWrite={false}
        />
      </mesh>
      )}
      {rich && <>
      <mesh geometry={cortex} position={[0, BRAIN_TOP - 3.55, -0.35]} scale={[RX * 1.08, 4.35, RZ * 1.06]}>
        <meshPhysicalMaterial color="#12081f" transparent opacity={0.28} transmission={0.7} thickness={2.2} roughness={0.7} ior={1.08} attenuationColor="#0a0418" attenuationDistance={1.3} emissive="#2a1460" emissiveIntensity={0.08} depthWrite={false} />
      </mesh>
      <mesh geometry={cerebellum} position={[0.15, BRAIN_TOP - 4.55, -RZ * 0.78]} scale={[3.3, 1.85, 2.35]}>
        <meshPhysicalMaterial color="#140820" transparent opacity={0.26} transmission={0.68} thickness={1.6} roughness={0.72} attenuationColor="#0c0518" attenuationDistance={1.2} emissive="#24104a" emissiveIntensity={0.08} depthWrite={false} />
      </mesh>
      <mesh position={[0.2, BRAIN_TOP - 5.15, -RZ * 0.28]} rotation={[0.5, 0, 0]}>
        <cylinderGeometry args={[0.7, 1.05, 2.4, 18]} />
        <meshPhysicalMaterial color="#140820" transparent opacity={0.28} transmission={0.62} roughness={0.7} depthWrite={false} />
      </mesh>
      </>}
      {!rich && (
        <mesh geometry={cortex} position={[0, BRAIN_TOP - 3.55, -0.35]} scale={[RX * 1.08, 4.35, RZ * 1.06]}>
          <meshBasicMaterial color="#12081f" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      )}
      <points geometry={vista ? vistaDust : dust} raycast={() => null}>
        <pointsMaterial key={vista ? "vista" : "island"} map={vista ? dustDot : null} ref={dustMat} vertexColors size={0.11} sizeAttenuation transparent opacity={0.78} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </points>
      <mesh geometry={rimGlow} raycast={() => null}>
        <meshBasicMaterial ref={rimGlowMat} color="#6d5ad6" transparent opacity={0.24} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh geometry={rim} raycast={() => null}>
        <meshBasicMaterial ref={rimMat} color="#9b86ff" transparent opacity={0.78} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight ref={lamp} position={[0, BRAIN_TOP + 1.2, 0]} intensity={0} distance={16} color="#8a68e8" />
    </group>
  );
}
