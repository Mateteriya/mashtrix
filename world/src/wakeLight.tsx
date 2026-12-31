import { useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { getPose, GROUND_IDS, isArrange, type LayoutId } from "./layout";
import { isMobile } from "./mobile";
import { easeLayers, isResting, layerOn, nextIndex, nextStep, shownLayers, shownLevel, stepWake, WAKE, WAKE_STEPS, wakeStep } from "./wake";
import { BRAIN_TOP } from "./BrainLandscape";
import { playCue } from "./audio/cues";
import { currentMood } from "./audio/music";
import { LINKS, pulseLink } from "./links";
import { Batcher, type ShaderHook } from "./batch";

const palette = /* glsl */ `
  vec3 pal(float t) {
    vec3 a = vec3(0.0, 0.85, 1.0), b = vec3(0.45, 0.2, 1.0), c = vec3(1.0, 0.15, 0.6), d = vec3(1.0, 0.7, 0.25);
    t = fract(t) * 4.0;
    if (t < 1.0) return mix(a, b, smoothstep(0.0, 1.0, t));
    if (t < 2.0) return mix(b, c, smoothstep(1.0, 2.0, t));
    if (t < 3.0) return mix(c, d, smoothstep(2.0, 3.0, t));
    return mix(d, a, smoothstep(3.0, 4.0, t));
  }`;
const glowVert = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  void main() {
    vUv = uv;
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const glowMat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    vertexShader: glowVert, fragmentShader, uniforms, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });

/* Baked coloured light: the four coloured pools from Saturn, painted once into a texture. */

const BAKE_MIN = -14;
const BAKE_SIZE = 28;
const POOLS: { x: number; z: number; r: number; color: string; gain: number }[] = [
  { x: -1.2, z: 1.2, r: 5.2, color: "#00e7ff", gain: 0.9 },
  { x: 6.4, z: 2.2, r: 5.0, color: "#ff1ad4", gain: 0.85 },
  { x: 2.2, z: 6.4, r: 5.4, color: "#4a28ff", gain: 0.9 },
  { x: 8.2, z: 7.2, r: 4.6, color: "#b6ff00", gain: 0.6 },
];

