import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { BRAIN_TOP, brainRadius, foldShell, gyri, makeDust, makeLandscape, makeRim, makeRimGlow, RX, RZ } from "./BrainLandscape";
import { getPose, type LayoutId } from "./layout";

const SOURCES: { id: LayoutId; radius: number; color: string }[] = [
  { id: "lighthouse", radius: 2.1, color: "#2f6dff" },
  { id: "observatory", radius: 2.6, color: "#6a32ff" },
  { id: "station", radius: 2.3, color: "#ff1f9a" },
  { id: "calm", radius: 2.7, color: "#8a4dff" },
  { id: "core", radius: 2.2, color: "#00d4ff" },
  { id: "library", radius: 2.2, color: "#4db7ff" },
  { id: "lab", radius: 2.1, color: "#4ade80" },
  { id: "note", radius: 0.72, color: "#d4a0ff" },
  { id: "plate", radius: 1.05, color: "#5a3dff" },
];

const vertex = /* glsl */ `
  attribute float ridge;
  attribute float edge;
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  varying float vRidge;
  varying float vEdge;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    vRidge = ridge;
    vEdge = edge;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const surface = /* glsl */ `
  #define N ${SOURCES.length}
  uniform float uTime;
  uniform float uWaves;
  uniform vec3 uSrc[N];
  uniform vec3 uCol[N];
  varying vec3 vPos;
  varying vec3 vN;
  varying vec3 vV;
  varying float vRidge;
  varying float vEdge;

  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.2);
    vec2 p = vPos.xz;

    // Iridescent glass: the hue drifts with the view angle and slowly over time.
    float shift = fres * 1.4 + p.x * 0.05 + p.y * 0.04 + uTime * 0.05;
    vec3 iris = 0.5 + 0.5 * cos(6.2831 * (shift + vec3(0.62, 0.48, 0.3)));
    iris = mix(vec3(0.35, 0.2, 0.9), iris, 0.45);

    vec3 base = mix(vec3(0.02, 0.008, 0.06), vec3(0.1, 0.05, 0.26), vRidge);
    vec3 col = base + iris * fres * 0.32;

    // Light running along the folds.
    float flow = sin(p.x * 0.55 + p.y * 0.35 - uTime * 1.1) * 0.5 + 0.5;
    float flow2 = sin(length(p) * 0.8 - uTime * 0.8) * 0.5 + 0.5;
    float vein = smoothstep(0.6, 0.95, vRidge) * pow(flow * flow2, 2.0);
    col += mix(vec3(0.2, 0.75, 1.0), vec3(0.85, 0.3, 1.0), flow) * vein * 0.7;

    float alpha = 0.12 + fres * 0.22 + vRidge * 0.08 + vein * 0.25;

    float shore = smoothstep(0.85, 1.02, vEdge);
    col += vec3(0.45, 0.35, 1.0) * shore * 0.35;
    alpha = clamp(alpha + shore * 0.12, 0.0, 0.85);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const waveFrag = /* glsl */ `
  #define N ${SOURCES.length}
  uniform float uTime;
  uniform float uWaves;
  uniform vec3 uSrc[N];
  uniform vec3 uCol[N];
  uniform sampler2D uMask;
  varying vec2 vUv;
  varying vec2 vXZ;
  void main() {
    vec2 p = vXZ;
    float mask = texture2D(uMask, vUv).r;
    vec3 col = vec3(0.0);
    // Waves from every building. Where two meet they bend away from each other and flash.
    if (uWaves > 0.01) {
      vec3 wave = vec3(0.0);
      float sum = 0.0;
      float hits = 0.0;
      for (int i = 0; i < N; i++) {
        float R = uSrc[i].z;
        float r = length(p - uSrc[i].xy) / R;
        if (r > 1.9 || r < 0.8) continue;
        float push = 0.0;
        float fade = 1.0;
        for (int j = 0; j < N; j++) {
          float o = length(p - uSrc[j].xy) / uSrc[j].z;
          float near = j == i ? 0.0 : 1.0 - smoothstep(0.7, 1.5, o);
          push = max(push, near * 0.06);
          fade = min(fade, 1.0 - near * 0.5);
        }
        float rr = r + push;
        float ph = fract(uTime * 0.16 + float(i) * 0.137);
        float ring = 0.0;
        for (int k = 0; k < 3; k++) {
          float t = fract(ph + float(k) / 3.0);
          float at = 1.0 + t * 0.7;
          float q = (rr - at) * 26.0;
          ring += exp(-q * q) * sin(t * 3.1416);
        }
        ring *= fade;
        wave += uCol[i] * ring;
        sum += ring;
        hits += smoothstep(0.15, 0.5, ring);
      }
      float meet = smoothstep(1.1, 1.8, hits);
      col = (wave + vec3(1.0, 0.85, 1.0) * meet * 0.8) * uWaves * mask;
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
    float fres = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.0);
    float band = 0.5 + 0.5 * sin(vPos.y * 9.0 + vPos.x * 4.0 - uTime * 0.7);
    vec3 col = uTint * (0.08 + fres * 0.6) + uTint * band * 0.04;
    gl_FragColor = vec4(col, 0.12 + fres * 0.3);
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

function dot() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** A light stand-in for the glass landscape: glowing edges, running light and waves that meet. */
export function GlowLandscape({ waves = true }: { waves?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const land = useMemo(() => {
    const g = makeLandscape();
    const p = g.attributes.position;
    const ridge = new Float32Array(p.count);
    const edge = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      ridge[i] = THREE.MathUtils.clamp(gyri(x, z) * 0.9, 0, 1);
      edge[i] = brainRadius(x, z);
    }
    g.setAttribute("ridge", new THREE.BufferAttribute(ridge, 1));
    g.setAttribute("edge", new THREE.BufferAttribute(edge, 1));
    return g;
  }, []);
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: surface,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWaves: { value: 1 },
      uSrc: { value: SOURCES.map((s) => { const p = getPose(s.id); return new THREE.Vector3(p.x, p.z, s.radius); }) },
      uCol: { value: SOURCES.map((s) => new THREE.Color(s.color)) },
    },
  }), []);
  const waveGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(RX * 2.4, RZ * 2.4);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const waveMat = useMemo(() => {
    const S = 128;
    const data = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const x = ((i + 0.5) / S - 0.5) * RX * 2.4;
        const z = (0.5 - (j + 0.5) / S) * RZ * 2.4;
        const m = 1 - THREE.MathUtils.smoothstep(brainRadius(x, z), 0.85, 1.05);
        data[(j * S + i) * 4] = m * 255;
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
      blending: THREE.AdditiveBlending,
      uniforms: { ...material.uniforms, uMask: { value: mask } },
    });
  }, [material]);
  const shells = useMemo(() => [shellMaterial("#5a34d0"), shellMaterial("#6a3ad8"), shellMaterial("#4a2ab0")], []);
  const cortex = useMemo(() => foldShell(new THREE.SphereGeometry(1, 84, 60)), []);
  const cerebellum = useMemo(() => foldShell(new THREE.SphereGeometry(1, 48, 32), 1.7), []);
  const dust = useMemo(() => makeDust(), []);
  const dustDot = useMemo(dot, []);
  const rim = useMemo(() => makeRim(), []);
  const rimGlow = useMemo(() => makeRimGlow(), []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    group.current?.scale.setScalar(1 + Math.sin(t * 0.45) * 0.006);
    material.uniforms.uTime.value = t;
    const w = material.uniforms.uWaves;
    w.value += ((waves ? 1 : 0) - w.value) * (1 - Math.exp(-dt * 3));
    for (const s of shells) s.uniforms.uTime.value = t;
  });

  return (
    <group ref={group}>
      <mesh geometry={cortex} material={shells[0]} position={[0, BRAIN_TOP - 3.55, -0.35]} scale={[RX * 1.08, 4.35, RZ * 1.06]} />
      <mesh geometry={cerebellum} material={shells[1]} position={[0.15, BRAIN_TOP - 4.55, -RZ * 0.78]} scale={[3.3, 1.85, 2.35]} />
      <mesh material={shells[2]} position={[0.2, BRAIN_TOP - 5.15, -RZ * 0.28]} rotation={[0.5, 0, 0]}>
        <cylinderGeometry args={[0.7, 1.05, 2.4, 18]} />
      </mesh>
      <mesh geometry={land} material={material} renderOrder={1} />
      <mesh geometry={waveGeo} material={waveMat} position-y={BRAIN_TOP + 0.05} renderOrder={2} raycast={() => null} />
      <points geometry={dust} raycast={() => null}>
        <pointsMaterial map={dustDot} vertexColors size={0.14} sizeAttenuation transparent opacity={0.8} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </points>
      <mesh geometry={rimGlow} raycast={() => null}>
        <meshBasicMaterial color="#6d5ad6" transparent opacity={0.24} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh geometry={rim} raycast={() => null}>
        <meshBasicMaterial color="#9b86ff" transparent opacity={0.78} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
