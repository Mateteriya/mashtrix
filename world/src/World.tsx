import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, MeshReflectorMaterial, Stars, useScroll } from "@react-three/drei";
import { Bloom, EffectComposer, SMAA, Vignette } from "@react-three/postprocessing";
import type { BloomEffect } from "postprocessing";
import Lighthouse from "./buildings/Lighthouse";
import Observatory from "./buildings/Observatory";
import RegretRecyclingStation, { type EscalatorDirection, type EscalatorPath } from "./buildings/RegretRecyclingStation";
import CalmPowerStation from "./buildings/CalmPowerStation";
import Saturn from "./buildings/Saturn";
import PurplePlanet from "./buildings/PurplePlanet";
import DataCore from "./buildings/DataCore";
import SkillsLibrary from "./buildings/SkillsLibrary";
import PrototypingLab from "./buildings/PrototypingLab";
import { BRAIN_TOP, LAND_LIFT, WATER_Y, brainRadius, syncPads } from "./BrainLandscape";
import { GlowLandscape } from "./GlowLandscape";
import { MiniWorld } from "./MiniWorld";
import { Movable } from "./Arrange";
import { getPose, isArrange, useLayoutVersion, type LayoutId } from "./layout";
import { LINK_RICH, LINKS, onLinkPulse } from "./links";
import { SECTIONS, type LiftItem, type Vec3 } from "./sections";
import { ANCHORS, CalmInterior, GLANCE, GLANCE_POSES, MOODS, RoomSchema, requestGlance, resetGlances } from "./Interior";
import { MOOD_GLYPHS, SWITCH_GLYPHS } from "./PanelGlyphs";
import { swayAt } from "./swayState";
import { SoftSparkles } from "./SoftSparkles";
import { setHouseListener } from "./audio/engine";
import { playCue } from "./audio/cues";
import { setMusicMood } from "./audio/music";
import { screenRects } from "./screenRects";
import { VIEW, resetView, turnView, zoomView } from "./ViewHandle";
import { isMobile, useMobile } from "./mobile";
import { landLook } from "./landHue";
import { forceWake, nextStep, useShownLayers, WAKE } from "./wake";
import { activateWake, setBakeFrame, WakeDriver, WakeGuide } from "./wakeLight";
import { HOUSE_HOME_X, HOUSE_HOME_Z, inVista, scenePose, setVista } from "./vista";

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

function jumpTo(i: number) {
  const el = scrollBridge.el;
  if (!el) return;
  const max = el.scrollHeight - el.clientHeight;
  const top = (max * THREE.MathUtils.clamp(i, 0, SECTIONS.length - 1)) / (SECTIONS.length - 1);
  // On phones native scrolling is off; the damped camera smooths the jump.
  if (isMobile()) el.scrollTop = top;
  else el.scrollTo({ top, behavior: "smooth" });
}

const pageNow = () => {
  const el = scrollBridge.el;
  if (!el) return 0;
  const max = el.scrollHeight - el.clientHeight;
  return max > 0 ? Math.round((el.scrollTop / max) * (SECTIONS.length - 1)) : 0;
};

export function stepSection(by: number) {
  jumpTo(pageNow() + by);
}

export function goToSection(id: string) {
  const i = SECTIONS.findIndex((s) => s.id === id);
  if (i >= 0) jumpTo(i);
}

/** Panels that take touches for themselves on phones. */
const onPanel = (t: EventTarget | null) => t instanceof Element && !!t.closest(".scene-sheet, .hero .stars");

const SIDE_SHIFT: Record<string, [number, number]> = { left: [-0.17, 0], right: [0.17, 0], center: [-0.03, -0.05] };

const SECTION_HOME: Record<string, LayoutId> = {
  about: "lighthouse",
  core: "core",
  projects: "observatory",
  library: "library",
  now: "station",
  lab: "lab",
  contact: "calm",
};

function shiftedCamera(sectionId: string, point: Vec3): Vec3 {
  const id = SECTION_HOME[sectionId];
  if (!id) return point;
  const pose = getPose(id);
  const home = {
    lighthouse: [-5.2, 1],
    core: [-9.2, -2.4],
    observatory: [0, -4.5],
    library: [9.4, -3.2],
    station: [5.4, 0.4],
    lab: [-8.6, 5.2],
    calm: [1.2, 4.6],
  }[id];
  if (!home) return point;
  if (id === "calm") {
    // The contact view keeps facing the door however the house is turned.
    const dx = point[0] - home[0];
    const dz = point[2] - home[1];
    const c = Math.cos(pose.yaw);
    const s = Math.sin(pose.yaw);
    return [pose.x + dx * c + dz * s, point[1], pose.z - dx * s + dz * c];
  }
  return [point[0] + pose.x - home[0], point[1], point[2] + pose.z - home[1]];
}

const DOOR_FRONT = new THREE.Vector3(1.2, 1.1 + LAND_LIFT, 6.7);
const ROOM_EYE = new THREE.Vector3(1.2, 1.16 + LAND_LIFT, 5.12);
const ROOM_CENTER = new THREE.Vector3(1.2, 1.12 + LAND_LIFT, 4.6);
const PANEL_VIEW = new THREE.Vector3(0, 0.06, 0.68);
const ROOM_MIN = new THREE.Vector3(1.2 - 0.64, 0, 4.6 - 0.3);
const ROOM_MAX = new THREE.Vector3(1.2 + 0.64, 0, 4.6 + 0.64);
type Stage = "out" | "approach" | "in" | "leave";

/** The room coordinates above were authored with the house at this spot, unturned and unscaled. */
const HOUSE_HOME = new THREE.Vector3(HOUSE_HOME_X, BRAIN_TOP, HOUSE_HOME_Z);
const houseMatrix = new THREE.Matrix4();
const houseInverse = new THREE.Matrix4();
const houseTurn = new THREE.Quaternion();
const houseAt = new THREE.Vector3();
const houseSize = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function syncHouse() {
  const p = getPose("calm");
  houseAt.set(p.x, BRAIN_TOP, p.z);
  houseTurn.setFromAxisAngle(UP, p.yaw);
  houseSize.setScalar(p.scale);
  houseMatrix.compose(houseAt, houseTurn, houseSize);
  houseInverse.copy(houseMatrix).invert();
  return p;
}

function fromHouse(v: THREE.Vector3, out: THREE.Vector3) {
  return out.subVectors(v, HOUSE_HOME).applyMatrix4(houseMatrix);
}