function bakeLight() {
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  const pools = POOLS.map((p) => ({ ...p, c: new THREE.Color(p.color) }));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = BAKE_MIN + ((i + 0.5) / N) * BAKE_SIZE;
      const z = BAKE_MIN + ((j + 0.5) / N) * BAKE_SIZE;
      let r = 0, g = 0, b = 0;
      for (const p of pools) {
        const d = Math.hypot(x - p.x, z - p.z) / p.r;
        const f = Math.max(0, 1 - d * d) ** 2 * p.gain;
        r += p.c.r * f;
        g += p.c.g * f;
        b += p.c.b * f;
      }
      const o = (j * N + i) * 4;
      data[o] = Math.min(255, r * 255);
      data[o + 1] = Math.min(255, g * 255);
      data[o + 2] = Math.min(255, b * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const shared = {
  uBakeMap: { value: null as THREE.Texture | null },
  uBake: { value: 0 },
  uTime: { value: 0 },
  uBakeFrame: { value: new THREE.Matrix4() },
};

/** Keeps the baked light attached to the island when the island is moved. */
export function setBakeFrame(frame: THREE.Matrix4) {
  shared.uBakeFrame.value.copy(frame).invert();
}

interface Dim {
  uWake: { value: number };
  uCall: { value: number };
  uTint: { value: THREE.Color };
}

const patched = new WeakMap<THREE.Material, Dim>();

function patch(material: THREE.Material, dim: Dim, hook?: ShaderHook) {
  if (patched.has(material)) return;
  patched.set(material, dim);
  const custom = (material as THREE.ShaderMaterial).isShaderMaterial;
  const lit = (material as THREE.MeshStandardMaterial).isMeshStandardMaterial || (material as THREE.MeshLambertMaterial).isMeshLambertMaterial;
  const mesh = lit || (material as THREE.MeshBasicMaterial).isMeshBasicMaterial;
  if (!custom && !mesh && !(material as THREE.LineBasicMaterial).isLineBasicMaterial) return;
  const additive = material.blending === THREE.AdditiveBlending;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, dim, shared);
    const head = "uniform float uWake;\nuniform float uCall;\nuniform vec3 uTint;\nuniform float uTime;\n";
    if (custom) {
      shader.fragmentShader = `${head}${shader.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)/, "void wakeMain()")}\nvoid main() {\n  wakeMain();\n  gl_FragColor.rgb *= mix(0.02, 1.0, uWake * uWake);\n}`;
      return;
    }
    if (!mesh) {
      shader.fragmentShader = head + shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        "outgoingLight *= mix(0.02, 1.0, uWake * uWake);\n#include <opaque_fragment>",
      );
      return;
    }
    shader.vertexShader = "varying vec3 vWakePos;\nvarying vec3 vWakeN;\nvarying vec3 vWakeV;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      vec4 wakeLocal = vec4(transformed, 1.0);
      vec3 wakeNormal = normal;
      #ifdef USE_INSTANCING
        wakeLocal = instanceMatrix * wakeLocal;
        wakeNormal = mat3(instanceMatrix) * wakeNormal;
      #endif
      vWakePos = (modelMatrix * wakeLocal).xyz;
      vWakeN = normalMatrix * wakeNormal + vec3(0.0, 1e-5, 0.0);
      vWakeV = -mvPosition.xyz;`,
    );
    const bake = lit
      ? `if (uBake > 0.001) {
          vec2 buv = ((uBakeFrame * vec4(vWakePos, 1.0)).xz - ${BAKE_MIN.toFixed(1)}) / ${BAKE_SIZE.toFixed(1)};
          vec3 pool = texture2D(uBakeMap, buv).rgb;
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          float face = 0.35 + 0.65 * clamp(dot(wn, normalize(vec3(0.15, 0.8, -0.55))), 0.0, 1.0);
          outgoingLight += pool * (diffuseColor.rgb * 0.55 + 0.04) * face * uBake;
        }`
      : "";
    const rim = additive
      ? ""
      : `float rim = 1.0 - abs(dot(normalize(vWakeN), normalize(vWakeV)));
        rim = rim * rim * rim;
        float scan = 0.5 + 0.5 * sin(vWakePos.y * 9.0 - uTime * 1.6);
        outgoingLight += uTint * (rim * (0.22 + 0.7 * uCall) + scan * 0.004) * (1.0 - uWake);`;
    shader.fragmentShader = `${head}uniform sampler2D uBakeMap;\nuniform float uBake;\nuniform mat4 uBakeFrame;\nvarying vec3 vWakePos;\nvarying vec3 vWakeN;\nvarying vec3 vWakeV;\n` + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `${bake}
      outgoingLight = mix(min(outgoingLight, vec3(0.8)) * ${additive ? "0.01" : "0.012"}, outgoingLight, uWake * uWake);
      ${rim}
      ${additive ? "" : "diffuseColor.a *= mix(0.55, 1.0, uWake);"}
      #include <opaque_fragment>`,
    );
    hook?.(shader);
  };
  material.customProgramCacheKey = () => `wake-${custom ? "c" : lit ? "l" : mesh ? "m" : "n"}-${additive ? 1 : 0}${hook ? "-b" : ""}`;
  material.needsUpdate = true;
}

const TINTS: Partial<Record<LayoutId, string>> = {
  lighthouse: "#4f7dff",
  observatory: "#b07bff",
  station: "#3fd98a",
  calm: "#7a8cff",
  core: "#00c8ff",
  library: "#4db7ff",
  lab: "#d04dff",
  note: "#ff4ec8",
  plate: "#6a4dff",
  saturn: "#8a6bff",
  planet: "#9d4edd",
};

/** How awake one object is at the current step. */
function targetFor(id: LayoutId) {
  const l = shownLevel();
  const call = nextStep()?.id === id;
  if (id === "saturn") return l === 0 ? 0.72 : 1;
  if (id === "planet") return l === 0 ? 0.15 : l === 1 ? 0.5 : 1;
  // Light carries most of the brightness; the other layers add to it.
  const base = (layerOn(0) ? 0.45 : 0) + (layerOn(1) ? 0.25 : 0) + (layerOn(2) ? 0.18 : 0) + (layerOn(3) ? 0.12 : 0);
  const own = WAKE_STEPS.findIndex((s) => s.id === id);
  const lit = own > 0 && !layerOn(0) && layerOn(own) ? Math.max(base, 0.6) : base;
  return call ? Math.max(lit, 0.9) : lit;
}

