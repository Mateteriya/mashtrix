import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { BRAIN_TOP, WATER_Y, brainRadius, brainSurfaceY, makeRim, makeRimGlow, RX, RZ, syncPads } from "./BrainLandscape";
import { GROUND_IDS, useLayoutVersion, type LayoutId } from "./layout";
import { HOUSE_HOME_X, HOUSE_HOME_Z, sceneLayout, scenePose } from "./vista";
import { WAKE } from "./wake";
import { landLook } from "./landHue";
import { isMobile } from "./mobile";

const PHONE = isMobile();

/** `shore`: the building stands at the island's edge, so its waves carry on over the water. */
const SOURCES: { id: LayoutId; radius: number; color: string; shore?: boolean }[] = [
  { id: "lighthouse", radius: 2.1, color: "#2f6dff" },
  { id: "observatory", radius: 2.6, color: "#6a32ff" },
  { id: "station", radius: 2.3, color: "#ff1f9a", shore: true },
  { id: "calm", radius: 2.7, color: "#8a4dff", shore: true },
  { id: "core", radius: 2.2, color: "#00d4ff" },
  { id: "library", radius: 2.2, color: "#4db7ff" },
  { id: "lab", radius: 2.1, color: "#4ade80", shore: true },
  { id: "note", radius: 0.72, color: "#d4a0ff" },
  { id: "plate", radius: 1.05, color: "#5a3dff" },
];

const vertex = /* glsl */ `
  attribute float edge;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  varying float vEdge;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    vEdge = edge;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const surface = /* glsl */ `
  uniform float uTime;
  uniform float uLight;
  uniform float uGlow;
  uniform float uPaint;
  uniform float uMix;
  uniform vec3 uTintA;
  uniform vec3 uTintB;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  varying float vEdge;

  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.4);
    vec2 p = vPos.xz;

    // Dark liquid mist: hue shifts stay at the same depth, without lifting the surface.
    float wash = sin(p.x * 0.26 - p.y * 0.17 + uTime * 0.07) * 0.5 + 0.5;
    float band = sin(p.x * 0.14 + p.y * 0.24 - uTime * 0.05) * 0.5 + 0.5;
    float ripple = sin(p.x * 0.55 + p.y * 0.4 + uTime * 0.35) * sin(p.y * 0.48 - uTime * 0.22);
    float veil = smoothstep(0.28, 0.72, wash * 0.5 + band * 0.5);
    float lilacBand = smoothstep(0.58, 0.86, sin(p.x * 0.31 + p.y * 0.12 + uTime * 0.06) * 0.5 + 0.5);
    float violetBand = smoothstep(0.55, 0.84, sin(-p.x * 0.18 + p.y * 0.29 - uTime * 0.05) * 0.5 + 0.5);
    float blueBand = smoothstep(0.52, 0.82, sin(p.x * 0.21 - p.y * 0.27 + uTime * 0.04) * 0.5 + 0.5);
    float cyanBand = smoothstep(0.62, 0.9, sin(-p.x * 0.25 + p.y * 0.19 - uTime * 0.045) * 0.5 + 0.5);
    vec3 night = vec3(0.001, 0.001, 0.008);
    vec3 indigo = vec3(0.006, 0.005, 0.032);
    vec3 violet = vec3(0.020, 0.004, 0.040);
    vec3 lilac = vec3(0.024, 0.010, 0.042);
    vec3 blue = vec3(0.003, 0.012, 0.036);
    vec3 cyan = vec3(0.002, 0.026, 0.028);
    vec3 col = mix(night, indigo, 0.82);
    col = mix(col, mix(indigo, violet, veil), 0.5);
    col = mix(col, lilac, lilacBand * 0.78);
    col = mix(col, violet, violetBand * 0.7);
    col = mix(col, blue, blueBand * 0.74);
    col = mix(col, cyan, cyanBand * 0.62);
    col = mix(col, mix(blue, cyan, wash), max(ripple, 0.0) * 0.32);
    col = mix(col, mix(violet, cyan, 0.35), fres * 0.14);

    float shore = smoothstep(0.78, 1.02, vEdge);
    float fade = 1.0 - smoothstep(0.9, 1.03, vEdge);
    col = mix(col, mix(violet, cyan, veil), shore * 0.28);
    if (uPaint > 0.001) {
      float washMix = uMix * smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(p.x * 0.16 + p.y * 0.09 + uTime * 0.05));
      vec3 tint = mix(uTintA, uTintB, washMix);
      float luma0 = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.01);
      vec3 painted = tint * ((0.038 + luma0 * 1.15) / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.001));
      col = mix(col, painted, uPaint);
    }
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= min(1.0, mix(0.024, 0.062, uPaint) / max(luma, 0.0001));

    float lit = 0.32 + 0.68 * uLight;
    col *= lit * (0.72 + 0.28 * uGlow);
    float ridge = smoothstep(2.28, 2.92, vPos.y);
    col += mix(vec3(0.012, 0.006, 0.034), uTintA * 0.055, uPaint) * ridge;
    float alpha = (0.10 + fres * 0.08 + shore * 0.28 + ridge * 0.18 + uPaint * 0.2) * fade * (0.55 + 0.45 * uLight);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Phones see the island from further away: a shaded dome and a dissolving shore give it volume.
