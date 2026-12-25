import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, MeshReflectorMaterial, Stars, useScroll } from "@react-three/drei";
import { Bloom, EffectComposer, SMAA, Vignette } from "@react-three/postprocessing";
import Lighthouse from "./buildings/Lighthouse";
import Observatory from "./buildings/Observatory";
import RegretRecyclingStation, { type EscalatorDirection, type EscalatorPath } from "./buildings/RegretRecyclingStation";
import CalmPowerStation from "./buildings/CalmPowerStation";
import Saturn from "./buildings/Saturn";
import PurplePlanet from "./buildings/PurplePlanet";
import { SECTIONS, type LiftItem, type Vec3 } from "./sections";
import { ANCHORS, CalmInterior, GLANCE, GLANCE_POSES, MOODS, RoomSchema, requestGlance, resetGlances } from "./Interior";
import { MOOD_GLYPHS, SWITCH_GLYPHS } from "./PanelGlyphs";
import { swayAt } from "./swayState";
import { SoftSparkles } from "./SoftSparkles";
import { setHouseListener } from "./audio/engine";
import { playCue } from "./audio/cues";
import { setMusicMood } from "./audio/music";
import { screenRects } from "./screenRects";

const houseLocal = new THREE.Vector3();
const houseInv = new THREE.Matrix4();

function HouseListener() {
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const room = ANCHORS.room;
    if (!room) return;
    houseInv.copy(room.matrixWorld).invert();
    houseLocal.copy(camera.position).applyMatrix4(houseInv);
    const edge = Math.max(Math.abs(houseLocal.x), Math.abs(houseLocal.z));
    const inside = 1 - THREE.MathUtils.smoothstep(edge, 0.78, 0.98);
    const near = Math.pow(THREE.MathUtils.clamp(1 - (houseLocal.length() - 1.5) / 10, 0, 1), 1.6);
    setHouseListener(near, inside);
  });
  return null;
}

const MOOD_COLORS = MOODS.map((m) => m.key);
const MOOD_NAMES = MOODS.map((m) => m.name);

const TOP = 0.28;
const v = (a: Vec3) => new THREE.Vector3(...a);
const smooth = (t: number) => t * t * (3 - 2 * t);

export const scrollBridge: { el: HTMLElement | null; pages: number } = { el: null, pages: SECTIONS.length };

export function goToSection(id: string) {
  const i = SECTIONS.findIndex((s) => s.id === id);
  const el = scrollBridge.el;
  if (i < 0 || !el) return;
  const max = el.scrollHeight - el.clientHeight;
  el.scrollTo({ top: (max * i) / (SECTIONS.length - 1), behavior: "smooth" });
}

const SIDE_SHIFT: Record<string, [number, number]> = { left: [-0.17, 0], right: [0.17, 0], center: [-0.03, -0.05] };

const DOOR_FRONT = new THREE.Vector3(1.2, 1.1, 6.7);
const ROOM_EYE = new THREE.Vector3(1.2, 1.16, 5.12);
const ROOM_CENTER = new THREE.Vector3(1.2, 1.12, 4.6);
const PANEL_VIEW = new THREE.Vector3(0, 0.06, 0.68);
const ROOM_MIN = new THREE.Vector3(1.2 - 0.64, 0, 4.6 - 0.3);
const ROOM_MAX = new THREE.Vector3(1.2 + 0.64, 0, 4.6 + 0.64);
type Stage = "out" | "approach" | "in" | "leave";

interface RigProps {
  onDeep: (deep: boolean) => void;
  onSection: (i: number) => void;
  inspect: boolean;
  inside: boolean;
  focus: boolean;
  onFocusExit: () => void;
}