function toHouse(v: THREE.Vector3, out: THREE.Vector3) {
  return out.copy(v).applyMatrix4(houseInverse).add(HOUSE_HOME);
}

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
  const deepNow = useRef(false);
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
  const layoutTick = useLayoutVersion();
  const mobile = useMobile();
  const targets = useMemo(() => SECTIONS.map((s, i) => (mobile && i === 0 ? v([1.6, 2.2, 1.2]) : v(shiftedCamera(s.id, s.target)))), [layoutTick, mobile]);
  const cams = useMemo(() => SECTIONS.map((s, i) => {
    const c = v(shiftedCamera(s.id, s.camera));
    // A higher look on phones, so the buildings overlap less on a narrow screen.
    if (mobile && i === 0) return c.sub(v(s.target)).multiply(v([1, 1.3, 1])).add(targets[0]);
    return c;
  }), [layoutTick, mobile, targets]);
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
  const smoothPos = useMemo(() => new THREE.Vector3(), []);
  const userView = useRef({ yaw: 0, pitch: 0, zoom: 1, live: false });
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
    resetView();
    o.goalYaw = 0;
    o.goalPitch = 0;
    o.goalZoom = 1;
    if (!inspect && !inside) {
      o.goalYaw = 0;
      o.goalPitch = 0;
      o.goalZoom = 1;
      el.style.cursor = "";
      if (!mobile) {
        el.style.overflowY = "auto";
        el.style.touchAction = "";
        return;
      }
      // Phones: a vertical swipe turns one page, a sideways drag turns the island, a pinch zooms.
      // Entering fullscreen or rotating the phone changes the page height; stay on the same section.
      const page = last.current;
      const lock = () => {
        el.style.overflowY = "hidden";
        if (page >= 0) jumpTo(page);
      };
      lock();
      // ScrollControls turns scrolling back on in its own effect, which runs after this one.
      const lockRaf = requestAnimationFrame(lock);
      el.style.touchAction = "none";
      const pts = new Map<number, { x: number; y: number }>();
      let sx = 0, sy = 0, gap = 0, wheelAt = 0;
      let mode: "" | "turn" | "page" | "pinch" = "";
      const spread = () => {
        const [a, b] = [...pts.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
      };
      const down = (e: PointerEvent) => {
        if (onPanel(e.target) || isArrange()) return;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 1) { sx = e.clientX; sy = e.clientY; mode = ""; }
        else if (pts.size === 2) { gap = spread(); mode = "pinch"; VIEW.held = true; }
      };
      const move = (e: PointerEvent) => {
        const p = pts.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (mode === "pinch") {
          if (pts.size < 2) return;
          const d = spread();
          if (gap > 0 && d > 0) zoomView(gap / d);
          gap = d;
          return;
        }
        const tx = e.clientX - sx, ty = e.clientY - sy;
        if (!mode && Math.hypot(tx, ty) > 10) {
          mode = Math.abs(tx) > Math.abs(ty) ? "turn" : "page";
          if (mode === "turn") VIEW.held = true;
        }
        if (mode === "turn") turnView(dx * 1.3, 0);
      };
      const up = (e: PointerEvent) => {
        if (!pts.delete(e.pointerId)) return;
        const ty = e.clientY - sy;
        if (mode === "page" && e.type === "pointerup" && Math.abs(ty) > 36) stepSection(ty < 0 ? 1 : -1);
        if (!pts.size) { VIEW.held = false; mode = ""; }
      };
      const wheel = (e: WheelEvent) => {
        const onHeroIsland = pageNow() === 0 && !(e.target instanceof Element && e.target.closest(".topbar, .dock, .hero-head, .hero .stars, .wake-panel, .wake-dash, .color-cast"));
        if (onHeroIsland) {
          e.preventDefault();
          zoomView(1 + Math.max(-0.16, Math.min(0.16, e.deltaY / 700)));
          return;
        }
        if (onPanel(e.target) || Math.abs(e.deltaY) < 8 || e.timeStamp - wheelAt < 700) return;
        wheelAt = e.timeStamp;
        stepSection(e.deltaY > 0 ? 1 : -1);
      };
      el.addEventListener("pointerdown", down);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      el.addEventListener("wheel", wheel, { passive: false });
      return () => {
        cancelAnimationFrame(lockRaf);
        el.removeEventListener("pointerdown", down);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        el.removeEventListener("wheel", wheel);
        VIEW.held = false;
        el.style.touchAction = "";
      };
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
  }, [inspect, inside, scroll, size.width, size.height, mobile]);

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
    if (inspect || inside || mobile) return;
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
  }, [scroll, inspect, inside, mobile]);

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
    if (!inside && (stage.current === "approach" || stage.current === "in")) stage.current = "leave";
    const st = stage.current;
    if (st !== "out" || deepNow.current) {
      // The view through the windows is swapped only while the camera is past the doorway.
      syncHouse();
      const local = toHouse(camera.position, offset);
      const past = Math.abs(local.x - HOUSE_HOME.x) < 0.9 && local.z - HOUSE_HOME.z < 0.85 && local.z - HOUSE_HOME.z > -0.9;
      const want = st === "in" ? deepNow.current || past : st === "leave" && deepNow.current && past;
      if (want !== deepNow.current) {
        deepNow.current = want;
        onDeep(want);
      }
    }
    let kk = k;
    const home = Math.max(0, 1 - f);
    const outFov = mobile ? 58 : 42;
    let pull = 0;

    if (st === "out") {
      offset.subVectors(goalPos, goalLook);
      sph.setFromVector3(offset);
      sph.theta += o.yaw;
      sph.phi = THREE.MathUtils.clamp(sph.phi - o.pitch, 0.15, 1.5);
      if (mobile) {
        const half = Math.tan(THREE.MathUtils.degToRad(outFov / 2)) * (size.width / Math.max(1, size.height));
        const want = THREE.MathUtils.lerp(inspect ? 0.36 : 0.46, 0.46, home);
        const fit = THREE.MathUtils.clamp(want / half, 1, 1.9);
        pull = sph.radius * (fit - 1);
        sph.radius *= fit;
      }
      sph.radius *= o.zoom * (inspect ? 0.9 : 1);
      goalPos.copy(goalLook).add(offset.setFromSpherical(sph));
      if (!inspect && !mobile) {
        goalPos.x += Math.sin(time * 0.18) * 0.18 + pointer.x * 0.35;
        goalPos.y += Math.sin(time * 0.23) * 0.08 + pointer.y * 0.2;
      }
    } else if (st === "in") {
      const house = syncHouse();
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
        goalPos.copy(PANEL_VIEW).applyAxisAngle(UP, house.yaw).multiplyScalar(house.scale);
        focusRel.lerp(goalPos, 1 - Math.exp(-dt * 4));
        focusLookRel.multiplyScalar(Math.exp(-dt * 6));
        camera.position.copy(anchorPos).add(focusRel);
        look.current.copy(anchorPos).add(focusLookRel);
        camera.lookAt(look.current);
        wasFocus.current = true;
      } else {
        if (wasFocus.current) {
          wasFocus.current = false;
          lookDir.subVectors(look.current, camera.position).normalize();
          w.yaw = w.goalYaw = Math.atan2(-lookDir.x, -lookDir.z) - house.yaw;
          w.pitch = w.goalPitch = Math.asin(THREE.MathUtils.clamp(lookDir.y, -1, 1));
          toHouse(camera.position, goalPos);
          w.goalPos.set(
            THREE.MathUtils.clamp(goalPos.x, ROOM_MIN.x, ROOM_MAX.x),
            ROOM_EYE.y,
            THREE.MathUtils.clamp(goalPos.z + 0.12, ROOM_MIN.z, ROOM_MAX.z),
          );
        }
        fromHouse(w.goalPos, goalPos);
        const cp = Math.cos(w.pitch);
        const yaw = w.yaw + house.yaw;
        lookDir.set(-Math.sin(yaw) * cp, Math.sin(w.pitch), -Math.cos(yaw) * cp);
        camera.position.lerp(goalPos, 1 - Math.exp(-dt * 7));
        lookQuat.setFromEuler(lookEuler.set(w.pitch, yaw, 0, "YXZ"));
        camera.quaternion.slerp(lookQuat, 1 - Math.exp(-dt * 22));
        look.current.copy(camera.position).add(lookDir);
      }
      const rd = ride.current;
      rd.weight += ((focus ? 0 : 1) - rd.weight) * (1 - Math.exp(-dt * 4));
      rd.applied = swayAt(time) * rd.weight * house.scale;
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
      const house = syncHouse();
      fromHouse(DOOR_FRONT, goalPos);
      fromHouse(ROOM_CENTER, goalLook);
      kk = 1 - Math.exp(-dt * 2.6);
      if (camera.position.distanceTo(goalPos) < 0.3 * house.scale) {
        stage.current = st === "approach" ? "in" : "out";
      }
    }
    const uv = userView.current;
    if (kk >= 0 && st === "out") {
      if (!uv.live) smoothPos.copy(camera.position);
      uv.live = true;
      smoothPos.lerp(goalPos, kk);
      look.current.lerp(goalLook, kk);
      const kv = 1 - Math.exp(-dt * (VIEW.held ? 16 : 8));
      uv.yaw += (VIEW.yaw - uv.yaw) * kv;
      uv.pitch += (VIEW.pitch - uv.pitch) * kv;
      uv.zoom += (VIEW.zoom - uv.zoom) * kv;
      offset.subVectors(smoothPos, look.current);
      sph.setFromVector3(offset);
      sph.theta += uv.yaw;
      sph.phi = THREE.MathUtils.clamp(sph.phi - uv.pitch, 0.12, 1.52);
      sph.radius *= uv.zoom;
      camera.position.copy(look.current).add(offset.setFromSpherical(sph));
      camera.lookAt(look.current);
    } else {
      if (uv.live) {
        uv.live = false;
        resetView();
        uv.yaw = uv.pitch = 0;
        uv.zoom = 1;
      }
      if (kk >= 0) {
        camera.position.lerp(goalPos, kk);
        look.current.lerp(goalLook, kk);
        camera.lookAt(look.current);
      }
    }
    const cam = camera as THREE.PerspectiveCamera;
    const near = st === "out" ? 0.1 : 0.02 * Math.min(1, getPose("calm").scale);
    if (cam.near !== near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    const fov = st === "in" ? (focus ? (mobile ? 72 : 46) : mobile ? 84 : 68) : outFov;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (last.current < 0 ? 1 : 1 - Math.exp(-dt * 3));
      cam.updateProjectionMatrix();
    }
    const fog = state.scene.fog as THREE.Fog | null;
    if (mobile && fog && st === "out" && !deepNow.current) {
      fog.near = 22 + pull;
      fog.far = 78 + pull;
    }

    const free = inspect || st !== "out" || size.width < 760;
    const wantX = free ? 0 : THREE.MathUtils.lerp(shifts[i][0], shifts[i + 1][0], t);
    const wantY = inspect || st !== "out" ? 0 : mobile ? THREE.MathUtils.lerp(0.27, -0.03, home) : THREE.MathUtils.lerp(shifts[i][1], shifts[i + 1][1], t);
    shift.current.x += (wantX - shift.current.x) * k;
    shift.current.y += (wantY - shift.current.y) * k;
    cam.setViewOffset(size.width, size.height, shift.current.x * size.width, shift.current.y * size.height, size.width, size.height);
    const nearest = Math.round(f);
    if (nearest !== last.current) {
      if (last.current >= 0) resetView();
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

const LINK_RIM: Partial<Record<LayoutId, number>> = {
  lighthouse: 1.55,
  observatory: 1.95,
  station: 1.85,
  calm: 2.15,
  core: 1.65,
  library: 1.7,
  lab: 1.6,
  note: 0.58,
  plate: 0.95,
};

const CORE_R = 0.011;
const HALO_R = 0.022;
const MESH_CORE_R = 0.0052;
const MESH_HALO_R = 0.0105;
const PATH_IDS: LayoutId[] = ["lighthouse", "observatory", "station", "calm", "core", "library", "lab", "note", "plate"];
const pathLayoutWatch = { at: -1, key: "" };

function pathLayoutStamp(time: number) {
  if (pathLayoutWatch.at === time) return pathLayoutWatch.key;
  let key = "";
  for (const id of PATH_IDS) {
    const pose = scenePose(id);
    key += `${pose.x.toFixed(2)}:${pose.z.toFixed(2)}|`;
  }
  if (key !== pathLayoutWatch.key) syncPads();
  pathLayoutWatch.at = time;
  pathLayoutWatch.key = key;
  return key;
}

function islandPoint(x: number, z: number, towardX: number, towardZ: number) {
  let px = x;
  let pz = z;
  for (let i = 0; i < 8 && brainRadius(px, pz) > 0.96; i++) {
    px += (towardX - px) * 0.28;
    pz += (towardZ - pz) * 0.28;
  }
  return { x: px, z: pz };
}

function rimPoint(fromId: LayoutId, toId: LayoutId) {
  const from = scenePose(fromId);
  const to = scenePose(toId);
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const reach = Math.min(LINK_RIM[fromId] ?? 1.2, len * 0.42);
  return islandPoint(from.x + (dx / len) * reach, from.z + (dz / len) * reach, from.x, from.z);
}

function segmentGap(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = dx * dx + dz * dz || 1;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / len));
  return { t, dist: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), x: ax + dx * t, z: az + dz * t };
}