const phoneSurface = surface.replace(/float shore = [\s\S]*?gl_FragColor = [^;]*;/, `
    float dome = sqrt(max(0.0, 1.0 - vEdge * vEdge));
    vec3 dn = normalize(vec3(p.x / 12.0, dome * 1.3 + 0.15, p.y / 10.0));
    float key = clamp(dot(dn, normalize(vec3(-0.5, 0.7, -0.5))), 0.0, 1.0);
    float swell = sin(p.x * 0.7 + sin(p.y * 0.5 + uTime * 0.2) * 1.6) * sin(p.y * 0.8 - uTime * 0.15);
    vec3 body = mix(vec3(0.018, 0.006, 0.07), vec3(0.004, 0.03, 0.08), veil);
    col = body * (0.1 + key * key * 1.3) * (0.75 + 0.35 * swell) + col;
    if (uPaint > 0.001) {
      float washMix = uMix * smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(p.x * 0.16 + p.y * 0.09 + uTime * 0.05));
      vec3 tint = mix(uTintA, uTintB, washMix);
      float luma0 = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.012);
      vec3 painted = tint * ((0.05 + luma0 * 1.05) / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.001));
      col = mix(col, painted, uPaint);
    }
    float fade = 1.0 - smoothstep(0.55, 1.0, vEdge);
    float ridge = smoothstep(2.28, 2.92, vPos.y);
    col += mix(vec3(0.02, 0.01, 0.05), uTintA * 0.07, uPaint) * ridge * key;
    float alpha = (0.52 + 0.18 * dome + ridge * 0.12 + uPaint * 0.1) * fade * (0.4 + 0.6 * uLight);
    gl_FragColor = vec4(col * (0.4 + 0.6 * uLight), alpha);`);

const WAVE_SPAN = 4.0;

