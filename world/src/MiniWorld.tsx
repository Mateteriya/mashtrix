import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Movable } from "./Arrange";
import { activateWake } from "./wakeLight";
import { isArrange } from "./layout";
import { pulseAllLinks } from "./links";
import { playCue } from "./audio/cues";
import { currentMood } from "./audio/music";

const used = { frame: false, note: false };

function mark(kind: keyof typeof used) {
  used[kind] = true;
  if (kind === "note") pulseAllLinks();
}

function FramePad() {
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#14082c";
      ctx.fillRect(0, 0, 320, 200);
      ctx.strokeStyle = "#ff2f9a";
      ctx.lineWidth = 7;
      ctx.strokeRect(10, 10, 300, 180);
      ctx.strokeStyle = "#00e7ff";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(48, 132);
      ctx.quadraticCurveTo(110, 48, 168, 118);
      ctx.quadraticCurveTo(214, 168, 268, 78);
      ctx.stroke();
    }
    return c;
  }, []);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);
  const drawing = useRef(false);
  const ink = useRef(0);

  const paint = (e: { uv?: THREE.Vector2 }) => {
    if (!e.uv) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const x = e.uv.x * canvas.width;
    const y2 = (1 - e.uv.y) * canvas.height;
    if (!drawing.current) {
      drawing.current = true;
      ink.current = 0;
      ctx.strokeStyle = "#f0c27a";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x, y2);
    } else {
      ctx.lineTo(x, y2);
      ctx.stroke();
      ink.current += 1;
    }
    texture.needsUpdate = true;
  };

  return (
    <Movable id="plate" lift={0.02}>
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.08, 1.1]} />
        <meshStandardMaterial color="#1a0c34" emissive="#3b1dff" emissiveIntensity={0.35} metalness={0.12} roughness={0.42} />
      </mesh>
      {([[-0.78, 0, 0.06, 0.96], [0.78, 0, 0.06, 0.96], [0, -0.48, 1.62, 0.06], [0, 0.48, 1.62, 0.06]] as const).map(([x, z, w, d]) => (
        <mesh key={`${x}:${z}`} position={[x, 0.09, z]}>
          <boxGeometry args={[w, 0.025, d]} />
          <meshBasicMaterial color="#ff2f9a" toneMapped />
        </mesh>
      ))}
      <mesh
        position={[0, 0.085, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={(e) => {
          if (isArrange()) return;
          e.stopPropagation();
          paint(e);
        }}
        onPointerMove={(e) => { if (drawing.current) paint(e); }}
        onPointerUp={() => {
          if (!drawing.current) return;
          drawing.current = false;
          if (ink.current > 3) {
            playCue("panel.button");
            mark("frame");
          }
        }}
        onPointerOver={() => { if (!isArrange()) document.body.style.cursor = "crosshair"; }}
        onPointerOut={() => { if (!drawing.current && !isArrange()) document.body.style.cursor = ""; }}
      >
        <planeGeometry args={[1.5, 0.92]} />
        <meshStandardMaterial map={texture} roughness={0.7} metalness={0.04} emissive="#3a2068" emissiveIntensity={0.25} />
      </mesh>
    </Movable>
  );
}

function NotePad() {
  const [lit, setLit] = useState(false);
  const hit = (e: { stopPropagation: () => void }) => {
    if (isArrange()) return;
    e.stopPropagation();
    activateWake("note");
    setLit(true);
    playCue("note.bells", { mood: currentMood() });
    mark("note");
  };
  const color = lit ? "#ff2f9a" : "#ff4ec8";
  const glow = lit ? 1.15 : 0.72;
  return (
    <Movable id="note" lift={0.02}>
      <group
        onClick={hit}
        onPointerOver={() => { if (!isArrange()) document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { if (!isArrange()) document.body.style.cursor = ""; }}
      >
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.3, 28]} />
          <meshStandardMaterial color="#160b2c" roughness={0.7} />
        </mesh>
        <mesh position={[-0.06, 0.22, 0.02]} rotation={[0.15, 0, -0.4]}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} toneMapped />
        </mesh>
        <mesh position={[0.03, 0.42, 0.02]}>
          <cylinderGeometry args={[0.02, 0.02, 0.4, 8]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} toneMapped />
        </mesh>
        <mesh position={[0.12, 0.56, 0.02]} rotation={[0, 0, -0.5]}>
          <boxGeometry args={[0.18, 0.04, 0.02]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} toneMapped />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <sphereGeometry args={[0.38, 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    </Movable>
  );
}

export function MiniWorld() {
  useMemo(() => {
    used.frame = false;
    used.note = false;
  }, []);
  return (
    <group>
      <FramePad />
      <NotePad />
    </group>
  );
}
