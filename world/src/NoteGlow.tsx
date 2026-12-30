import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { glowMat, none, palette, vert } from "./DrawPad";
import { shownLevel } from "./wake";
import { isMobile } from "./mobile";

const poolFrag = /* glsl */ `
  uniform float uT; uniform float uHit;
  varying vec2 vP;
  void main() {
    float r = length(vP) / 1.1;
    float k = exp(-r * 4.0) * 0.6;
    for (int i = 0; i < 2; i++) {
      float u = fract(uT * 0.3 + float(i) * 0.5);
      float q = (r - u) * 22.0;
      k += exp(-q * q) * (1.0 - u) * 0.8;
    }
    for (int i = 0; i < 3; i++) {
      float u = clamp(uHit * 0.9 - float(i) * 0.22, 0.0, 1.0);
      float q = (r - u) * 18.0;
      k += exp(-q * q) * sin(u * 3.1416) * 1.4;
    }
    vec3 col = mix(vec3(1.0, 0.2, 0.7), vec3(0.5, 0.3, 1.0), r);
    gl_FragColor = vec4(col * k * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
    #include <colorspace_fragment>
  }`;

/** A music staff that winds upward, with a melody running along it. */
const staffFrag = /* glsl */ `
  uniform float uT; uniform float uHit;
  varying vec2 vUv;
  ${palette}
  void main() {
    float x = vUv.x;
    float ends = smoothstep(0.0, 0.15, x) * (1.0 - smoothstep(0.6, 1.0, x));
    float run = fract(x * 1.5 - uT * 0.25);
    float pulse = pow(run, 4.0);
    float burst = max(0.0, 1.0 - uHit / 1.8);
    float lines = 1.0 - smoothstep(0.12, 0.32, abs(fract(vUv.y * 4.0) - 0.5));
    vec3 col = mix(vec3(1.0, 0.25, 0.72), pal(0.05 + x * 0.3), x);
    gl_FragColor = vec4(col * lines * ends * (0.7 + pulse * 1.5 + burst), 1.0);
    #include <colorspace_fragment>
  }`;

const helix = (u: number, out: THREE.Vector3) => {
  const a = u * Math.PI * 3.2, r = 0.45 + u * 0.15;
  return out.set(Math.cos(a) * r, 0.15 + u * 1.9, Math.sin(a) * r);
};

