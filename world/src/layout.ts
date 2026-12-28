import { useEffect, useState } from "react";
import { SAVED_LAYOUT, SAVED_OVERLAYS, SAVED_STARS } from "./layout.data";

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

/** Offset of a page label as a share of the screen. */
export interface OverlayPose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

/** Offset of a star from its authored anchor, as a share of the screen. */
export interface StarPose {
  x: number;
  y: number;
  scale: number;
}

export type StarMap = Record<string, Record<string, StarPose>>;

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

export const DEFAULT_LAYOUT: Record<LayoutId, Pose> = cloneLayout(SAVED_LAYOUT);
let defaultOverlays: Record<string, OverlayPose> = clone(SAVED_OVERLAYS);
let defaultStars: StarMap = clone(SAVED_STARS);

const STORE = "mashter.layout.v12";
const OVERLAY_STORE = "mashter.overlays.v1";
const STAR_PREFIX = "mashter.stars.v3.";
const DEV = import.meta.env.DEV;

export const NO_OFFSET: OverlayPose = { x: 0, y: 0, scale: 1, rotate: 0 };

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function cloneLayout(src: Record<LayoutId, Pose>): Record<LayoutId, Pose> {
  const out = {} as Record<LayoutId, Pose>;
  for (const id of Object.keys(src) as LayoutId[]) out[id] = { ...src[id] };
  return out;
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be blocked */
  }
}

function drop(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage may be blocked */
  }
}

function load(): Record<LayoutId, Pose> {
  const base = cloneLayout(DEFAULT_LAYOUT);
  if (!DEV) return base;
  const parsed = read(STORE) as Partial<Record<LayoutId, Partial<Pose>>> | null;
  if (!parsed) return base;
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
  return base;
}

function loadOverlays(): Record<string, OverlayPose> {
  const base = clone(defaultOverlays);
  if (!DEV) return base;
  const parsed = read(OVERLAY_STORE) as Record<string, Partial<OverlayPose>> | null;
  if (!parsed) return base;
  for (const [id, item] of Object.entries(parsed)) base[id] = { ...NO_OFFSET, ...item };
  return base;
}

let layout = typeof localStorage === "undefined" ? cloneLayout(DEFAULT_LAYOUT) : load();
let overlays = loadOverlays();
let arrange = false;
let selected: LayoutId | null = null;
let picked: Picked | null = null;
let version = 0;
let resetTick = 0;
const listeners = new Set<() => void>();

/** A page label or a star chosen in arrange mode. */
export interface Picked {
  key: string;
  label: string;
  nudge: (dx: number, dy: number) => void;
  zoom: (factor: number) => void;
  turn?: (deg: number) => void;
}

function emit() {
  version += 1;
  listeners.forEach((fn) => fn());
}

function save() {
  write(STORE, layout);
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

export function getPicked() {
  return picked;
}

export function setArrange(on: boolean) {
  arrange = on;
  if (!on) {
    selected = null;
    picked = null;
  }
  emit();
}

export function selectLayout(id: LayoutId | null) {
  selected = id;
  picked = null;
  emit();
}

export function pick(next: Picked | null) {
  picked = next;
  selected = null;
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

export function getOverlay(id: string): OverlayPose {
  return overlays[id] ?? NO_OFFSET;
}

export function setOverlay(id: string, patch: Partial<OverlayPose>, quiet = false) {
  overlays = { ...overlays, [id]: { ...getOverlay(id), ...patch } };
  if (quiet) return;
  write(OVERLAY_STORE, overlays);
  emit();
}

export function savedStars(store: string): Record<string, StarPose> {
  return defaultStars[store] ?? {};
}

/** Local star adjustments on top of the saved ones. Older saves kept a bare [x, y] pair. */
/** Visitors' own star drags live apart from the author's draft, and restart whenever the saved arrangement changes. */
const VISITOR = DEV ? "" : `visitor.${[...JSON.stringify(SAVED_STARS)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}.`;

export function localStars(store: string): Record<string, StarPose> {
  const raw = read(VISITOR + store) as Record<string, [number, number] | Partial<StarPose>> | null;
  const out: Record<string, StarPose> = {};
  if (!raw) return out;
  for (const [name, v] of Object.entries(raw)) {
    if (Array.isArray(v)) out[name] = { x: v[0], y: v[1], scale: 1 };
    else if (v) out[name] = { x: v.x ?? 0, y: v.y ?? 0, scale: v.scale ?? 1 };
  }
  return out;
}

export function storeLocalStars(store: string, stars: Record<string, StarPose>) {
  if (Object.keys(stars).length) write(VISITOR + store, stars);
  else drop(VISITOR + store);
}

function starStores() {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key === "mashter.stars.v6" || key?.startsWith(STAR_PREFIX)) keys.push(key);
    }
  } catch {
    /* storage may be blocked */
  }
  return keys;
}

export function getResetTick() {
  return resetTick;
}

export function resetLayout() {
  layout = cloneLayout(DEFAULT_LAYOUT);
  overlays = clone(defaultOverlays);
  drop(STORE);
  drop(OVERLAY_STORE);
  starStores().forEach(drop);
  picked = null;
  resetTick += 1;
  emit();
}

const round = (n: number, d = 4) => Number(n.toFixed(d));

/** Writes the whole arrangement into `src/layout.data.ts` through the dev server. */
export async function saveLayoutToCode() {
  const nextLayout = {} as Record<LayoutId, Pose>;
  for (const id of Object.keys(layout) as LayoutId[]) {
    const p = layout[id];
    nextLayout[id] = { x: round(p.x), y: round(p.y), z: round(p.z), scale: round(p.scale), yaw: round(p.yaw) };
  }
  const nextOverlays: Record<string, OverlayPose> = {};
  for (const [id, p] of Object.entries(overlays)) {
    const q = { x: round(p.x), y: round(p.y), scale: round(p.scale), rotate: round(p.rotate, 2) };
    if (q.x || q.y || q.scale !== 1 || q.rotate) nextOverlays[id] = q;
  }
  const nextStars = clone(defaultStars);
  const stores = starStores();
  for (const store of stores) {
    const merged = { ...(nextStars[store] ?? {}) };
    for (const [name, p] of Object.entries(localStars(store))) {
      const base = merged[name] ?? { x: 0, y: 0, scale: 1 };
      const q = { x: round(base.x + p.x), y: round(base.y + p.y), scale: round(base.scale * p.scale) };
      if (q.x || q.y || q.scale !== 1) merged[name] = q;
      else delete merged[name];
    }
    if (Object.keys(merged).length) nextStars[store] = merged;
    else delete nextStars[store];
  }

  const res = await fetch("/__layout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ layout: nextLayout, overlays: nextOverlays, stars: nextStars }),
  });
  if (!res.ok) throw new Error(await res.text());

  Object.assign(DEFAULT_LAYOUT, cloneLayout(nextLayout));
  defaultOverlays = clone(nextOverlays);
  defaultStars = clone(nextStars);
  layout = cloneLayout(nextLayout);
  overlays = clone(nextOverlays);
  drop(STORE);
  drop(OVERLAY_STORE);
  stores.forEach(drop);
  picked = null;
  resetTick += 1;
  emit();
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
