import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import { Bloom, EffectComposer, SMAA, Vignette } from "@react-three/postprocessing";
import Lighthouse from "./buildings/Lighthouse";
import Observatory from "./buildings/Observatory";
import RegretRecyclingStation from "./buildings/RegretRecyclingStation";
import CalmPowerStation from "./buildings/CalmPowerStation";
import DataCore from "./buildings/DataCore";
import SkillsLibrary from "./buildings/SkillsLibrary";
import PrototypingLab from "./buildings/PrototypingLab";
import Saturn from "./buildings/Saturn";
import { BrainLandscape, BRAIN_TOP, WATER_Y } from "./BrainLandscape";
import { GlowLandscape } from "./GlowLandscape";
import { getPose, type LayoutId } from "./layout";
import { forceWake, WAKE } from "./wake";
import { Wakeable, WakeDriver } from "./wakeLight";
import "./styles.css";

forceWake(true);
Object.assign(WAKE, { light: 1, links: 1, glow: 1, color: 1 });

function At({ id, children }: { id: LayoutId; children: ReactNode }) {
  const p = getPose(id);
  const sky = id === "saturn";
  return (
    <group position={[p.x, sky ? p.y : BRAIN_TOP, p.z]} rotation-y={p.yaw} scale={sky ? 1 : p.scale}>
      <Wakeable id={id}>{children}</Wakeable>
    </group>
  );
}

function Meter({ onRead }: { onRead: (fps: number, calls: number) => void }) {
  const gl = useThree((s) => s.gl);
  const acc = useRef({ t: 0, n: 0, calls: 0 });
  useEffect(() => {
    gl.info.autoReset = false;
    return () => { gl.info.autoReset = true; };
  }, [gl]);
  useFrame((_, dt) => {
    const a = acc.current;
    a.calls = gl.info.render.calls;
    gl.info.reset();
    a.t += dt;
    a.n++;
    if (a.t > 1) {
      onRead(Math.round(a.n / a.t), a.calls);
      a.t = 0;
      a.n = 0;
    }
  }, -1);
  return null;
}

function Lab() {
  const [glow, setGlow] = useState(true);
  const [waves, setWaves] = useState(true);
  const [houses, setHouses] = useState(true);
  const [stat, setStat] = useState({ fps: 0, calls: 0 });
  const read = useRef((fps: number, calls: number) => setStat({ fps, calls })).current;
  return (
    <>
      <Canvas dpr={[1, 1.25]} camera={{ position: [0, 13, 22], fov: 42, near: 0.1, far: 200 }} gl={{ antialias: false }}>
        <WakeDriver />
        <color attach="background" args={["#040209"]} />
        <fog attach="fog" args={["#130a30", 22, 78]} />
        <ambientLight intensity={0.35} />
        <hemisphereLight args={["#8f7cff", "#0b0620", 0.55]} />
        <directionalLight position={[-12, 18, 8]} intensity={0.9} color="#cdbbff" />
        <directionalLight position={[0.5, 13, -12]} intensity={1.35} color="#efe6ff" />
        <pointLight position={[0, 6, 4]} intensity={18} distance={30} color="#ff9ad5" />
        <Stars radius={90} depth={40} count={3000} factor={4} saturation={0.6} fade speed={0.6} />
        <mesh rotation-x={-Math.PI / 2} position-y={glow ? WATER_Y : 0}>
          <planeGeometry args={[220, 220]} />
          <meshStandardMaterial color="#1b1146" metalness={0.6} roughness={0.3} />
        </mesh>
        {glow ? <GlowLandscape waves={waves} /> : <BrainLandscape rich />}
        <At id="saturn"><Saturn position={[0, 0, 0]} scale={getPose("saturn").scale} tone="lilac" /></At>
        {houses && (
          <>
            <At id="lighthouse"><Lighthouse position={[0, 1.25, 0]} /></At>
            <At id="observatory"><Observatory position={[0, 1.1, 0]} /></At>
            <At id="station"><RegretRecyclingStation position={[0, 0.6, 0]} /></At>
            <At id="core"><DataCore position={[0, 0.58, 0]} /></At>
            <At id="library"><SkillsLibrary position={[0, 0.85, 0]} /></At>
            <At id="lab"><PrototypingLab position={[0, 0.75, 0]} /></At>
            <At id="calm"><CalmPowerStation position={[0, 0.75, 0]} /></At>
          </>
        )}
        <OrbitControls target={[0, BRAIN_TOP, 1]} enableDamping minDistance={6} maxDistance={45} maxPolarAngle={1.5} />
        <Meter onRead={read} />
        <EffectComposer multisampling={0}>
          <SMAA />
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.68} luminanceSmoothing={0.2} radius={0.48} />
          <Vignette offset={0.22} darkness={0.78} />
        </EffectComposer>
      </Canvas>
      <div className="lab-panel">
        <b>Ландшафт острова</b>
        <div className="wake-presets lab-tabs">
          <button type="button" className={glow ? "" : "is-on"} onClick={() => setGlow(false)}>Сейчас</button>
          <button type="button" className={glow ? "is-on" : ""} onClick={() => setGlow(true)}>Новый</button>
        </div>
        <label><input type="checkbox" checked={waves} disabled={!glow} onChange={(e) => setWaves(e.target.checked)} /> Волны, которые встречаются</label>
        <label><input type="checkbox" checked={houses} onChange={(e) => setHouses(e.target.checked)} /> Здания</label>
        <small>{stat.fps} кадров/с · {stat.calls} отрисовок</small>
        <small>Тяните мышью, чтобы повернуть, колесом — приблизить.</small>
        <a href="./">Вернуться на остров</a>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Lab />);