function CameraRig({ onSection, inspect, inside, focus, onFocusExit, onDeep }: RigProps) {
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const exitRef = useRef(onFocusExit);
  exitRef.current = onFocusExit;
  const wasFocus = useRef(false);
  const anchorPos = useMemo(() => new THREE.Vector3(), []);
  const stage = useRef<Stage>("out");
  const lookDir = useMemo(() => new THREE.Vector3(), []);
  const lookQuat = useMemo(() => new THREE.Quaternion(), []);
  const focusRel = useMemo(() => new THREE.Vector3(), []);
  const focusLookRel = useMemo(() => new THREE.Vector3(), []);
  const basePos = useMemo(() => new THREE.Vector3(), []);
  const baseQuat = useMemo(() => new THREE.Quaternion(), []);
  const glancePos = useMemo(() => new THREE.Vector3(), []);
  const glanceLook = useMemo(() => new THREE.Vector3(), []);
  const glanceQuat = useMemo(() => new THREE.Quaternion(), []);
  const glanceMat = useMemo(() => new THREE.Matrix4(), []);
  const glancing = useRef(false);
  const ride = useRef({ applied: 0, weight: 0 });
  const lookEuler = useMemo(() => new THREE.Euler(), []);
  const scroll = useScroll();
  const { camera, pointer, size } = useThree();
  const cams = useMemo(() => SECTIONS.map((s) => v(s.camera)), []);
  const targets = useMemo(() => SECTIONS.map((s) => v(s.target)), []);
  const shifts = useMemo(() => SECTIONS.map((s) => SIDE_SHIFT[s.side] ?? [0, 0]), []);
  const look = useRef(v(SECTIONS[0].target));
  const goalPos = useMemo(() => new THREE.Vector3(), []);
  const goalLook = useMemo(() => new THREE.Vector3(), []);
  const offset = useMemo(() => new THREE.Vector3(), []);
  const sph = useMemo(() => new THREE.Spherical(), []);
  const shift = useRef({ x: 0, y: 0 });
  const orbit = useRef({ yaw: 0, pitch: 0, zoom: 1, goalYaw: 0, goalPitch: 0, goalZoom: 1 });
  const walk = useRef({ yaw: 0, pitch: 0, goalYaw: 0, goalPitch: 0, goalPos: ROOM_EYE.clone() });
  const keys = useRef(new Set<string>());
  const last = useRef(-1);
  scrollBridge.el = scroll.el;

  const stepWalk = (forward: number, strafe: number) => {
    const w = walk.current;
    const s = Math.sin(w.goalYaw), c = Math.cos(w.goalYaw);
    w.goalPos.x = THREE.MathUtils.clamp(w.goalPos.x - s * forward + c * strafe, ROOM_MIN.x, ROOM_MAX.x);
    w.goalPos.z = THREE.MathUtils.clamp(w.goalPos.z - c * forward - s * strafe, ROOM_MIN.z, ROOM_MAX.z);
  };

  useEffect(() => {
    const el = scroll.el;
    const o = orbit.current;
    o.goalYaw = 0;
    o.goalPitch = 0;
    o.goalZoom = 1;
    if (!inspect && !inside) {
      o.goalYaw = 0;
      o.goalPitch = 0;
      o.goalZoom = 1;
      el.style.overflowY = "auto";
      el.style.cursor = "";
      return;
    }
    el.style.overflowY = "hidden";
    el.style.cursor = "grab";
    el.style.touchAction = "none";
    const w = walk.current;
    if (inside) {
      w.goalPos.copy(ROOM_EYE);
      w.yaw = w.goalYaw = 0;
      w.pitch = w.goalPitch = 0;
    }
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    let dragged = 0;
    const zoomBy = (amount: number) => {
      if (inside && focusRef.current) {
        if (amount > 0) exitRef.current();
        return;
      }
      if (inside) stepWalk(-amount * 1.6, 0);
      else o.goalZoom = THREE.MathUtils.clamp(o.goalZoom * (1 + amount), 0.35, 1.8);
    };
    const down = (e: PointerEvent) => {
      window.getSelection()?.removeAllRanges();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) pinch = spread();
      dragged = 0;
      el.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const d = spread();
        if (pinch > 0) zoomBy((pinch - d) / 260);
        pinch = d;
        return;
      }
      const lookScale = Math.PI / Math.max(size.height, 400);
      if (inside && focusRef.current) {
        dragged += Math.abs(dx) + Math.abs(dy);
        if (dragged > 14) exitRef.current();
        return;
      }
      if (inside) {
        w.goalYaw += dx * lookScale * 1.1;
        w.goalPitch = THREE.MathUtils.clamp(w.goalPitch + dy * lookScale * 1.1, -1.35, Math.PI / 2);
      } else {
        o.goalYaw -= dx * lookScale * 1.6;
        o.goalPitch = THREE.MathUtils.clamp(o.goalPitch + dy * lookScale * 1.2, -1.1, 1.25);
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (pointers.size === 0) el.style.cursor = "grab";
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(THREE.MathUtils.clamp(e.deltaY / 1000, -0.12, 0.12));
    };
    const key = (e: KeyboardEvent, on: boolean) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        e.preventDefault();
        if (on && focusRef.current) exitRef.current();
        if (on) keys.current.add(code);
        else keys.current.delete(code);
      }
    };
    const kd = (e: KeyboardEvent) => key(e, true);
    const ku = (e: KeyboardEvent) => key(e, false);
    const blur = () => keys.current.clear();
    const noNativeDrag = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      e.preventDefault();
    };
    el.addEventListener("dragstart", noNativeDrag);
    el.addEventListener("selectstart", noNativeDrag);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    return () => {
      el.removeEventListener("dragstart", noNativeDrag);
      el.removeEventListener("selectstart", noNativeDrag);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      el.style.touchAction = "";
      keys.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspect, inside, scroll, size.width, size.height]);

  useEffect(() => {
    const el = scroll.el;
    const sync = () => {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 0) (scroll as unknown as { scroll: { current: number } }).scroll.current = el.scrollTop / max;
    };
    el.addEventListener("scroll", sync, { passive: true });
    return () => el.removeEventListener("scroll", sync);
  }, [scroll]);

  useEffect(() => {
    if (inspect || inside) return;
    const el = scroll.el;
    const n = SECTIONS.length - 1;
    let idle = 0;
    let raf = 0;
    let gliding = false;
    let held = false;
    let last = el.scrollTop;
    let dir = 0;
    const page = () => (el.scrollHeight - el.clientHeight) / n;
    const stop = () => {
      cancelAnimationFrame(raf);
      gliding = false;
    };
    const glide = (to: number) => {
      const from = el.scrollTop;
      const dist = to - from;
      if (Math.abs(dist) < 1) return;
      const dur = Math.min(950, 420 + Math.abs(dist) * 0.6);
      const t0 = performance.now();
      gliding = true;
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur);
        const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        el.scrollTop = from + dist * e;
        if (k < 1) raf = requestAnimationFrame(step);
        else {
          gliding = false;
          last = el.scrollTop;
        }
      };
      raf = requestAnimationFrame(step);
    };
    /** Finish the move the visitor started: past 30% of a screen it carries on to the next section, less springs back. */
    const settle = () => {
      if (held) return;
      const p = page();
      if (p <= 0) return;
      const f = el.scrollTop / p;
      const base = Math.floor(f + 1e-3);
      const frac = f - base;
      if (frac < 0.002) return;
      const target = dir > 0 ? (frac > 0.3 ? base + 1 : base) : dir < 0 ? (frac < 0.7 ? base : base + 1) : Math.round(f);
      glide(THREE.MathUtils.clamp(target, 0, n) * p);
    };
    const schedule = () => {
      clearTimeout(idle);
      idle = window.setTimeout(settle, 320);
    };
    const onScroll = () => {
      if (gliding) return;
      const top = el.scrollTop;
      if (top !== last) dir = Math.sign(top - last);
      last = top;
      schedule();
    };
    const grab = () => {
      held = true;
      stop();
    };
    const release = () => {
      if (!held) return;
      held = false;
      schedule();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("pointerdown", grab);
    el.addEventListener("touchstart", grab, { passive: true });
    window.addEventListener("pointerup", release);
    window.addEventListener("touchend", release);
    window.addEventListener("keydown", stop);
    return () => {
      stop();
      clearTimeout(idle);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", stop);
      el.removeEventListener("pointerdown", grab);
      el.removeEventListener("touchstart", grab);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("touchend", release);
      window.removeEventListener("keydown", stop);
    };
  }, [scroll, inspect, inside]);

  useFrame((state, dt) => {
    const f = scroll.offset * (SECTIONS.length - 1);
    const i = Math.min(SECTIONS.length - 2, Math.floor(f));
    const t = smooth(Math.min(1, f - i));
    goalPos.lerpVectors(cams[i], cams[i + 1], t);
    goalLook.lerpVectors(targets[i], targets[i + 1], t);
    const time = state.clock.elapsedTime;
    const k = 1 - Math.exp(-dt * 3.2);
    const o = orbit.current;
    const ko = 1 - Math.exp(-dt * 8);
    const w = walk.current;
    const held = keys.current;
    if (held.size) {
      const d = Math.min(dt, 0.05);
      const has = (...c: string[]) => c.some((x) => held.has(x));
      const turn = (has("ArrowLeft", "KeyQ") ? 1 : 0) - (has("ArrowRight", "KeyE") ? 1 : 0);
      const fwd = (has("KeyW", "ArrowUp") ? 1 : 0) - (has("KeyS", "ArrowDown") ? 1 : 0);
      const side = (has("KeyD") ? 1 : 0) - (has("KeyA") ? 1 : 0);
      if (inside) {
        w.goalYaw += turn * d * 1.6;
        if (fwd || side) stepWalk(fwd * d * 0.85, side * d * 0.7);
      } else {
        o.goalYaw -= (turn - side) * d * 1.2;
        o.goalZoom = THREE.MathUtils.clamp(o.goalZoom * (1 - fwd * d * 0.9), 0.35, 1.8);
      }
    }
    const kw = 1 - Math.exp(-dt * 14);
    w.yaw += (w.goalYaw - w.yaw) * kw;
    w.pitch += (w.goalPitch - w.pitch) * kw;
    o.yaw += (o.goalYaw - o.yaw) * ko;
    o.pitch += (o.goalPitch - o.pitch) * ko;
    o.zoom += (o.goalZoom - o.zoom) * ko;
    if (inside && (stage.current === "out" || stage.current === "leave")) stage.current = "approach";
    if (!inside && (stage.current === "approach" || stage.current === "in")) {
      if (stage.current === "in") onDeep(false);
      stage.current = "leave";
    }
    const st = stage.current;
    let kk = k;

    if (st === "out") {
      offset.subVectors(goalPos, goalLook);
      sph.setFromVector3(offset);
      sph.theta += o.yaw;
      sph.phi = THREE.MathUtils.clamp(sph.phi - o.pitch, 0.15, 1.5);
      sph.radius *= o.zoom * (inspect ? 0.9 : 1);
      goalPos.copy(goalLook).add(offset.setFromSpherical(sph));
      if (!inspect) {
        goalPos.x += Math.sin(time * 0.18) * 0.18 + pointer.x * 0.35;
        goalPos.y += Math.sin(time * 0.23) * 0.08 + pointer.y * 0.2;
      }
    } else if (st === "in") {
      if (glancing.current) {
        camera.position.copy(basePos);
        camera.quaternion.copy(baseQuat);
      }
      camera.position.y -= ride.current.applied;
      const panel = ANCHORS.panel;
      if (focus && panel) {
        panel.getWorldPosition(anchorPos);
        if (!wasFocus.current) {
          focusRel.subVectors(camera.position, anchorPos);
          focusLookRel.subVectors(look.current, anchorPos);
        }
        focusRel.lerp(PANEL_VIEW, 1 - Math.exp(-dt * 4));
        focusLookRel.multiplyScalar(Math.exp(-dt * 6));
        camera.position.copy(anchorPos).add(focusRel);
        look.current.copy(anchorPos).add(focusLookRel);
        camera.lookAt(look.current);
        wasFocus.current = true;
      } else {
        if (wasFocus.current) {
          wasFocus.current = false;
          lookDir.subVectors(look.current, camera.position).normalize();
          w.yaw = w.goalYaw = Math.atan2(-lookDir.x, -lookDir.z);
          w.pitch = w.goalPitch = Math.asin(THREE.MathUtils.clamp(lookDir.y, -1, 1));
          w.goalPos.set(
            THREE.MathUtils.clamp(camera.position.x, ROOM_MIN.x, ROOM_MAX.x),
            ROOM_EYE.y,
            THREE.MathUtils.clamp(camera.position.z + 0.12, ROOM_MIN.z, ROOM_MAX.z),
          );
        }
        goalPos.copy(w.goalPos);
        const cp = Math.cos(w.pitch);
        lookDir.set(-Math.sin(w.yaw) * cp, Math.sin(w.pitch), -Math.cos(w.yaw) * cp);
        camera.position.lerp(goalPos, 1 - Math.exp(-dt * 7));
        lookQuat.setFromEuler(lookEuler.set(w.pitch, w.yaw, 0, "YXZ"));
        camera.quaternion.slerp(lookQuat, 1 - Math.exp(-dt * 22));
        look.current.copy(camera.position).add(lookDir);
      }
      const rd = ride.current;
      rd.weight += ((focus ? 0 : 1) - rd.weight) * (1 - Math.exp(-dt * 4));
      rd.applied = swayAt(time) * rd.weight;
      camera.position.y += rd.applied;
      basePos.copy(camera.position);
      baseQuat.copy(camera.quaternion);
      const g = GLANCE.kind ? GLANCE_POSES[GLANCE.kind] : null;
      const gt = performance.now() / 1000 - GLANCE.start;
      const room = ANCHORS.room;
      if (g && room && gt < GLANCE.duration) {
        const up = THREE.MathUtils.smoothstep(gt, 0, 0.6);
        const down = 1 - THREE.MathUtils.smoothstep(gt, GLANCE.duration - 0.75, GLANCE.duration);
        const wgt = Math.min(up, down);
        glancePos.set(...g.pos).applyMatrix4(room.matrixWorld);
        glanceLook.set(...g.look).applyMatrix4(room.matrixWorld);
        glanceMat.lookAt(glancePos, glanceLook, camera.up);
        glanceQuat.setFromRotationMatrix(glanceMat);
        camera.position.lerpVectors(basePos, glancePos, wgt);
        camera.quaternion.slerpQuaternions(baseQuat, glanceQuat, wgt);
        glancing.current = true;
      } else {
        if (GLANCE.kind && gt >= GLANCE.duration) GLANCE.kind = null;
        glancing.current = false;
      }
      kk = -1;
    } else {
      ride.current.applied = 0;
      ride.current.weight = 0;
      goalPos.copy(DOOR_FRONT);
      goalLook.copy(ROOM_CENTER);
      kk = 1 - Math.exp(-dt * 2.6);
      if (camera.position.distanceTo(DOOR_FRONT) < 0.3) {
        stage.current = st === "approach" ? "in" : "out";
        if (st === "approach") onDeep(true);
      }
    }
    if (kk >= 0) {
      camera.position.lerp(goalPos, kk);
      look.current.lerp(goalLook, kk);
      camera.lookAt(look.current);
    }
    const cam = camera as THREE.PerspectiveCamera;
    const near = st === "out" ? 0.1 : 0.02;
    if (cam.near !== near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    const fov = st === "in" ? (focus ? 46 : 68) : 42;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 3));
      cam.updateProjectionMatrix();
    }

    const free = inspect || st !== "out" || size.width < 760;
    const wantX = free ? 0 : THREE.MathUtils.lerp(shifts[i][0], shifts[i + 1][0], t);
    const wantY = inspect || st !== "out" ? 0 : THREE.MathUtils.lerp(shifts[i][1], shifts[i + 1][1], t);
    shift.current.x += (wantX - shift.current.x) * k;
    shift.current.y += (wantY - shift.current.y) * k;
    cam.setViewOffset(size.width, size.height, shift.current.x * size.width, shift.current.y * size.height, size.width, size.height);
    const nearest = Math.round(f);
    if (nearest !== last.current) {
      last.current = nearest;
      onSection(nearest);
    }
  });
  return null;
}