/** Dims everything inside while the island sleeps and lets it light up step by step. */
export function Wakeable({ id, children }: { id: LayoutId; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const dim = useMemo<Dim>(() => ({
    uWake: { value: targetFor(id) },
    uCall: { value: 0 },
    uTint: { value: new THREE.Color(TINTS[id] ?? "#7c6cff") },
  }), [id]);
  const age = useRef(0);
  const scans = useRef(0);
  const delay = useMemo(() => {
    const p = getPose(id);
    const c = getPose("core");
    return Math.min(1.2, Math.hypot(p.x - c.x, p.z - c.z) * 0.08);
  }, [id]);
  const held = useRef({ level: shownLayers(), since: 0, from: targetFor(id) });

  const scan = () => {
    const g = group.current;
    if (!g) return;
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      if (Array.isArray(m)) m.forEach((x) => patch(x, dim));
      else patch(m, dim);
    });
  };

  const batcher = useRef<Batcher | null>(null);
  useEffect(() => {
    scan();
    const b = new Batcher(group.current!, (m, hook) => patch(m, dim, hook));
    batcher.current = b;
    return () => {
      b.dispose();
      batcher.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ clock }, dt) => {
    batcher.current?.update(dt);
    if (age.current-- <= 0 && (scans.current < 6 || shownLevel() < 4)) {
      age.current = scans.current < 6 ? 60 : 240;
      scans.current++;
      scan();
    }
    const l = shownLayers();
    const h = held.current;
    if (h.level !== l) {
      scans.current = 3;
      h.from = dim.uWake.value;
      h.level = l;
      h.since = clock.elapsedTime;
    }
    const wait = l === 3 && id !== "core" && id !== "saturn" ? delay : 0;
    const goal = clock.elapsedTime - h.since < wait ? h.from : Math.min(1, targetFor(id));
    dim.uWake.value += (goal - dim.uWake.value) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.4));
    const call = nextStep()?.id === id ? 1 : 0;
    dim.uCall.value += (call - dim.uCall.value) * (1 - Math.exp(-Math.min(dt, 0.1) * 3));
  });

  return <group ref={group}>{children}</group>;
}

/** Advances the shared wake values. */
export function WakeDriver() {
  shared.uBakeMap.value ??= bakeLight();
  useFrame(({ clock }, dt) => {
    stepWake(dt);
    shared.uBake.value = WAKE.color;
    shared.uTime.value = clock.elapsedTime;
  });
  return null;
}