const waveFrag = /* glsl */ `
  #define N ${SOURCES.length}
  uniform float uTime;
  uniform float uWaves;
  uniform float uPaint;
  uniform float uMix;
  uniform vec3 uTintA;
  uniform vec3 uTintB;
  uniform vec3 uSrc[N];
  uniform float uFree[N];
  uniform vec3 uCol[N];
  uniform sampler2D uMask;
  varying vec2 vUv;
  varying vec2 vXZ;
  void main() {
    vec2 p = vXZ;
    float mask = texture2D(uMask, vUv).r;
    vec3 col = vec3(0.0);
    if (uWaves > 0.01) {
      vec3 wave = vec3(0.0);
      float a1 = 0.0;
      float a2 = 0.0;
      float ph1 = 0.0;
      float ph2 = 0.0;
      vec3 c1 = vec3(0.0);
      vec3 c2 = vec3(0.0);
      for (int i = 0; i < N; i++) {
        float R = uSrc[i].z;
        float r = length(p - uSrc[i].xy) / R;
        if (r > 2.25 || r < 0.8) continue;
        float push = 0.0;
        float fade = 1.0;
        float most = 0.0;
        vec3 other = uCol[i];
        for (int j = 0; j < N; j++) {
          float o = length(p - uSrc[j].xy) / uSrc[j].z;
          float near = j == i ? 0.0 : 1.0 - smoothstep(0.95, 2.05, o);
          push = max(push, near * near * 0.2);
          fade = min(fade, 1.0 - near * 0.15);
          if (near > most) { most = near; other = uCol[j]; }
        }
        float rr = r + push;
        float ph = fract(uTime * 0.16 + float(i) * 0.137);
        float ring = 0.0;
        float lead = 0.0;
        for (int k = 0; k < 3; k++) {
          float t = fract(ph + float(k) / 3.0);
          float at = 1.0 + t * 1.0;
          float q = (rr - at) * 24.0;
          float pulse = sin(t * 3.1416);
          float amp = (exp(-q * q) + exp(-q * q * 0.18) * 0.22) * pulse;
          ring += amp;
          lead = max(lead, exp(-q * q * 0.25) * pulse);
        }
        fade *= max(max(mask, uFree[i]), smoothstep(0.0, 0.3, most));
        ring *= fade;
        lead *= fade;
        // Colours bleed into each other where two wave fields overlap.
        vec3 add = mix(uCol[i], other, most * 0.5) * ring * 0.58;
        wave = wave + add * (1.0 - clamp(wave, 0.0, 1.0));
        if (lead > a1) {
          a2 = a1; c2 = c1; ph2 = ph1;
          a1 = lead; c1 = uCol[i]; ph1 = ph;
        } else if (lead > a2) {
          a2 = lead; c2 = uCol[i]; ph2 = ph;
        }
      }
      float meet = smoothstep(0.1, 0.5, a1) * smoothstep(0.1, 0.5, a2);
      float beat = 0.5 + 0.5 * cos((ph1 - ph2) * 6.2831853);
      vec3 blend = (c1 * a1 + c2 * a2) / max(a1 + a2, 0.001);
      float blendPeak = max(blend.r, max(blend.g, blend.b));
      if (blendPeak > 0.001) blend /= blendPeak;
      vec3 reacted = mix(blend, vec3(1.0), 0.18) * (0.36 + 0.2 * beat) * min(1.0, (a1 + a2) * 0.8);
      wave = mix(wave, reacted, meet * 0.88);
      float peak = max(wave.r, max(wave.g, wave.b));
      float low = min(wave.r, min(wave.g, wave.b));
      float sat = peak > 0.001 ? (peak - low) / peak : 0.0;
      if (sat < 0.42 && peak > 0.06) {
        vec3 chroma = wave / peak;
        chroma = mix(vec3(dot(chroma, vec3(0.3333))), chroma, 1.45);
        wave = max(chroma, 0.0) * peak;
        peak = max(wave.r, max(wave.g, wave.b));
      }
      float cap = 0.36 + meet * 0.16;
      if (peak > cap) wave *= cap / peak;
      col = wave * uWaves * ${PHONE ? "0.75" : "1.0"};
      if (uPaint > 0.001) {
        float washMix = uMix * smoothstep(-10.0, 10.0, p.x);
        vec3 tint = mix(uTintA, uTintB, washMix);
        float peak = max(col.r, max(col.g, col.b));
        vec3 washed = tint * peak;
        col = mix(col, washed, uPaint * 0.92);
      }
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

const waveVert = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vXZ;
  void main() {
    vUv = uv;
    vXZ = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const shell = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTint;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float fres = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.6);
    float breath = 0.5 + 0.5 * sin(uTime * 0.35 + vPos.y * 1.4);
    vec3 col = uTint * (0.03 + fres * 0.2) * (0.85 + breath * 0.15);
    gl_FragColor = ${PHONE ? "vec4(col * 2.2, 0.08 + fres * 0.3)" : "vec4(col, 0.04 + fres * 0.12)"};
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const shellVertex = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

function shellMaterial(tint: string) {
  return new THREE.ShaderMaterial({
    vertexShader: shellVertex,
    fragmentShader: shell,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(tint) } },
    transparent: true,
    depthWrite: false,
  });
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Glowing relief: the gyri catch light and colour, pads stay level for the buildings. */
function makeMist() {
  syncPads();
  const nx = PHONE ? 112 : 148;
  const nz = PHONE ? 90 : 120;
  const x0 = -RX * 1.18;
  const z0 = -RZ * 1.22;
  const x1 = RX * 1.18;
  const z1 = RZ * 1.18;
  const layout = sceneLayout();
  const pads = [...GROUND_IDS].map((id) => {
    const p = layout[id];
    return [p.x, p.z] as const;
  });
  const positions: number[] = [];
  const edges: number[] = [];
  const indices: number[] = [];
  const inside: boolean[] = [];
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ((x1 - x0) * ix) / nx;
      const z = z0 + ((z1 - z0) * iz) / nz;
      const d = brainRadius(x, z);
      const onPad = pads.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.7);
      const ok = d <= 1.02 || onPad;
      inside.push(ok);
      positions.push(x, ok ? brainSurfaceY(x, z) : BRAIN_TOP - 1.8, z);
      edges.push(d);
    }
  }
  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const e = c + 1;
      if (inside[a] && inside[b] && inside[c] && inside[e]) indices.push(a, c, b, b, c, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("edge", new THREE.Float32BufferAttribute(edges, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeStars(clearHouse = false) {
  syncPads();
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < (PHONE ? 2200 : 3600); i++) {
    const x = (Math.random() - 0.5) * RX * 2.15;
    const z = (Math.random() - 0.5) * RZ * 2.25;
    if (brainRadius(x, z) > 1.02) continue;
    if (clearHouse && Math.hypot(x - HOUSE_HOME_X, z - HOUSE_HOME_Z) < 3.2) continue;
    positions.push(x, brainSurfaceY(x, z) + 0.08 + Math.random() * 1.55, z);
    const glow = Math.random();
    const tint = glow > 0.84 ? "#2ad8ff" : glow > 0.68 ? "#3d74ff" : glow > 0.52 ? "#5a46ff" : glow > 0.36 ? "#9a3dff" : glow > 0.2 ? "#1ecfc0" : "#c43dff";
    color.set(tint);
    color.multiplyScalar((0.7 + Math.random() * 0.16) * (PHONE ? 0.75 : 1));
    colors.push(color.r, color.g, color.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function softShell(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const fissure = Math.exp(-v.x * v.x * 10) * Math.max(0, v.y);
    p.setXYZ(i, v.x * (1.04 - fissure * 0.04), v.y * 0.72 - fissure * 0.04, v.z * 0.98);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gas-and-water island: flat mist, fine stars, glowing shore, waves that meet. */
export function GlowLandscape({ waves = true, rich = true, vista = false }: { waves?: boolean; rich?: boolean; vista?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const tick = useLayoutVersion();
  const land = useMemo(() => makeMist(), [tick, vista]);
  useEffect(() => () => land.dispose(), [land]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: PHONE ? phoneSurface : surface,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: {
      uTime: { value: 0 },
      uLight: { value: 1 },
      uGlow: { value: 1 },
      uPaint: { value: 0 },
      uMix: { value: 0 },
      uTintA: { value: new THREE.Color("#6a58c4") },
      uTintB: { value: new THREE.Color("#3d74ff") },
      uWaves: { value: 1 },
      uSrc: { value: SOURCES.map((s) => { const p = scenePose(s.id); return new THREE.Vector3(p.x, p.z, s.radius); }) },
      uCol: { value: SOURCES.map((s) => new THREE.Color(s.color)) },
      uFree: { value: SOURCES.map((s) => (s.shore ? 1 : 0)) },
    },
  }), []);
  const waveGeo = useMemo(() => {
    syncPads();
    const g = new THREE.PlaneGeometry(RX * WAVE_SPAN, RZ * WAVE_SPAN, PHONE ? 72 : 104, PHONE ? 58 : 84);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, brainRadius(x, z) < 1.08 ? brainSurfaceY(x, z) + 0.035 : WATER_Y);
    }
    p.needsUpdate = true;
    return g;
  }, [tick]);
  const waveMat = useMemo(() => {
    const S = 192;
    const data = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = ((i + 0.5) / S - 0.5) * RX * WAVE_SPAN;
        const z = (0.5 - (j + 0.5) / S) * RZ * WAVE_SPAN;
        data[(j * S + i) * 4] = (1 - smoothstep(0.85, 1.05, brainRadius(x, z))) * 255;
      }
    }
    const mask = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    mask.magFilter = mask.minFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    return new THREE.ShaderMaterial({
      vertexShader: waveVert,
      fragmentShader: waveFrag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: { ...material.uniforms, uMask: { value: mask } },
    });
  }, [material, tick]);
  useEffect(() => () => waveMat.dispose(), [waveMat]);
  const shells = useMemo(() => [shellMaterial("#5a34d0"), shellMaterial("#6a3ad8"), shellMaterial("#4a2ab0")], []);
  const cortex = useMemo(() => softShell(new THREE.SphereGeometry(1, 48, 32)), []);
  const cerebellum = useMemo(() => softShell(new THREE.SphereGeometry(1, 32, 22)), []);
  const dust = useMemo(() => makeStars(false), []);
  const vistaDust = useMemo(() => makeStars(true), []);
  const dustMat = useRef<THREE.PointsMaterial>(null);
  const rim = useMemo(() => makeRim(), [tick]);
  const rimGlow = useMemo(() => makeRimGlow(), [tick]);
  const rimMat = useRef<THREE.MeshBasicMaterial>(null);
  const rimGlowMat = useRef<THREE.MeshBasicMaterial>(null);
  const shellTint = useMemo(() => ["#5a34d0", "#6a3ad8", "#4a2ab0"].map((c) => new THREE.Color(c)), []);
  const rimBase = useMemo(() => new THREE.Color("#6a58c4"), []);
  const rimGlowBase = useMemo(() => new THREE.Color("#6d5ad6"), []);
  const dustBase = useMemo(() => new THREE.Color("#ffffff"), []);
  const waveBase = useMemo(() => SOURCES.map((s) => new THREE.Color(s.color)), []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const look = landLook();
    const k = 1 - Math.exp(-dt * 3.2);
    group.current?.scale.setScalar(1 + Math.sin(t * 0.45) * 0.004);
    material.uniforms.uTime.value = t;
    material.uniforms.uLight.value = WAKE.light;
    material.uniforms.uGlow.value = WAKE.glow;
    material.uniforms.uPaint.value += (look.paint - material.uniforms.uPaint.value) * k;
    material.uniforms.uMix.value += (look.mix - material.uniforms.uMix.value) * k;
    (material.uniforms.uTintA.value as THREE.Color).lerp(look.a, k);
    (material.uniforms.uTintB.value as THREE.Color).lerp(look.b, k);
    const paint = material.uniforms.uPaint.value as number;
    const tintA = material.uniforms.uTintA.value as THREE.Color;
    const tintB = material.uniforms.uTintB.value as THREE.Color;
    const cols = material.uniforms.uCol.value as THREE.Color[];
    for (let i = 0; i < SOURCES.length; i++) cols[i].copy(waveBase[i]).lerp(i % 2 ? tintB : tintA, paint * 0.55);
    const src = material.uniforms.uSrc.value as THREE.Vector3[];
    for (let i = 0; i < SOURCES.length; i++) {
      const p = scenePose(SOURCES[i].id);
      src[i].set(p.x, p.z, SOURCES[i].radius);
    }
    if (dustMat.current) {
      dustMat.current.opacity = (0.78 + Math.sin(t * 0.55) * 0.08) * (0.25 + 0.75 * WAKE.light);
      dustMat.current.color.copy(dustBase).lerp(tintA, paint * 0.72);
    }
    if (rimMat.current) {
      rimMat.current.opacity = 0.18 + 0.32 * WAKE.light;
      rimMat.current.color.copy(rimBase).lerp(tintA, paint);
    }
    if (rimGlowMat.current) {
      rimGlowMat.current.opacity = 0.04 + 0.1 * WAKE.links;
      rimGlowMat.current.color.copy(rimGlowBase).lerp(tintB, paint);
    }
    const w = material.uniforms.uWaves;
    const want = waves ? WAKE.links : 0;
    w.value += (want - w.value) * (1 - Math.exp(-dt * 3));
    for (let i = 0; i < shells.length; i++) {
      shells[i].uniforms.uTime.value = t;
      (shells[i].uniforms.uTint.value as THREE.Color).copy(shellTint[i]).lerp(i === 1 ? tintB : tintA, paint);
    }
  });

  return (
    <group ref={group}>
      {rich && <>
      <mesh geometry={cortex} material={shells[0]} position={[0, BRAIN_TOP - 4.2, -0.35]} scale={[RX * 1.04, 3.6, RZ * 1.02]} />
      <mesh geometry={cerebellum} material={shells[1]} position={[0.15, BRAIN_TOP - 4.45, -RZ * 0.78]} scale={[3.1, 1.55, 2.15]} />
      <mesh material={shells[2]} position={[0.2, BRAIN_TOP - 5.05, -RZ * 0.28]} rotation={[0.5, 0, 0]}>
        <cylinderGeometry args={[0.62, 0.95, 2.1, 16]} />
      </mesh>
      </>}
      <mesh geometry={land} material={material} renderOrder={2} />
      <mesh geometry={waveGeo} material={waveMat} renderOrder={4} raycast={() => null} />
      <points geometry={vista ? vistaDust : dust} renderOrder={3} raycast={() => null}>
        <pointsMaterial key={vista ? "vista" : "island"} ref={dustMat} vertexColors size={0.1} sizeAttenuation transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </points>
      {!PHONE && <>
      <mesh geometry={rimGlow} raycast={() => null}>
        <meshBasicMaterial ref={rimGlowMat} color="#6d5ad6" transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh geometry={rim} raycast={() => null}>
        <meshBasicMaterial ref={rimMat} color="#6a58c4" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </mesh>
      </>}
    </group>
  );
}