function Islet({ position, radius, rim = "#7c5cff" }: { position: [number, number]; radius: number; rim?: string }) {
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(radius, radius * 0.55, 1.6, 48, 3);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const a = Math.atan2(z, x);
      const wob = 1 + 0.06 * Math.sin(a * 5 + radius) + 0.04 * Math.sin(a * 11);
      p.setX(i, x * wob);
      p.setZ(i, z * wob);
      if (y < 0) p.setY(i, y - Math.abs(Math.sin(a * 3)) * 0.4);
    }
    g.computeVertexNormals();
    return g;
  }, [radius]);
  return (
    <group position={[position[0], TOP - 0.8, position[1]]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#1b1238" roughness={0.9} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.81, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[radius * 0.98, 48]} />
        <meshStandardMaterial color="#2a1d52" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.8, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[radius * 1.0, 0.035, 8, 96]} />
        <meshStandardMaterial color={rim} emissive={rim} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Path({ from, to, color = "#a78bfa" }: { from: Vec3; to: Vec3; color?: string }) {
  const geo = useMemo(() => {
    const a = v(from), b = v(to);
    const mid = a.clone().lerp(b, 0.5);
    mid.y += 0.05;
    mid.x += (b.z - a.z) * 0.12;
    mid.z -= (b.x - a.x) * 0.12;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, b]), 48, 0.03, 6, false);
  }, [from, to]);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.emissiveIntensity = 1.4 + Math.sin(clock.elapsedTime * 2) * 0.6;
  });
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial ref={mat} color={color} emissive={color} emissiveIntensity={1.6} toneMapped={false} />
    </mesh>
  );
}

