import { useSyncExternalStore } from "react";
import * as THREE from "three";

export type LandMode = "native" | "shade" | "mix";

export const SHADES = [
  { name: "бирюза", color: "#1ad4c4" },
  { name: "лазурь", color: "#3d7dff" },
  { name: "мох", color: "#3dcf78" },
  { name: "янтарь", color: "#ff9a45" },
  { name: "роза", color: "#ff4f96" },
  { name: "орхидея", color: "#c45cff" },
] as const;

export const MIXES = [
  { name: "аврора", a: "#1ad4c8", b: "#8a4dff" },
  { name: "закат", a: "#ff9a45", b: "#ff4f8a" },
  { name: "риф", a: "#3d7dff", b: "#2fe0a0" },
  { name: "цвет", a: "#e04cff", b: "#5a6bff" },
  { name: "солнце", a: "#ffd36a", b: "#3de0ff" },
] as const;

type Look = {
  mode: LandMode;
  index: number;
  paint: number;
  mix: number;
  a: THREE.Color;
  b: THREE.Color;
  label: string;
};

const nativeA = new THREE.Color("#6a58c4");
const nativeB = new THREE.Color("#3d74ff");

let mode: LandMode = "native";
let index = 0;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((fn) => fn());
};

function lookOf(): Look {
  if (mode === "shade") {
    const shade = SHADES[index] ?? SHADES[0];
    const a = new THREE.Color(shade.color);
    return { mode, index, paint: 1, mix: 0, a, b: a.clone(), label: shade.name };
  }
  if (mode === "mix") {
    const pair = MIXES[index] ?? MIXES[0];
    return { mode, index, paint: 1, mix: 1, a: new THREE.Color(pair.a), b: new THREE.Color(pair.b), label: pair.name };
  }
  return { mode, index: 0, paint: 0, mix: 0, a: nativeA.clone(), b: nativeB.clone(), label: "свой" };
}

let cached = lookOf();
let cachedVersion = -1;

/** Current landscape tint. Colors are fresh copies, safe to lerp toward. */
export function landLook() {
  if (cachedVersion !== version) {
    cached = lookOf();
    cachedVersion = version;
  }
  return cached;
}

export function cycleShade() {
  if (mode !== "shade") {
    mode = "shade";
    index = 0;
  } else if (index + 1 < SHADES.length) index++;
  else {
    mode = "native";
    index = 0;
  }
  emit();
}

export function cycleMix() {
  if (mode !== "mix") {
    mode = "mix";
    index = 0;
  } else if (index + 1 < MIXES.length) index++;
  else {
    mode = "native";
    index = 0;
  }
  emit();
}

export function resetLandHue() {
  if (mode === "native") return;
  mode = "native";
  index = 0;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useLandHue() {
  useSyncExternalStore(subscribe, () => version);
  return landLook();
}