function staffGeometry() {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3(), n = 120;
  for (let i = 0; i <= n; i++) {
    helix(i / n, v);
    pos.push(v.x, v.y - 0.11, v.z, v.x, v.y + 0.11, v.z);
    uv.push(i / n, 0, i / n, 1);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function canvasTexture(paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  paint(c.getContext("2d")!);
  return new THREE.CanvasTexture(c);
}

const COUNT = 8;
const IDLE = 3;
const SIZE = isMobile() ? 1.8 : 1.15;

/** A floating pair of notes inside a rising music staff; `hit` holds the time of the last touch. */
export function NoteGlow({ hit }: { hit: { current: number } }) {
  const group = useRef<THREE.Group>(null);
  const staff = useRef<THREE.Mesh>(null);
  const pair = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const motes = useRef<THREE.Group>(null);
  const fx = useMemo(() => {
    const u = { uT: { value: 0 }, uHit: { value: 10 } };
    const map = canvasTexture((g) => {
      g.fillStyle = g.strokeStyle = "#fff";
      g.shadowColor = "#fff";
      g.shadowBlur = 8;
      g.beginPath(); g.ellipse(24, 46, 10, 8, -0.4, 0, Math.PI * 2); g.fill();
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(33, 45); g.lineTo(33, 12); g.quadraticCurveTo(48, 18, 45, 30); g.stroke();
    });
    const glow = canvasTexture((g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,0.8)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    const sprite = (m: THREE.Texture, color: string) => new THREE.SpriteMaterial({
      map: m, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    const colors = ["#ff6fd0", "#c08cff", "#6fe8ff"];
    return {
      u,
      pool: glowMat(poolFrag, u),
      staff: glowMat(staffFrag, u),
      geo: staffGeometry(),
      halo: sprite(glow, "#ff3fb4"),
      body: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.35, 1.1), toneMapped: false }),
      motes: Array.from({ length: COUNT }, (_, i) => sprite(map, colors[i % 3])),
    };
  }, []);

  useFrame(({ clock, camera }) => {
    const g = group.current, m = motes.current, p = pair.current;
    if (!g || !m || !p) return;
    const awake = shownLevel() > 0;
    g.visible = awake;
    if (!awake) return;
    const t = clock.elapsedTime, age = performance.now() / 1000 - hit.current;
    fx.u.uT.value = t;
    fx.u.uHit.value = age;
    const kick = Math.exp(-age * 3);
    staff.current!.rotation.y = t * 0.35;
    // Face the visitor and sway to the beat.
    const e = camera.matrixWorld.elements;
    p.rotation.set(0, Math.atan2(e[8], e[10]) + Math.sin(t * 0.9) * 0.35 + kick * (1 - kick) * 4, Math.sin(t * 1.8) * 0.1);
    p.position.y = 0.62 + Math.sin(t * 1.8) * 0.06 + kick * 0.15;
    p.scale.setScalar(1 + kick * 0.3);
    halo.current!.position.y = p.position.y;
    fx.halo.opacity = 0.35 + Math.sin(t * 1.8) * 0.1 + kick * 0.4;
    m.children.forEach((o, i) => {
      const mat = fx.motes[i];
      const since = age - (i - IDLE) * 0.13;
      let u = 2, gain = 1;
      if (i < IDLE) {
        u = (t * 0.12 + i / IDLE) % 1;
        helix(u, o.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, staff.current!.rotation.y);
        o.position.y += 0.12;
        gain = 0.95;
      } else if (since >= 0 && since < 1.8) {
        u = since / 1.8;
        const a = i * 2.4 + u * 1.5, r = 0.2 + u * 0.6;
        o.position.set(Math.cos(a) * r, 0.7 + u * 1.4, Math.sin(a) * r);
      }
      o.visible = u < 1;
      if (!o.visible) return;
      o.scale.setScalar(0.34 + Math.sin(u * Math.PI) * 0.12);
      mat.opacity = Math.min(1, Math.sin(u * Math.PI) * 1.6) * gain;
      mat.rotation = Math.sin(t * 3 + i) * 0.25;
    });
  });

  return (
    <group ref={group} scale={SIZE} userData={{ noBatch: true }}>
      <mesh material={fx.pool} position-y={0.08} rotation-x={-Math.PI / 2} raycast={none} renderOrder={6}>
        <planeGeometry args={[2.2, 2.2]} />
      </mesh>
      <mesh ref={staff} geometry={fx.geo} material={fx.staff} raycast={none} renderOrder={6} />
      <sprite ref={halo} material={fx.halo} scale={1.3} raycast={none} renderOrder={6} />
      <group ref={pair}>
        {[-0.16, 0.16].map((x, i) => (
          <group key={x} position={[x, i * 0.08 - 0.04, 0]}>
            <mesh material={fx.body} position={[-0.07, -0.2, 0]} rotation-z={0.4} scale={[1.3, 0.95, 0.8]} raycast={none}>
              <sphereGeometry args={[0.09, 16, 12]} />
            </mesh>
            <mesh material={fx.body} position={[0.03, 0.02, 0]} raycast={none}>
              <cylinderGeometry args={[0.022, 0.022, 0.44, 8]} />
            </mesh>
          </group>
        ))}
        <mesh material={fx.body} position={[0.03, 0.23, 0]} rotation-z={0.245} raycast={none}>
          <boxGeometry args={[0.37, 0.08, 0.05]} />
        </mesh>
      </group>
      <group ref={motes}>
        {fx.motes.map((mat, i) => <sprite key={i} material={mat} raycast={none} renderOrder={8} />)}
      </group>
    </group>
  );
}
