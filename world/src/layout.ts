import { useEffect, useState } from "react";

export type LayoutId =
  | "lighthouse"
  | "observatory"
  | "station"
  | "calm"
  | "core"
  | "library"
  | "lab"
  | "note"
  | "plate"
  | "saturn"
  | "planet";

export interface Pose {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

export const LAYOUT_LABEL: Record<LayoutId, string> = {
  lighthouse: "Маяк",
  observatory: "Обсерватория",
  station: "Станция",
  calm: "Остров спокойствия",
  core: "Ядро данных",
  library: "Библиотека",
  lab: "Лаборатория",
  note: "Нота",
  plate: "Пластина",
  saturn: "Сатурн",
  planet: "Планета",
};

export const GROUND_IDS = new Set<LayoutId>([
  "lighthouse",
  "observatory",
  "station",
  "calm",
  "core",
  "library",
  "lab",
  "note",
  "plate",
]);

export const DEFAULT_LAYOUT: Record<LayoutId, Pose> = {
  lighthouse: { x: -5.29, y: 0, z: -6.85, scale: 0.93, yaw: 0 },
  observatory: { x: 2.09, y: 0, z: -2.63, scale: 0.88, yaw: 0 },
  station: { x: 11.756530029977041, y: 0, z: 7.336217073566695, scale: 1.06, yaw: 0 },
  calm: { x: 6.17, y: 0, z: 10.68, scale: 0.79, yaw: -1.2240003662109376 },
  core: { x: -2.32, y: 0, z: 1.61, scale: 0.88, yaw: 1.424000244140625 },
  library: { x: 12.7, y: 0, z: 2.62, scale: 0.96, yaw: -2.73600146484375 },
  lab: { x: -0.66, y: 0, z: 7.26, scale: 1.07, yaw: 1.8000003662109376 },
  note: { x: 2.84, y: 0, z: 4.07, scale: 1.28, yaw: 0 },
  plate: { x: 5.92, y: 0, z: 5.31, scale: 1.36, yaw: -0.28 },
  saturn: { x: 2.56, y: 5.12, z: -16.15, scale: 5.95, yaw: 0 },
  planet: { x: 32, y: 6, z: -48, scale: 3, yaw: 0 },
};

const STORE = "mashter.layout.v12";

function cloneLayout(src: Record<LayoutId, Pose>): Record<LayoutId, Pose> {
  const out = {} as Record<LayoutId, Pose>;
  for (const id of Object.keys(DEFAULT_LAYOUT) as LayoutId[]) out[id] = { ...src[id] };
  return out;
}

function load(): Record<LayoutId, Pose> {
  const base = cloneLayout(DEFAULT_LAYOUT);
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Record<LayoutId, Partial<Pose>>>;
    for (const id of Object.keys(base) as LayoutId[]) {
      const item = parsed[id];
      if (!item) continue;
      base[id] = {
        x: item.x ?? base[id].x,
        y: item.y ?? base[id].y,
        z: item.z ?? base[id].z,
        scale: item.scale ?? base[id].scale,
        yaw: item.yaw ?? base[id].yaw,
      };
    }
  } catch {
    /* storage may be blocked */
  }
  return base;
}

let layout = typeof localStorage === "undefined" ? cloneLayout(DEFAULT_LAYOUT) : load();
let arrange = false;
let selected: LayoutId | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((fn) => fn());
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(layout));
  } catch {
    /* storage may be blocked */
  }
}

export function getLayout() {
  return layout;
}

export function getPose(id: LayoutId) {
  return layout[id];
}

export function isArrange() {
  return arrange;
}

export function getSelected() {
  return selected;
}

export function setArrange(on: boolean) {
  arrange = on;
  if (!on) selected = null;
  emit();
}

export function selectLayout(id: LayoutId | null) {
  selected = id;
  emit();
}

export function patchPose(id: LayoutId, patch: Partial<Pose>) {
  layout = { ...layout, [id]: { ...layout[id], ...patch } };
  save();
  emit();
}

/** Moves an object without waking React, so a drag stays smooth. */
export function movePose(id: LayoutId, patch: Partial<Pose>) {
  layout[id] = { ...layout[id], ...patch };
}

export function commitLayout() {
  layout = cloneLayout(layout);
  save();
  emit();
}

export function resetLayout() {
  layout = cloneLayout(DEFAULT_LAYOUT);
  try {
    localStorage.removeItem(STORE);
  } catch {
    /* storage may be blocked */
  }
  emit();
}

export function layoutText() {
  return JSON.stringify(layout, null, 2);
}

export function useLayoutVersion() {
  const [tick, setTick] = useState(version);
  useEffect(() => {
    const fn = () => setTick(version);
    listeners.add(fn);
    fn();
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return tick;
}