function pathCurve(fromId: LayoutId, toId: LayoutId) {
  const start = rimPoint(fromId, toId);
  const end = rimPoint(toId, fromId);
  const pts = [start];
  let cursor = start;
  for (let hop = 0; hop < 3; hop++) {
    let hit: { id: LayoutId; t: number; dist: number; x: number; z: number } | null = null;
    for (const id of PATH_IDS) {
      if (id === fromId || id === toId) continue;
      const spot = scenePose(id);
      const gap = segmentGap(cursor.x, cursor.z, end.x, end.z, spot.x, spot.z);
      const radius = (LINK_RIM[id] ?? 1.1) + 0.22;
      if (gap.t > 0.08 && gap.t < 0.92 && gap.dist < radius && (!hit || gap.dist < hit.dist)) {
        hit = { id, ...gap };
      }
    }
    if (!hit) break;
    const spot = scenePose(hit.id);
    let nx = -(end.z - cursor.z);
    let nz = end.x - cursor.x;
    const nlen = Math.hypot(nx, nz) || 1;
    nx /= nlen;
    nz /= nlen;
    const radius = (LINK_RIM[hit.id] ?? 1.1) + 0.34;
    const side = (hit.x - spot.x) * nx + (hit.z - spot.z) * nz >= 0 ? 1 : -1;
    const detour = islandPoint(spot.x + nx * side * radius, spot.z + nz * side * radius, spot.x, spot.z);
    pts.push(detour);
    cursor = detour;
  }
  pts.push(end);
  const raw = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, "catmullrom", 0);
  const spaced = raw.getPoints(20);
  const base = BRAIN_TOP + 0.035;
  return new THREE.CatmullRomCurve3(spaced.map((p, i) => {
    const t = i / (spaced.length - 1);
    return new THREE.Vector3(p.x, base - Math.sin(t * Math.PI) * 0.055, p.z);
  }), false, "catmullrom", 0.2);
}

