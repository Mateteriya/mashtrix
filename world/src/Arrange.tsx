import { useEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { BRAIN_TOP } from "./BrainLandscape";
import { activateWake, Wakeable } from "./wakeLight";
import { nextStep } from "./wake";
import { scenePose } from "./vista";
import {
  commitLayout,
  getPose,
  getSelected,
  GROUND_IDS,
  isArrange,
  movePose,
  selectLayout,
  useLayoutVersion,
  type LayoutId,
} from "./layout";

const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const ndc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

export function Movable({ id, lift = 0, children }: { id: LayoutId; lift?: number; children: ReactNode }) {
  useLayoutVersion();
  const group = useRef<THREE.Group>(null);
  const ground = GROUND_IDS.has(id);
  const drag = useRef<{ x: number; z: number; hx: number; hz: number; yaw: number; rotate: boolean; pointer: number } | null>(null);
  const { camera, gl } = useThree();

  const place = () => {
    const pose = id === "calm" ? getPose(id) : scenePose(id);
    const node = group.current;
    if (!node) return;
    // Every ground object gets its own flat pad, so it always stands at the pad height.
    const y = ground ? BRAIN_TOP : pose.y;
    node.position.set(pose.x, y + (ground ? lift : 0), pose.z);
    node.rotation.y = pose.yaw;
    node.scale.setScalar(ground ? pose.scale : 1);
  };

  useFrame(place);
  useEffect(place, []);

  const pointAt = (clientX: number, clientY: number, y: number) => {
    const rect = gl.domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    plane.constant = -y;
    return raycaster.ray.intersectPlane(plane, hit);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const state = drag.current;
      if (!state || e.pointerId !== state.pointer) return;
      if (state.rotate || e.shiftKey) {
        movePose(id, { yaw: state.yaw + (e.clientX - state.hx) * 0.012 });
        return;
      }
      const p = pointAt(e.clientX, e.clientY, ground ? BRAIN_TOP : getPose(id).y);
      if (!p) return;
      movePose(id, { x: state.x + (p.x - state.hx), z: state.z + (p.z - state.hz) });
    };
    const up = (e: PointerEvent) => {
      const state = drag.current;
      if (!state || e.pointerId !== state.pointer) return;
      drag.current = null;
      document.body.style.cursor = isArrange() ? "grab" : "";
      commitLayout();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [camera, gl, ground, id]);

  const down = (e: ThreeEvent<PointerEvent>) => {
    if (!isArrange()) return;
    const target = e.nativeEvent.target;
    if (target instanceof Element && target.closest("[data-overlay], .star-body")) return;
    e.stopPropagation();
    const pose = getPose(id);
    const rotate = e.shiftKey;
    const p = rotate ? null : pointAt(e.clientX, e.clientY, ground ? BRAIN_TOP : pose.y);
    if (!rotate && !p) return;
    if (getSelected() !== id) selectLayout(id);
    gl.domElement.setPointerCapture(e.pointerId);
    drag.current = {
      x: pose.x,
      z: pose.z,
      hx: rotate ? e.clientX : p!.x,
      hz: rotate ? e.clientY : p!.z,
      yaw: pose.yaw,
      rotate,
      pointer: e.pointerId,
    };
    document.body.style.cursor = "grabbing";
  };

  return (
    <group
      ref={group}
      onPointerDown={down}
      onClick={(e) => {
        if (e.delta < 6 && nextStep()?.id === id && activateWake(id)) e.stopPropagation();
      }}
      onPointerOut={() => {
        if (id === "saturn" && !isArrange()) document.body.style.cursor = "";
      }}
      onPointerOver={(e) => {
        if (!isArrange()) {
          if (nextStep()?.id === id) document.body.style.cursor = "pointer";
          return;
        }
        e.stopPropagation();
        if (!drag.current) document.body.style.cursor = "grab";
      }}
    >
      {isArrange() && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[ground ? 1.15 : 0.7, ground ? 1.28 : 0.82, 48]} />
          <meshBasicMaterial color="#ffe2a8" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      <Wakeable id={id}>{children}</Wakeable>
    </group>
  );
}
