import { useSyncExternalStore } from "react";
import type { LayoutId } from "./layout";
import { isMobile } from "./mobile";

/** The order in which the island wakes up. */
export const WAKE_STEPS: { id: LayoutId; name: string; about: string; hint: string; color: string; lift: number; radius: number }[] = [
  { id: "saturn", name: "Свет", about: "Общий свет и искры", hint: "Коснитесь Сатурна, чтобы зажечь свет", color: "#8a6bff", lift: 0, radius: 4.2 },
  { id: "core", name: "Связи", about: "Линии, шарики и волны", hint: "Коснитесь ядра данных, чтобы оживить связи", color: "#00d4ff", lift: 1.1, radius: 1.9 },
  { id: "lighthouse", name: "Сияние", about: "Свечение, океан и стекло", hint: "Коснитесь маяка, чтобы зажечь сияние", color: "#6f8bff", lift: 2.2, radius: 2.2 },
  { id: "note", name: "Цвет", about: "Цветные пятна и тени", hint: "Коснитесь ноты, чтобы остров заиграл цветом", color: "#ff4ec8", lift: 0.45, radius: 0.9 },
];

export const FULL = WAKE_STEPS.length;
export const ALL_LAYERS = (1 << FULL) - 1;

// On phones the targets are tiny and often off screen, so the island opens already lit.
const litAtStart = isMobile();
let layers = litAtStart ? ALL_LAYERS : 0;
let manual = litAtStart;
let power = 1;
let forced = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((fn) => fn());
};

const count = (mask: number) => {
  let n = 0;
  for (let i = 0; i < FULL; i++) if (mask & (1 << i)) n++;
  return n;
};

/** Smoothed 0..1 values for each step, advanced once per frame. */
export const WAKE = {
  light: 0,
  links: 0,
  glow: 0,
  color: 0,
};

export function getLevel() {
  return count(layers);
}

export function getLayers() {
  return layers;
}

export function shownLayers() {
  return forced ? ALL_LAYERS : layers;
}

export function layerOn(i: number) {
  return (shownLayers() & (1 << i)) !== 0;
}

export function shownLevel() {
  return count(shownLayers());
}

/** Index of the next step of the waking quest, or -1 once it is over. */
export function nextIndex() {
  if (forced || manual) return -1;
  for (let i = 0; i < FULL; i++) if (!(layers & (1 << i))) return i;
  return -1;
}

export function nextStep() {
  const i = nextIndex();
  return i < 0 ? null : WAKE_STEPS[i];
}

export function wakeStep(id: LayoutId) {
  const i = nextIndex();
  if (i < 0 || WAKE_STEPS[i].id !== id) return false;
  setLayers(layers | (1 << i), false);
  return true;
}

let touched = false;

/** On a struggling phone drop the costliest layer, unless the visitor chose the light themselves. */
export function easeLayers() {
  if (touched || forced) return false;
  const drop = layers & 0b1000 ? 0b1000 : layers & 0b0100 ? 0b0100 : 0;
  if (!drop) return false;
  layers &= ~drop;
  emit();
  return true;
}

export function setLayers(mask: number, byHand = true) {
  if (byHand) touched = true;
  layers = mask & ALL_LAYERS;
  if (byHand) manual = true;
  stir();
  emit();
}

export function toggleLayer(i: number) {
  setLayers(layers ^ (1 << i));
}

export function setLevel(next: number) {
  const n = Math.max(0, Math.min(FULL, next));
  setLayers((1 << n) - 1, false);
}

export function getPower() {
  return power;
}

export function setPower(next: number) {
  power = Math.max(0.25, Math.min(1, next));
  stir();
  emit();
}

export function forceWake(on: boolean) {
  if (forced === on) return;
  forced = on;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useLevel() {
  return useSyncExternalStore(subscribe, getLevel);
}

export function useShownLevel() {
  return useSyncExternalStore(subscribe, shownLevel);
}

export function useShownLayers() {
  return useSyncExternalStore(subscribe, shownLayers);
}

export function useWakeState() {
  useSyncExternalStore(subscribe, () => version);
  return { layers, manual, power, next: nextIndex() };
}

export function stepWake(dt: number) {
  const k = 1 - Math.exp(-Math.min(dt, 0.1) * 1.8);
  const gain = forced ? 1 : power;
  const ease = (v: number, on: boolean) => {
    const goal = on ? gain : 0;
    const next = v + (goal - v) * k;
    return Math.abs(goal - next) < 0.002 ? goal : next;
  };
  WAKE.light = ease(WAKE.light, layerOn(0));
  WAKE.links = ease(WAKE.links, layerOn(1));
  WAKE.glow = ease(WAKE.glow, layerOn(2));
  WAKE.color = ease(WAKE.color, layerOn(3));
}

/* Rest: after a quiet while the island draws fewer frames. */

const REST_AFTER = 6000;
let lastInput = performance.now();

let lastRest = -Infinity;

export function stir() {
  const now = performance.now();
  if (now - lastInput > REST_AFTER) lastRest = now;
  lastInput = now;
}

/** True while resting and for a while after, when measured frame rates are still lowered. */
export function recentlyRested() {
  return isResting() || performance.now() - lastRest < 10000;
}

export function isResting(now = performance.now()) {
  return now - lastInput > REST_AFTER;
}

if (typeof window !== "undefined") {
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "touchstart", "scroll", "resize"]) {
    window.addEventListener(type, stir, { passive: true, capture: true });
  }
}