const LIFT_COLOR: Record<EscalatorDirection, string> = { up: "#4ade80", down: "#fb923c" };

const HORIZON = "#130a30";
const ZENITH = "#040209";

function SkyDome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          horizon: { value: new THREE.Color(HORIZON) },
          zenith: { value: new THREE.Color(ZENITH) },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 horizon;
          uniform vec3 zenith;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            float t = pow(smoothstep(0.0, 0.6, h), 0.7);
            gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  return (
    <mesh material={material} renderOrder={-10}>
      <sphereGeometry args={[150, 48, 24]} />
    </mesh>
  );
}

const TICKER_H = 0.11;
const TICKER_PX = 128;

function useNeonText(text: string, color: string) {
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    let alive = true;
    const font = `700 ${Math.round(TICKER_PX * 0.56)}px Unbounded, Manrope, sans-serif`;
    const draw = () => {
      if (!alive) return;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      ctx.font = font;
      ctx.letterSpacing = "3px";
      const width = Math.min(8192, Math.ceil(ctx.measureText(text).width) + 40);
      canvas.width = width;
      canvas.height = TICKER_PX;
      ctx.font = font;
      ctx.letterSpacing = "3px";
      ctx.textBaseline = "middle";
      const hsl = { h: 0, s: 0, l: 0 };
      new THREE.Color(color).getHSL(hsl);
      const deep = `hsl(${hsl.h * 360}, 100%, 50%)`;
      const core = `hsl(${hsl.h * 360}, 100%, 66%)`;
      ctx.shadowColor = deep;
      ctx.fillStyle = deep;
      ctx.shadowBlur = 22;
      ctx.fillText(text, 20, TICKER_PX / 2);
      ctx.shadowBlur = 8;
      ctx.fillText(text, 20, TICKER_PX / 2);
      ctx.shadowBlur = 0;
      ctx.fillStyle = core;
      ctx.fillText(text, 20, TICKER_PX / 2);
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      setTexture((old) => {
        old?.dispose();
        return t;
      });
    };
    document.fonts.load(font).then(draw, draw);
    return () => {
      alive = false;
    };
  }, [text, color]);
  return texture;
}