const FLASH = 0.11;
const BURST = 2.1;
const HOLD = 4;
const RELEASE = 1.1;

function Path({ id, fromId, toId, color = "#a78bfa", primary = false }: { id: string; fromId: LayoutId; toId: LayoutId; color?: string; primary?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const coreR = primary ? CORE_R : MESH_CORE_R;
  const haloR = primary ? HALO_R : MESH_HALO_R;
  const tubular = primary ? 48 : 32;
  const core = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const haloMat = useRef<THREE.MeshBasicMaterial>(null);
  const bead = useRef<THREE.Mesh>(null);
  const beadB = useRef<THREE.Mesh>(null);
  const beadC = useRef<THREE.Mesh>(null);
  const joinA = useRef<THREE.Mesh>(null);
  const joinB = useRef<THREE.Mesh>(null);
  const burstAt = useRef(-1);
  const curve = useRef(pathCurve(fromId, toId));
  const stamp = useRef("");
  const idle = useMemo(() => new THREE.Color(color), [color]);
  const rich = useMemo(() => new THREE.Color(LINK_RICH[id] ?? color), [id, color]);
  const spark = useMemo(() => new THREE.Color("#8af6ff"), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const restTint = useMemo(() => new THREE.Color(), []);
  const beadNeon = useMemo(() => new THREE.Color(), []);
  const beadHsl = useMemo(() => ({ h: 0, s: 0, l: 0 }), []);
  const start = useMemo(() => {
    const next = pathCurve(fromId, toId);
    return {
      core: new THREE.TubeGeometry(next, tubular, coreR, 6, false),
      halo: new THREE.TubeGeometry(next, tubular, haloR, 6, false),
    };
  }, [fromId, toId, coreR, haloR, tubular]);
  useEffect(() => onLinkPulse((hit) => { if (hit === id) burstAt.current = -2; }), [id]);
  useEffect(() => () => {
    core.current?.geometry.dispose();
    halo.current?.geometry.dispose();
  }, []);
  useFrame(({ clock }) => {
    const awake = WAKE.links;
    if (group.current) group.current.visible = primary || awake > 0.02;
    if (!primary && awake <= 0.02) return;
    const key = pathLayoutStamp(clock.elapsedTime);
    if (key !== stamp.current && core.current && halo.current) {
      stamp.current = key;
      curve.current = pathCurve(fromId, toId);
      core.current.geometry.dispose();
      halo.current.geometry.dispose();
      core.current.geometry = new THREE.TubeGeometry(curve.current, tubular, coreR, 6, false);
      halo.current.geometry = new THREE.TubeGeometry(curve.current, tubular, haloR, 6, false);
    }
    if (burstAt.current === -2) burstAt.current = clock.elapsedTime;
    const age = burstAt.current < 0 ? BURST + HOLD + RELEASE + 1 : clock.elapsedTime - burstAt.current;
    const anim = age >= 0 && age < BURST;
    const hold = age >= BURST && age < BURST + HOLD;
    const release = age >= BURST + HOLD && age < BURST + HOLD + RELEASE ? 1 - (age - BURST - HOLD) / RELEASE : 0;
    const glow = anim || hold || release > 0;
    const flash = anim && age < FLASH ? 1 - age / FLASH : 0;
    const jewel = anim && age >= FLASH ? 1 - (age - FLASH) / (BURST - FLASH) : 0;
    const pulse = anim ? Math.sin(Math.min(1, age / BURST) * Math.PI) : hold ? 0.72 : release * 0.55;
    const wave = 0.92 + Math.sin(clock.elapsedTime * 2.2) * 0.06;
    const restGain = (primary ? wave : 0.58 * wave) * (0.45 + 0.3 * awake + 0.25 * WAKE.glow);
    const restOpacity = (primary ? 1 : 0.52) * (primary ? 0.28 + 0.72 * awake : awake);
    const restHalo = (primary ? 0.46 : 0.2) * awake;
    restTint.copy(idle).multiplyScalar(restGain);
    if (mat.current) {
      if (flash > 0) tint.copy(rich).lerp(spark, 0.22).multiplyScalar(1.18);
      else if (jewel > 0) tint.copy(rich).multiplyScalar(1.16 + jewel * 0.12);
      else if (hold) tint.copy(rich).multiplyScalar(1.22);
      else if (release > 0) tint.copy(rich).multiplyScalar(1.22).lerp(restTint, 1 - release);
      else tint.copy(restTint);
      mat.current.color.copy(tint);
      mat.current.opacity = glow ? 0.98 : restOpacity;
    }
    if (haloMat.current) {
      if (glow) haloMat.current.color.copy(rich);
      else haloMat.current.color.copy(idle);
      if (anim) haloMat.current.opacity = 0.7 + pulse * 0.22;
      else if (hold) haloMat.current.opacity = 0.78;
      else if (release > 0) haloMat.current.opacity = restHalo + (0.78 - restHalo) * release;
      else haloMat.current.opacity = restHalo;
    }
    const speed = 0.18 + pulse * 0.72;
    const beadScale = 1 + pulse * 0.16;
    const beadGain = 1 + pulse * 0.08;
    const place = (mesh: THREE.Mesh | null, shift: number, show: boolean) => {
      if (!mesh) return;
      const t = (clock.elapsedTime * speed + id.length * 0.07 + shift) % 1;
      mesh.position.copy(curve.current.getPointAt(t));
      mesh.visible = show;
      if (!show) return;
      mesh.scale.setScalar(beadScale * (glow ? 1 : 0.55 + 0.45 * awake));
      const beadMat = mesh.material as THREE.MeshBasicMaterial;
      if (glow) {
        rich.getHSL(beadHsl);
        const warm = beadHsl.h < 0.16 || beadHsl.h > 0.96;
        beadNeon.setHSL(beadHsl.h, 1, warm ? 0.46 : 0.5);
        beadNeon.multiplyScalar(1.18 + flash * 0.08);
        beadMat.color.copy(beadNeon);
      } else beadMat.color.copy(idle).multiplyScalar(0.4 + 0.6 * awake);
    };
    place(bead.current, 0, anim || primary);
    place(beadB.current, 0.34, anim);
    place(beadC.current, 0.67, anim);
    if (joinA.current) joinA.current.position.copy(curve.current.getPointAt(0));
    if (joinB.current) joinB.current.position.copy(curve.current.getPointAt(1));
    for (const join of [joinA.current, joinB.current]) {
      if (!join) continue;
      join.scale.setScalar(glow ? 1 : primary ? 1 : 0.55);
      const joinMat = join.material as THREE.MeshBasicMaterial;
      if (glow) joinMat.color.copy(rich).multiplyScalar(hold || release > 0 ? 1.12 : beadGain);
      else joinMat.color.copy(idle).multiplyScalar((primary ? 1 : 0.55) * (0.3 + 0.7 * awake));
    }
  });
  return (
    <group ref={group}>
      <mesh ref={halo} geometry={start.halo} renderOrder={2}>
        <meshBasicMaterial ref={haloMat} color={color} transparent opacity={primary ? 0.46 : 0.2} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped fog={false} />
      </mesh>
      <mesh ref={core} geometry={start.core} renderOrder={2}>
        <meshBasicMaterial ref={mat} color={color} transparent opacity={primary ? 1 : 0.52} toneMapped={false} depthWrite={false} fog={false} />
      </mesh>
      <mesh ref={bead} renderOrder={2} scale={primary ? 1 : 0.001}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh ref={beadB} renderOrder={2} scale={0.001}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh ref={beadC} renderOrder={2} scale={0.001}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh ref={joinA} renderOrder={3}>
        <sphereGeometry args={[0.038, 10, 10]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh ref={joinB} renderOrder={3}>
        <sphereGeometry args={[0.038, 10, 10]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  );
}

const LIFT_COLOR: Record<EscalatorDirection, string> = { up: "#4ade80", down: "#fb923c" };

const HORIZON = "#07040f";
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
            float h = vDir.y;
            float t = smoothstep(-0.62, 0.88, h);
            t = t * t * (3.0 - 2.0 * t);
            gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const horizon = useMemo(() => new THREE.Color(HORIZON), []);
  const scene = useThree((s) => s.scene);
  useFrame(() => {
    const lit = 0.42 + 0.58 * WAKE.light;
    (material.uniforms.horizon.value as THREE.Color).copy(horizon).multiplyScalar(lit);
    (material.uniforms.zenith.value as THREE.Color).set(ZENITH).multiplyScalar(0.7 + 0.3 * WAKE.light);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) fog.color.copy(horizon).multiplyScalar(lit);
  });
  return (
    <mesh material={material} renderOrder={-10}>
      <sphereGeometry args={[150, 64, 48]} />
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

const WATER_REFLECT = "diffuseColor.rgb = diffuseColor.rgb * ((1.0 - min(1.0, mirror)) + newMerge.rgb * mixStrength);";
const WATER_TINT = `
      vec3 refl = newMerge.rgb * mixStrength;
      float peak = max(refl.r, max(refl.g, refl.b));
      float low = min(refl.r, min(refl.g, refl.b));
      float sat = peak > 0.001 ? (peak - low) / peak : 0.0;
      float pale = (1.0 - smoothstep(0.04, 0.55, sat)) * smoothstep(0.08, 0.35, peak);
      float luma = dot(refl, vec3(0.2126, 0.7152, 0.0722));
      float hot = smoothstep(0.32, 0.85, luma);
      float glare = max(pale, hot);
      vec3 lilac = vec3(0.62, 0.38, 1.0);
      vec3 violet = vec3(0.40, 0.24, 1.0);
      vec3 blue = vec3(0.26, 0.44, 1.0);
      vec3 hue = mix(blue, mix(violet, lilac, 0.55), 0.62);
      hue = mix(hue, uLandA, uLandPaint);
      vec3 tinted = hue * (min(luma, 0.46) / max(dot(hue, vec3(0.2126, 0.7152, 0.0722)), 0.001));
      refl = mix(refl, tinted, glare);
      diffuseColor.rgb = diffuseColor.rgb * ((1.0 - min(1.0, mirror)) + refl);
      float dPeak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
      float dLow = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
      float dSat = dPeak > 0.001 ? (dPeak - dLow) / dPeak : 0.0;
      float dPale = (1.0 - smoothstep(0.05, 0.42, dSat)) * smoothstep(0.12, 0.38, dPeak);
      diffuseColor.rgb = mix(diffuseColor.rgb, hue * dPeak, dPale * 0.92);
`;

const WATER_PALE = `
      {
        float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        float low = min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b));
        float sat = peak > 0.001 ? (peak - low) / peak : 0.0;
        float pale = (1.0 - smoothstep(0.04, 0.7, sat)) * smoothstep(0.08, 0.28, peak);
        float hot = smoothstep(0.22, 0.55, peak) * (1.0 - smoothstep(0.5, 0.9, sat));
        float glare = max(pale, hot);
        vec3 hue = mix(vec3(0.46, 0.32, 1.0), uLandA, uLandPaint);
        outgoingLight = mix(outgoingLight, hue * min(peak, 0.52), glare * 0.88);
      }
      #include <opaque_fragment>
`;

/** Keeps its children out of the water reflection. */
function NoReflection({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const scene = useThree((s) => s.scene);
  const main = useThree((s) => s.camera);
  useEffect(() => {
    const g = group.current!;
    const before = scene.onBeforeRender;
    const after = scene.onAfterRender;
    scene.onBeforeRender = function (...args) { g.visible = args[2] === main; before.apply(this, args); };
    scene.onAfterRender = function (...args) { g.visible = true; after.apply(this, args); };
    return () => { scene.onBeforeRender = before; scene.onAfterRender = after; g.visible = true; };
  }, [scene, main]);
  return <group ref={group}>{children}</group>;
}

const Sky = isMobile() ? NoReflection : ({ children }: { children: ReactNode }) => <group>{children}</group>;

function Ocean({ cheap }: { cheap: boolean }) {
  const { normalMap, heightMap } = useWaterMaps();
  const normalScale = useMemo(() => new THREE.Vector2(0.28, 0.28), []);
  const plain = useRef<THREE.MeshStandardMaterial>(null);
  const reflector = useRef<ComponentRef<typeof MeshReflectorMaterial>>(null);
  const water = useMemo(() => new THREE.Color("#16123c"), []);
  const waterBase = useMemo(() => new THREE.Color("#16123c"), []);
  const waterPaint = useMemo(() => new THREE.Color(), []);
  const landShader = useRef<THREE.WebGLProgramParametersWithUniforms | null>(null);
  useLayoutEffect(() => {
    const fade = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
        float waterDist = length(vViewPosition);
        gl_FragColor.a *= 1.0 - smoothstep(27.0, 30.0, waterDist);
        if (waterDist > 30.0) discard;`,
      );
    };
    const plainMat = plain.current;
    if (plainMat) {
      plainMat.onBeforeCompile = (shader) => fade(shader);
      plainMat.customProgramCacheKey = () => "island-water-fade-16";
      plainMat.transparent = true;
      plainMat.depthWrite = true;
      plainMat.needsUpdate = true;
    }
    const mat = reflector.current;
    if (!mat) return;
    const base = mat.onBeforeCompile.bind(mat) as (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void;
    mat.onBeforeCompile = ((shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
      base(shader, renderer);
      shader.uniforms.uLandA = { value: new THREE.Color("#6a58c4") };
      shader.uniforms.uLandPaint = { value: 0 };
      shader.fragmentShader = shader.fragmentShader.replace(WATER_REFLECT, WATER_TINT);
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", WATER_PALE);
      shader.fragmentShader = `uniform vec3 uLandA;\nuniform float uLandPaint;\n${shader.fragmentShader}`;
      fade(shader);
      landShader.current = shader;
    }) as typeof mat.onBeforeCompile;
    mat.customProgramCacheKey = () => "island-water-tint-24";
    mat.transparent = true;
    mat.depthWrite = true;
    mat.needsUpdate = true;
  }, [cheap]);
  useFrame((_, dt) => {
    const look = landLook();
    waterPaint.copy(look.a).multiplyScalar(0.34);
    water.copy(waterBase).lerp(waterPaint, look.paint);
    plain.current?.color.copy(water).multiplyScalar(0.25 + 0.75 * WAKE.light);
    reflector.current?.color.copy(water);
    const land = landShader.current;
    if (land) {
      (land.uniforms.uLandA.value as THREE.Color).lerp(look.a, 1 - Math.exp(-dt * 3.2));
      land.uniforms.uLandPaint.value += (look.paint - land.uniforms.uLandPaint.value) * (1 - Math.exp(-dt * 3.2));
    }
    normalMap.offset.x += dt * 0.012;
    normalMap.offset.y += dt * 0.007;
    heightMap.offset.x -= dt * 0.009;
    heightMap.offset.y += dt * 0.011;
  });
  return (
    <>
      {cheap ? (
      <mesh rotation-x={-Math.PI / 2} position={[0, WATER_Y, 0]} scale={inVista() ? 1 / Math.min(1, getPose("calm").scale) : 1}>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial ref={plain} color="#16123c" metalness={0} roughness={1} normalMap={normalMap} normalScale={normalScale} transparent />
      </mesh>
      ) : (
      <mesh rotation-x={-Math.PI / 2} position={[0, WATER_Y, 0]}>
        <planeGeometry args={[1600, 1600]} />
        <MeshReflectorMaterial
          ref={reflector}
          blur={[42, 16]}
          resolution={isMobile() ? 256 : 512}
          mixBlur={0.38}
          mixStrength={7}
          mixContrast={1.2}
          roughness={1}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#171240"
          metalness={0}
          mirror={0.58}
          normalMap={normalMap}
          normalScale={normalScale}
          distortionMap={heightMap}
          distortion={0.18}
        />
      </mesh>
      )}
    </>
  );
}

function Place({ id, label, active, children, at, hideLabel = false, visible = true }: { id: string; label: string; active: boolean; children: ReactNode; at: Vec3; hideLabel?: boolean; visible?: boolean }) {
  const [hover, setHover] = useState(false);
  return (
    <group
      visible={visible}
      onClick={(e) => {
        e.stopPropagation();
        if (isArrange() || hideLabel || e.delta >= 6) return;
        if (isMobile() && onPanel(e.nativeEvent.target)) return;
        const home = SECTION_HOME[id];
        if (home && nextStep()?.id === home && activateWake(home)) return;
        goToSection(id);
      }}
      onPointerOver={(e) => { e.stopPropagation(); if (isMobile()) return; setHover(true); if (!hideLabel) document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
    >
      {children}
      {(hover || active) && !hideLabel && (
        <Html position={at} center distanceFactor={16} zIndexRange={[10, 0]}>
          <div className={`place-label${active ? " is-active" : ""}`}>{label}</div>
        </Html>
      )}
    </group>
  );
}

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
  const room = useRef(0);
  useFrame((_, dt) => {
    room.current += ((inside ? 1 : 0) - room.current) * (1 - Math.exp(-dt * 2.5));
    const ease = (l: THREE.Light | null, out: number, inn: number, wake = WAKE.light) => {
      if (l) l.intensity = THREE.MathUtils.lerp(out * wake, inn, room.current);
    };
    ease(ambient.current, 0.35, 0.05, 0.3 + 0.7 * WAKE.light);
    ease(hemi.current, 0.55, 0.1, 0.25 + 0.75 * WAKE.light);
    ease(sun.current, 0.9, 0.45);
    ease(pink.current, 18, 4, WAKE.links);
    if (sun.current) sun.current.shadow.intensity = WAKE.color;
  });
  return (
    <>
      <ambientLight ref={ambient} intensity={0.35} />
      <hemisphereLight ref={hemi} args={["#8f7cff", "#0b0620", 0.55]} />
      <directionalLight
        ref={sun}
        position={[-12, 18, 8]}
        intensity={0.9}
        color="#cdbbff"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0008}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
      />
      <pointLight ref={pink} position={[0, 6, 4]} intensity={0} distance={30} color="#ff9ad5" />
    </>
  );
}

/** Свет колец доходит до острова: цветные пятна на крышах и тени от зданий. */
function SaturnGlow() {
  const key = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const pose = scenePose("saturn");
    if (!key.current) return;
    key.current.position.set(pose.x - 2, pose.y + 8, pose.z + 4);
    key.current.intensity = 1.35 * (0.2 + 0.8 * WAKE.light);
    key.current.shadow.intensity = WAKE.color;
  });
  return (
    <directionalLight
      ref={key}
      intensity={0}
      color="#efe6ff"
      castShadow
      shadow-mapSize={isMobile() ? [1024, 1024] : [2048, 2048]}
      shadow-bias={-0.0004}
      shadow-camera-near={1}
      shadow-camera-far={48}
      shadow-camera-left={-16}
      shadow-camera-right={16}
      shadow-camera-top={16}
      shadow-camera-bottom={-16}
    />
  );
}

/** Полосы света колец, лежащие на земле острова. */
const bands = [
  { r: 3.4, color: "#3b1dff", opacity: 0.16 },
  { r: 5.1, color: "#00e7ff", opacity: 0.13 },
  { r: 6.8, color: "#ff1ad4", opacity: 0.12 },
  { r: 8.4, color: "#b6ff00", opacity: 0.08 },
];

const PHONE = isMobile();

function RingCaustics() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.visible = WAKE.color > 0.02;
    if (!g.visible) return;
    g.rotation.z = clock.elapsedTime * 0.04;
    g.children.forEach((child, i) => {
      ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = bands[i].opacity * WAKE.color * (PHONE ? 0.4 : 1);
    });
  });
  return (
    <group ref={group} position={[1.4, BRAIN_TOP + 0.04, 3.2]} rotation-x={-Math.PI / 2}>
      {bands.map((band) => (
        <mesh key={band.r} renderOrder={1}>
          <ringGeometry args={[band.r, band.r + 0.28, 80]} />
          <meshBasicMaterial color={band.color} transparent opacity={band.opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped fog={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Shadows are baked: the shadow maps are redrawn only when the island itself changes. */
function IslandShadows({ on, inside }: { on: boolean; inside: boolean }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const tick = useRef(0);
  const layoutTick = useLayoutVersion();
  const pending = useRef(3);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => { gl.shadowMap.autoUpdate = true; };
  }, [gl]);
  useEffect(() => {
    pending.current = 4;
    tick.current = 0;
  }, [on, inside, layoutTick]);
  useFrame(() => {
    if (!on) return;
    if (inside) gl.shadowMap.needsUpdate = true;
    if (pending.current <= 0) return;
    tick.current += 1;
    if (tick.current % 20 !== 1) return;
    pending.current -= 1;
    gl.shadowMap.needsUpdate = true;
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || mesh.userData.batch) return;
      const material = mesh.material as THREE.Material;
      if (material.transparent && (material.opacity ?? 1) < 0.95) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
  });
  return null;
}

const probeCorner = new THREE.Vector3();

/** Publishes the on-screen box of its children to `screenRects`. */
function ScreenProbe({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const box = useMemo(() => new THREE.Box3(), []);
  const anchorAt = useMemo(() => new THREE.Vector3(), []);
  const age = useRef(0);
  useEffect(() => () => { screenRects.delete(id); }, [id]);
  useFrame(({ camera, size }) => {
    const g = ref.current;
    if (!g) return;
    // Models may load late, so the box is refreshed now and then rather than once.
    g.getWorldPosition(probeCorner);
    if (age.current-- <= 0 || box.isEmpty() || probeCorner.distanceToSquared(anchorAt) > 0.01) {
      anchorAt.copy(probeCorner);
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

const vistaMatrix = new THREE.Matrix4();
const vistaShift = new THREE.Matrix4().makeTranslation(-HOUSE_HOME.x, -HOUSE_HOME.y, -HOUSE_HOME.z);
const identity = new THREE.Matrix4();

/** Holds the island around the house. Inside the house it is laid out in the house's own frame. */
function Vista({ on, children }: { on: boolean; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const scene = useThree((s) => s.scene);
  const layoutTick = useLayoutVersion();
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const house = syncHouse();
    if (on) vistaMatrix.multiplyMatrices(houseMatrix, vistaShift);
    else vistaMatrix.identity();
    vistaMatrix.decompose(g.position, g.quaternion, g.scale);
    g.updateMatrixWorld(true);
    setBakeFrame(on ? vistaMatrix : identity);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      const s = on ? house.scale : 1;
      fog.near = 22 * s;
      fog.far = 78 * s;
    }
    g.traverse((o) => {
      const light = o as THREE.DirectionalLight;
      if (light.isDirectionalLight && light.target.parent !== g) {
        g.add(light.target);
        light.target.position.set(0, 0, 0);
      }
    });
  }, [on, layoutTick, scene]);
  useEffect(() => () => setBakeFrame(identity), []);
  return <group ref={group}>{children}</group>;
}

function DevProbe() {
  const state = useThree();
  useEffect(() => {
    (window as unknown as { __r3f?: unknown }).__r3f = state;
  }, [state]);
  return null;
}

function FillLights() {
  const a = useRef<THREE.PointLight>(null);
  const b = useRef<THREE.PointLight>(null);
  useFrame(() => {
    if (a.current) a.current.intensity = 30 * WAKE.light;
    if (b.current) b.current.intensity = 30 * WAKE.light;
  });
  return (
    <>
      <pointLight ref={a} position={[-4, 3.5, -16]} intensity={0} distance={45} decay={1.6} color="#9fd8ff" />
      <pointLight ref={b} position={[12, 2.5, -8]} intensity={0} distance={30} decay={1.6} color="#c4a5ff" />
    </>
  );
}

export default function World({ onSection, active, lift, onLift, inspect, inside, mood, onMood, focus, onFocus, onEnter, switches, onSwitch }: WorldProps) {
  const [deep, setDeep] = useState(false);
  setVista(deep);
  useEffect(() => () => setVista(false), []);
  const wasInside = useRef(inside);
  useLayoutVersion();
  useEffect(() => {
    if (!inside) resetGlances();
    if (wasInside.current !== inside) playCue(inside ? "door.enter" : "door.exit", { mood: Math.max(0, mood) });
    wasInside.current = inside;
  }, [inside]);
  useEffect(() => setMusicMood(mood), [mood]);
  const arranging = isArrange();
  useEffect(() => {
    forceWake(arranging || inside);
  }, [arranging, inside]);
  const layers = useShownLayers();
  const on = (i: number) => (layers & (1 << i)) !== 0;
  const bloom = useRef<BloomEffect>(null);
  useFrame(() => {
    if (bloom.current) bloom.current.intensity = (PHONE ? 0.6 : 0.85) * WAKE.glow;
  });
  return (
    <>
      {import.meta.env.DEV && <DevProbe />}
      <WakeDriver />
      <color attach="background" args={[ZENITH]} />
      <fog attach="fog" args={[HORIZON, 22, 78]} />
      <SkyDome />
      <IslandShadows on={on(3)} inside={inside} />
      <Stars radius={90} depth={40} count={5000} factor={4} saturation={0.6} fade speed={0.6} />

      <Vista on={deep}>
      <SceneLights inside={inside} />
      <SaturnGlow />
      <RingCaustics />
      <FillLights />
      <SoftSparkles count={140} scale={[26, 5, 26]} position={[0, 2.5, 0]} size={2.4} speed={0.35} color="#d8c4ff" />

      <Sky>
        <Movable id="saturn">
          <ScreenProbe id="saturn">
            <Saturn position={[0, 0, 0]} scale={scenePose("saturn").scale} tone="lilac" soft={isMobile()} />
          </ScreenProbe>
        </Movable>
        <Movable id="planet">
          <PurplePlanet position={[0, 0, 0]} scale={scenePose("planet").scale} rotationSpeed={0.05} />
        </Movable>
      </Sky>

      <Ocean cheap={deep || !on(2)} />
      {on(1) && <SoftSparkles count={isMobile() ? 60 : 90} scale={[34, 0.25, 34]} position={[0, WATER_Y + 0.02, 0]} size={1.6} speed={0.25} opacity={0.7} color="#8d7cff" />}

      <GlowLandscape waves={on(1)} rich={on(2)} vista={deep} />
      <WakeGuide />

      <group>
        {LINKS.map((link) => (
          <Path key={link.id} id={link.id} fromId={link.from} toId={link.to} color={link.color} primary={link.primary} />
        ))}
      </group>

      <MiniWorld />

      <Movable id="lighthouse">
        <Place id="about" label="Маяк · обо мне" active={active === "about"} at={[0, 4.12, 0]}>
          <ScreenProbe id="lighthouse">
            <Lighthouse position={[0, 1.25, 0]} />
          </ScreenProbe>
        </Place>
      </Movable>
      <Movable id="observatory">
        <Place id="projects" label="Обсерватория · проекты" active={active === "projects"} at={[0, 4.92, 0]}>
          <Observatory position={[0, 1.1, 0]} />
        </Place>
      </Movable>
      <Movable id="station">
        <Place id="now" label="Станция · в работе" active={active === "now"} at={[0, 2.92, 0]}>
          <RegretRecyclingStation
            position={[0, 0.6, 0]}
            direction={lift}
            onEscalatorChange={onLift}
            renderRiders={(path) => LIFT && <NeonTicker path={path} items={LIFT[path.direction].items} />}
          />
        </Place>
      </Movable>
      <Movable id="core">
        <Place id="core" label="Ядро данных · связи" active={active === "core"} at={[0, 3.12, 0]}>
          <ScreenProbe id="core">
            <DataCore position={[0, 0.58, 0]} />
          </ScreenProbe>
        </Place>
      </Movable>
      <Movable id="library">
        <Place id="library" label="Библиотека навыков · разум" active={active === "library"} at={[0, 3.32, 0]}>
          <SkillsLibrary position={[0, 0.85, 0]} />
        </Place>
      </Movable>
      <Movable id="lab">
        <Place id="lab" label="Лаборатория · опыт" active={active === "lab"} at={[0, 3.12, 0]}>
          <PrototypingLab position={[0, 0.75, 0]} />
        </Place>
      </Movable>
      </Vista>

      <Movable id="calm">
      <Place id="contact" label="Остров спокойствия · связь" active={active === "contact"} at={[0, 2.72, 0]} hideLabel={inside}>
        <CalmPowerStation
          position={[0, 0.75, 0]}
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
      </Movable>

      <HouseListener />
      <CameraRig onSection={onSection} inspect={inspect} inside={inside} focus={focus} onFocusExit={() => onFocus(false)} onDeep={setDeep} />

      <EffectComposer multisampling={0}>
        {PHONE ? <></> : <SMAA />}
        {on(2) ? <Bloom ref={bloom} mipmapBlur intensity={PHONE ? 0.6 : 0.85} luminanceThreshold={0.68} luminanceSmoothing={0.2} radius={0.48} /> : <></>}
        <Vignette offset={0.22} darkness={0.78} />
      </EffectComposer>
    </>
  );
}
