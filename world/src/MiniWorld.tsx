import { useMemo, useRef, useState } from "react";
import { DrawPad } from "./DrawPad";
import { useShownLevel } from "./wake";
import { NoteGlow } from "./NoteGlow";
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

function NotePad() {
  const [lit, setLit] = useState(false);
  const asleep = useShownLevel() === 0;
  const struck = useRef(-10);
  const hit = (e: { stopPropagation: () => void }) => {
    if (isArrange()) return;
    e.stopPropagation();
    activateWake("note");
    setLit(true);
    struck.current = performance.now() / 1000;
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
        <NoteGlow hit={struck} />
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.3, 28]} />
          <meshStandardMaterial color="#160b2c" roughness={0.7} />
        </mesh>
        {asleep && <>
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
        </>}
        <mesh position={[0, 0.7, 0]} scale={[1, 1.5, 1]}>
          <sphereGeometry args={[0.55, 12, 12]} />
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
      <DrawPad />
      <NotePad />
    </group>
  );
}