function NeonTicker({ path, items }: { path: EscalatorPath; items: LiftItem[] }) {
  const color = LIFT_COLOR[path.direction];
  const text = useMemo(() => items.map((i) => i.title).join("   ·   ") + "   ·   ", [items]);
  const texture = useNeonText(text, color);
  const [fx, fy, fz] = path.from;
  const [tx, ty] = path.to;
  const length = Math.hypot(tx - fx, ty - fy);
  const angle = Math.atan2(ty - fy, tx - fx);
  const travel = (path.stepsPerSecond * length) / (path.stepCount - 1);

  useFrame((_, dt) => {
    if (!texture) return;
    const img = texture.image as HTMLCanvasElement;
    const worldLen = (TICKER_H * img.width) / img.height;
    texture.repeat.x = length / worldLen;
    texture.offset.x -= ((travel * Math.min(dt, 0.05)) / worldLen) * (path.direction === "up" ? 1 : -1);
  });

  if (!texture) return null;
  return (
    <group position={[(fx + tx) / 2, (fy + ty) / 2 - 0.05, fz + 0.135]} rotation-z={angle}>
      <mesh position-z={-0.003} renderOrder={12}>
        <planeGeometry args={[length, TICKER_H * 1.15]} />
        <meshBasicMaterial color="#05020d" transparent opacity={0.78} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh renderOrder={13}>
        <planeGeometry args={[length, TICKER_H]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} color={[1.6, 1.6, 1.6]} />
      </mesh>
    </group>
  );
}