export function activateWake(id: LayoutId) {
  if (isArrange() || !wakeStep(id)) return false;
  if (id !== "note") playCue(id === "saturn" ? "door.enter" : "panel.button", { mood: currentMood() });
  if (id === "core") {
    LINKS.forEach((link, i) => {
      if (link.from === "core" || link.to === "core" || link.primary) {
        window.setTimeout(() => pulseLink(link.id), (i % 12) * 70);
      }
    });
  }
  return true;
}

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(0.35, "rgba(255,255,255,0.18)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BEADS = 36;
const MOTES = 8;
const MOTE_COLORS = ["#ff6fd0", "#c08cff", "#6fe8ff"];
const poolFrag = /* glsl */ `
  uniform float uT;
  uniform vec3 uCol;
  varying vec2 vP;
  ${palette}
  void main() {
    float r = length(vP) / 1.1;
    float k = exp(-r * 4.0) * 0.55;
    for (int i = 0; i < 2; i++) {
      float u = fract(uT * 0.28 + float(i) * 0.5);
      float q = (r - u) * 22.0;
      k += exp(-q * q) * (1.0 - u) * 0.75;
    }
    vec3 col = mix(uCol, pal(0.08 + r * 0.35 + uT * 0.04), 0.55);
    gl_FragColor = vec4(col * k * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
    #include <colorspace_fragment>
  }`;
const orbitFrag = /* glsl */ `
  uniform float uT;
  uniform vec3 uCol;
  varying vec2 vP;
  ${palette}
  void main() {
    float r = length(vP);
    float a = atan(vP.y, vP.x) / 6.2832;
    float run = fract(a * 2.0 - uT * 0.32);
    float comet = pow(run, 7.0) + pow(run, 36.0);
    float breath = 0.5 + 0.5 * sin(uT * 1.8);
    float d = abs(r - 0.62);
    float line = exp(-d * d * 2200.0);
    float halo = exp(-d * mix(10.0, 5.5, breath));
    vec3 col = mix(uCol, pal(a + uT * 0.07), 0.62);
    float k = line * (0.55 + comet * 1.7) + halo * (0.18 + breath * 0.12 + comet * 0.28);
    float edge = 1.0 - smoothstep(0.72, 0.98, r);
    gl_FragColor = vec4(col * k * edge, 1.0);
    #include <colorspace_fragment>
  }`;
const anchor = (step: (typeof WAKE_STEPS)[number], out: THREE.Vector3) => {
  const p = getPose(step.id);
  return out.set(p.x, (step.id === "saturn" ? p.y : BRAIN_TOP) + step.lift, p.z);
};

/** Marks the next object to touch and draws a thread of light to it from the previous one. */
export function WakeGuide() {
  const halo = useRef<THREE.Sprite>(null);
  const burst = useRef<THREE.Sprite>(null);
  const beads = useRef<THREE.Points>(null);
  const pool = useRef<THREE.Mesh>(null);
  const orbit = useRef<THREE.Mesh>(null);
  const motes = useRef<THREE.Group>(null);
  const maps = useMemo(() => ({ halo: haloTexture() }), []);
  const poolFx = useMemo(() => glowMat(poolFrag, { uT: { value: 0 }, uCol: { value: new THREE.Color("#8a6bff") } }), []);
  const orbitFx = useMemo(() => glowMat(orbitFrag, { uT: { value: 0 }, uCol: { value: new THREE.Color("#8a6bff") } }), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BEADS * 3), 3));
    return g;
  }, []);
  const a = useMemo(() => new THREE.Vector3(), []);
  const b = useMemo(() => new THREE.Vector3(), []);
  const m = useMemo(() => new THREE.Vector3(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const seen = useRef(shownLayers());
  const burstAt = useRef(-10);
  const burstStep = useRef(0);

  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime;
    const mask = shownLayers();
    if (mask !== seen.current) {
      const added = mask & ~seen.current;
      if (added) {
        burstAt.current = t;
        burstStep.current = 31 - Math.clz32(added);
      }
      seen.current = mask;
      if (added) {
        document.documentElement.classList.remove("is-wake-names");
        void document.documentElement.offsetWidth;
        document.documentElement.classList.add("is-wake-names");
        window.setTimeout(() => document.documentElement.classList.remove("is-wake-names"), 1800);
      }
    }
    const l = nextIndex();
    const step = isArrange() ? null : nextStep();
    if (halo.current) {
      halo.current.visible = !!step;
      if (pool.current) pool.current.visible = !!step;
      if (orbit.current) orbit.current.visible = !!step;
      if (motes.current) motes.current.visible = !!step;
      if (step) {
        anchor(step, b);
        tint.set(step.color);
        const breathe = 0.5 + 0.5 * Math.sin(t * 1.6);
        halo.current.position.copy(b);
        halo.current.scale.setScalar(step.radius * (1.85 + breathe * 0.16));
        halo.current.material.color.copy(tint);
        halo.current.material.opacity = 0.2 + breathe * 0.1;
        if (pool.current) {
          const p = getPose(step.id);
          const ground = GROUND_IDS.has(step.id);
          pool.current.position.set(p.x, (ground ? BRAIN_TOP : p.y - step.radius * 0.08) + 0.06, p.z);
          pool.current.scale.setScalar(step.radius * 1.05);
          poolFx.uniforms.uT.value = t;
          (poolFx.uniforms.uCol.value as THREE.Color).copy(tint);
        }
        if (orbit.current) {
          orbit.current.position.copy(b);
          orbit.current.quaternion.copy(camera.quaternion);
          orbit.current.scale.setScalar(step.radius * 1.15);
          orbitFx.uniforms.uT.value = t;
          (orbitFx.uniforms.uCol.value as THREE.Color).copy(tint);
        }
        if (motes.current) {
          motes.current.position.copy(b);
          motes.current.children.forEach((o, i) => {
            const u = (t * 0.14 + i / MOTES) % 1;
            const ang = i * 2.4 + u * 1.6;
            const r = step.radius * (0.22 + u * 0.28);
            o.position.set(Math.cos(ang) * r, (u - 0.08) * step.radius * 0.85, Math.sin(ang) * r);
            o.scale.setScalar(0.28 + Math.sin(u * Math.PI) * 0.22);
            const mat = (o as THREE.Sprite).material;
            mat.opacity = Math.sin(u * Math.PI) * 0.9;
          });
        }
      }
    }
    if (beads.current) {
      const prev = step && l > 0 ? WAKE_STEPS[l - 1] : null;
      beads.current.visible = !!prev;
      if (prev && step) {
        anchor(prev, a);
        m.lerpVectors(a, b, 0.5);
        m.y += Math.min(4, a.distanceTo(b) * 0.25);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < BEADS; i++) {
          const u = (i / BEADS + t * 0.12) % 1;
          const w = 1 - u;
          pos.setXYZ(i,
            w * w * a.x + 2 * w * u * m.x + u * u * b.x,
            w * w * a.y + 2 * w * u * m.y + u * u * b.y,
            w * w * a.z + 2 * w * u * m.z + u * u * b.z);
        }
        pos.needsUpdate = true;
        (beads.current.material as THREE.PointsMaterial).color.copy(tint);
      }
    }
    if (burst.current) {
      const age = (t - burstAt.current) / 1.4;
      burst.current.visible = age >= 0 && age < 1;
      if (burst.current.visible) {
        const s = WAKE_STEPS[burstStep.current];
        anchor(s, burst.current.position);
        burst.current.scale.setScalar(s.radius * (1 + age * 5));
        burst.current.material.color.set(s.color);
        burst.current.material.opacity = (1 - age) * 0.55;
        burst.current.material.map = maps.halo;
      }
    }
  });

  const none = () => null;
  return (
    <group>
      <sprite ref={halo} raycast={none} renderOrder={20}>
        <spriteMaterial map={maps.halo} transparent depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      <mesh ref={pool} rotation-x={-Math.PI / 2} material={poolFx} raycast={none} renderOrder={19}>
        <planeGeometry args={[2.2, 2.2]} />
      </mesh>
      <mesh ref={orbit} material={orbitFx} raycast={none} renderOrder={21}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <group ref={motes}>
        {Array.from({ length: MOTES }, (_, i) => (
          <sprite key={i} raycast={none} renderOrder={21}>
            <spriteMaterial map={maps.halo} color={MOTE_COLORS[i % 3]} transparent depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} fog={false} />
          </sprite>
        ))}
      </group>
      <sprite ref={burst} raycast={none} renderOrder={22}>
        <spriteMaterial map={maps.halo} transparent depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} fog={false} />
      </sprite>
      <points ref={beads} geometry={geo} raycast={none} frustumCulled={false} renderOrder={20}>
        <pointsMaterial map={maps.halo} size={0.55} sizeAttenuation transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </points>
    </group>
  );
}

/** Draws every frame while the visitor is active and about 30 a second at rest. */
export function FramePacer({ onSlow }: { onSlow?: () => void }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const start = performance.now();
    const phone = isMobile();
    let spent = 0, frames = 0, strikes = 0, quietUntil = start + 6000;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const rest = isResting(now);
      if (rest && now - last < 31) return;
      // Phones with 90–120 Hz screens gain nothing visible above 60.
      if (phone && now - last < 12) return;
      const gap = now - last;
      if (phone && !rest && now > quietUntil && gap < 500) {
        spent += gap;
        frames++;
        if (spent > 2500) {
          strikes = (frames * 1000) / spent < 22 ? strikes + 1 : 0;
          spent = frames = 0;
          if (strikes >= 2) {
            strikes = 0;
            quietUntil = now + 4000;
            if (!easeLayers()) onSlow?.();
          }
        }
      }
      last = now;
      advance(Math.max(0, now - start) / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advance, onSlow]);
  return null;
}