function useWaterMaps() {
  return useMemo(() => {
    const N = 256;
    const waves = [
      [3, 1, 0.5, 0.0], [1, 4, 0.36, 1.3], [5, -2, 0.26, 2.1], [-3, 6, 0.18, 0.7],
      [6, 3, 0.12, 4.0], [2, -7, 0.08, 5.2],
    ];
    const h = new Float32Array(N * N);
    let min = Infinity, max = -Infinity;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let s = 0;
        for (const [fx, fy, amp, ph] of waves) s += amp * Math.sin((2 * Math.PI * (fx * x + fy * y)) / N + ph);
        h[y * N + x] = s;
        if (s < min) min = s;
        if (s > max) max = s;
      }
    }
    const normal = new Uint8Array(N * N * 4);
    const height = new Uint8Array(N * N * 4);
    const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * 6;
        const dy = (at(x, y + 1) - at(x, y - 1)) * 6;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * N + x) * 4;
        normal[i] = ((-dx / len) * 0.5 + 0.5) * 255;
        normal[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
        normal[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
        normal[i + 3] = 255;
        const g = ((h[y * N + x] - min) / (max - min)) * 255;
        height[i] = height[i + 1] = height[i + 2] = g;
        height[i + 3] = 255;
      }
    }
    const make = (data: Uint8Array) => {
      const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(22, 22);
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      return t;
    };
    return { normalMap: make(normal), heightMap: make(height) };
  }, []);
}

function Ocean({ cheap }: { cheap: boolean }) {
  const { normalMap, heightMap } = useWaterMaps();
  const normalScale = useMemo(() => new THREE.Vector2(0.28, 0.28), []);
  useFrame((_, dt) => {
    normalMap.offset.x += dt * 0.012;
    normalMap.offset.y += dt * 0.007;
    heightMap.offset.x -= dt * 0.009;
    heightMap.offset.y += dt * 0.011;
  });
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} visible={cheap}>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#1b1146" metalness={0.6} roughness={0.3} normalMap={normalMap} normalScale={normalScale} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} visible={!cheap}>
        <planeGeometry args={[220, 220]} />
        <MeshReflectorMaterial
          blur={[300, 90]}
          resolution={512}
          mixBlur={0.8}
          mixStrength={7}
          mixContrast={1.2}
          roughness={0.34}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#150d3a"
          metalness={0.7}
          mirror={1}
          normalMap={normalMap}
          normalScale={normalScale}
          distortionMap={heightMap}
          distortion={0.35}
        />
      </mesh>
    </>
  );
}

function ShoreRipples({ at, radius, color }: { at: [number, number]; radius: number; color: string }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const offset = useMemo(() => Math.random(), []);
  useFrame(({ clock }) => {
    rings.current.forEach((m, i) => {
      if (!m) return;
      const t = (clock.elapsedTime * 0.16 + offset + i / 3) % 1;
      const s = 1 + t * 0.7;
      m.scale.set(s, s, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.42 * (1 - t);
    });
  });
  return (
    <group position={[at[0], 0.02, at[1]]} rotation-x={-Math.PI / 2}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { rings.current[i] = m; }}>
          <ringGeometry args={[radius * 1.06, radius * 1.1, 96]} />
          <meshBasicMaterial color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Place({ id, label, active, children, at, hideLabel = false, visible = true }: { id: string; label: string; active: boolean; children: ReactNode; at: Vec3; hideLabel?: boolean; visible?: boolean }) {
  const [hover, setHover] = useState(false);
  return (
    <group
      visible={visible}
      onClick={(e) => { e.stopPropagation(); if (!hideLabel && e.delta < 6) goToSection(id); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); if (!hideLabel) document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
    >
      {children}
      {(hover || active) && !hideLabel && (
        <Html position={at} center distanceFactor={10} zIndexRange={[10, 0]}>
          <div className={`place-label${active ? " is-active" : ""}`}>{label}</div>
        </Html>
      )}
    </group>
  );
}

const ISLETS: { at: [number, number]; radius: number; rim: string }[] = [
  { at: [-5.2, 1], radius: 2.1, rim: "#38bdf8" },
  { at: [0, -4.5], radius: 2.6, rim: "#a78bfa" },
  { at: [5.4, 0.4], radius: 2.3, rim: "#4ade80" },
  { at: [1.2, 4.6], radius: 2.7, rim: "#f472b6" },
];

const LIFT = SECTIONS.find((s) => s.lift)?.lift;

interface WorldProps {
  onSection: (i: number) => void;
  active: string;
  lift: EscalatorDirection;
  onLift: (d: EscalatorDirection) => void;
  inspect: boolean;
  inside: boolean;
  mood: number;
  onMood: (i: number) => void;
  focus: boolean;
  onFocus: (on: boolean) => void;
  onEnter: () => void;
  switches: boolean[];
  onSwitch: (i: number) => void;
}

const SWITCH_LABELS = ["Неон", "Лента", "Качка", "Музыка"];

function SceneLights({ inside }: { inside: boolean }) {
  const ambient = useRef<THREE.AmbientLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const pink = useRef<THREE.PointLight>(null);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 2.5);
    const ease = (l: THREE.Light | null, out: number, inn: number) => {
      if (l) l.intensity += ((inside ? inn : out) - l.intensity) * k;
    };
    ease(ambient.current, 0.35, 0.05);
    ease(hemi.current, 0.55, 0.1);
    ease(sun.current, 0.9, 0.45);
    ease(pink.current, 18, 4);
  });
  return (
    <>
      <ambientLight ref={ambient} intensity={0.35} />
      <hemisphereLight ref={hemi} args={["#8f7cff", "#0b0620", 0.55]} />
      <directionalLight ref={sun} position={[-12, 18, 8]} intensity={0.9} color="#cdbbff" />
      <pointLight ref={pink} position={[0, 6, 4]} intensity={18} distance={30} color="#ff9ad5" />
    </>
  );
}

const probeCorner = new THREE.Vector3();

/** Publishes the on-screen box of its children to `screenRects`. */
function ScreenProbe({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const box = useMemo(() => new THREE.Box3(), []);
  const age = useRef(0);
  useEffect(() => () => { screenRects.delete(id); }, [id]);
  useFrame(({ camera, size }) => {
    const g = ref.current;
    if (!g) return;
    // Models may load late, so the box is refreshed now and then rather than once.
    if (age.current-- <= 0 || box.isEmpty()) {
      box.setFromObject(g);
      age.current = 120;
    }
    if (box.isEmpty()) return;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (let i = 0; i < 8; i++) {
      probeCorner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      if (probeCorner.z > 1) { screenRects.delete(id); return; }
      const x = size.left + ((probeCorner.x + 1) / 2) * size.width;
      const y = size.top + ((1 - probeCorner.y) / 2) * size.height;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    screenRects.set(id, { l, t, r, b });
  });
  return <group ref={ref}>{children}</group>;
}

function DevProbe() {
  const state = useThree();
  useEffect(() => {
    (window as unknown as { __r3f?: unknown }).__r3f = state;
  }, [state]);
  return null;
}

export default function World({ onSection, active, lift, onLift, inspect, inside, mood, onMood, focus, onFocus, onEnter, switches, onSwitch }: WorldProps) {
  const [deep, setDeep] = useState(false);
  const wasInside = useRef(inside);
  useEffect(() => {
    if (!inside) resetGlances();
    if (wasInside.current !== inside) playCue(inside ? "door.enter" : "door.exit", { mood: Math.max(0, mood) });
    wasInside.current = inside;
  }, [inside]);
  useEffect(() => setMusicMood(mood), [mood]);
  return (
    <>
      {import.meta.env.DEV && <DevProbe />}
      <color attach="background" args={[ZENITH]} />
      <fog attach="fog" args={[HORIZON, 16, 62]} />
      <SkyDome />
      <SceneLights inside={inside} />
      <pointLight position={[-4, 3.5, -16]} intensity={30} distance={45} decay={1.6} color="#9fd8ff" />
      <pointLight position={[12, 2.5, -8]} intensity={30} distance={30} decay={1.6} color="#c4a5ff" />

      <Stars radius={90} depth={40} count={5000} factor={4} saturation={0.6} fade speed={0.6} />
      <SoftSparkles count={140} scale={[26, 5, 26]} position={[0, 2.5, 0]} size={2.4} speed={0.35} color="#d8c4ff" />

      <group>
        <ScreenProbe id="saturn">
          <Saturn position={[-13, 5, -26]} scale={5.5} />
        </ScreenProbe>
        <PurplePlanet position={[15, 4.2, -22]} scale={3} rotationSpeed={0.05} />
      </group>

      <Ocean cheap={deep} />
      <SoftSparkles count={90} scale={[34, 0.25, 34]} position={[0, 0.08, 0]} size={1.6} speed={0.25} opacity={0.7} color="#bfe9ff" />

      {ISLETS.map((it) => (
        <group key={it.rim}>
          <Islet position={it.at} radius={it.radius} rim={it.rim} />
          <ShoreRipples at={it.at} radius={it.radius} color={it.rim} />
        </group>
      ))}

      <group>
        <Path from={[-3.4, 0.04, 0.2]} to={[-1.6, 0.04, -3.2]} color="#7dd3fc" />
        <Path from={[1.9, 0.04, -3.1]} to={[4.2, 0.04, -1.4]} color="#86efac" />
        <Path from={[4.6, 0.04, 2.4]} to={[3.2, 0.04, 3.6]} color="#f9a8d4" />
        <Path from={[-0.9, 0.04, 3.4]} to={[-3.9, 0.04, 2.4]} color="#c4b5fd" />
      </group>

      <Place id="about" label="Маяк · обо мне" active={active === "about"} at={[-5.2, 4.4, 1]}>
        <ScreenProbe id="lighthouse">
          <Lighthouse position={[-5.2, TOP + 1.25, 1]} />
        </ScreenProbe>
      </Place>
      <Place id="projects" label="Обсерватория · проекты" active={active === "projects"} at={[0, 5.2, -4.5]}>
        <Observatory position={[0, TOP + 1.1, -4.5]} />
      </Place>
      <Place id="now" label="Станция · в работе" active={active === "now"} at={[5.4, 3.2, 0.4]}>
        <RegretRecyclingStation
          position={[5.4, TOP + 0.6, 0.4]}
          direction={lift}
          onEscalatorChange={onLift}
          renderRiders={(path) => LIFT && <NeonTicker path={path} items={LIFT[path.direction].items} />}
        />
      </Place>
      <Place id="contact" label="Остров спокойствия · связь" active={active === "contact"} at={[1.2, 3, 4.6]} hideLabel={inside}>
        <CalmPowerStation
          position={[1.2, TOP + 0.75, 4.6]}
          mood={mood}
          buttonColors={MOOD_COLORS}
          buttonLabels={MOOD_NAMES}
          buttonGlyphs={MOOD_GLYPHS}
          switchGlyphs={SWITCH_GLYPHS}
          onPanelButton={(i) => {
            if (!inside) return;
            const next = i === mood ? -1 : i;
            playCue("panel.button", { mood: next });
            onMood(next);
            requestGlance("light");
          }}
          onPanelFocus={inside ? () => onFocus(!focus) : undefined}
          panelZoomed={focus}
          seeThrough={deep}
          panelScreen={<RoomSchema mood={mood} neon={switches[0]} strip={switches[1]} />}
          switches={switches}
          switchLabels={SWITCH_LABELS}
          onSwitch={(i) => {
            if (!inside) return;
            playCue("panel.lever", { on: !switches[i] });
            onSwitch(i);
            const variant = switches[i] ? "off" : "on";
            if (i === 0) requestGlance("neon", variant, variant === "on" ? 3.1 : 2.1);
            if (i === 1) requestGlance("strip", variant, variant === "on" ? 2.4 : 2.1);
            if (i === 2) requestGlance("sway", variant, variant === "on" ? 3.8 : 2.7);
          }}
          sway={switches[2]}
          interior={
            <CalmInterior
              mood={mood}
              lit={inside}
              neon={switches[0]}
              strip={switches[1]}
              onEnter={active === "contact" && !inside ? onEnter : undefined}
            />
          }
        />
      </Place>

      <HouseListener />
      <CameraRig onSection={onSection} inspect={inspect} inside={inside} focus={focus} onFocusExit={() => onFocus(false)} onDeep={setDeep} />

      <EffectComposer multisampling={0}>
        <SMAA />
        <Bloom mipmapBlur intensity={1.15} luminanceThreshold={0.55} luminanceSmoothing={0.25} radius={0.75} />
        <Vignette offset={0.22} darkness={0.78} />
      </EffectComposer>
    </>
  );
}
