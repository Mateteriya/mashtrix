export type SoundSettings = { music: boolean; sfx: boolean };

const STORAGE_KEY = "mashter.sound";
const MUFFLED_HZ = 650;
const OPEN_HZ = 18000;

function loadSettings(): SoundSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (raw && typeof raw.music === "boolean" && typeof raw.sfx === "boolean") return raw;
  } catch {}
  return { music: true, sfx: true };
}

let settings = loadSettings();
const listeners = new Set<(s: SoundSettings) => void>();

export function getSoundSettings(): SoundSettings {
  return settings;
}

export function setSoundSettings(patch: Partial<SoundSettings>) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
  applyBusLevels();
  listeners.forEach((l) => l(settings));
}

export function subscribeSoundSettings(cb: (s: SoundSettings) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

type Graph = {
  ctx: AudioContext;
  master: GainNode;
  music: GainNode;
  musicWall: BiquadFilterNode;
  musicNear: GainNode;
  sfx: GainNode;
  house: GainNode;
};

let graph: Graph | null = null;
const readyListeners = new Set<(g: Graph) => void>();

/** Same house state the music and the splash both read. */
const house = { near: 0, inside: 0 };

function build(): Graph | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor({ latencyHint: "interactive" });
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 3;
  master.gain.value = 0.9;
  master.connect(comp).connect(ctx.destination);

  const music = ctx.createGain();
  const musicWall = ctx.createBiquadFilter();
  musicWall.type = "lowpass";
  musicWall.frequency.value = MUFFLED_HZ;
  musicWall.Q.value = 0.5;
  const musicNear = ctx.createGain();
  musicNear.gain.value = 0;
  music.connect(musicWall).connect(musicNear).connect(master);

  const sfx = ctx.createGain();
  sfx.connect(master);
  const house = ctx.createGain();
  house.gain.value = 0;
  house.connect(sfx);
  return { ctx, master, music, musicWall, musicNear, sfx, house };
}

function applyBusLevels() {
  if (!graph) return;
  const t = graph.ctx.currentTime;
  graph.music.gain.setTargetAtTime(settings.music ? 0.55 : 0, t, 0.35);
  graph.sfx.gain.setTargetAtTime(settings.sfx ? 1 : 0, t, 0.05);
}

/** Browsers start audio only after a gesture: the first pointer or key press anywhere wakes the graph. */
export function installAudioUnlock() {
  const wake = () => {
    if (!graph) {
      graph = build();
      if (!graph) return;
      applyBusLevels();
      readyListeners.forEach((l) => l(graph!));
    }
    if (graph.ctx.state === "suspended") void graph.ctx.resume();
  };
  window.addEventListener("pointerdown", wake, { capture: true });
  window.addEventListener("keydown", wake, { capture: true });
  return () => {
    window.removeEventListener("pointerdown", wake, { capture: true });
    window.removeEventListener("keydown", wake, { capture: true });
  };
}

export function onAudioReady(cb: (g: Graph) => void): () => void {
  if (graph) cb(graph);
  readyListeners.add(cb);
  return () => readyListeners.delete(cb);
}

export function audio(): Graph | null {
  return graph && graph.ctx.state === "running" ? graph : null;
}

/**
 * Called every frame by the scene: `near` 0..1 fades with distance to the house,
 * `inside` 0..1 opens the wall filter (music is heard through the walls from outside).
 */
export function setHouseListener(near: number, inside: number) {
  house.near = near;
  house.inside = inside;
  if (!graph) return;
  const t = graph.ctx.currentTime;
  const hz = MUFFLED_HZ * Math.pow(OPEN_HZ / MUFFLED_HZ, inside);
  graph.musicWall.frequency.setTargetAtTime(hz, t, 0.12);
  graph.musicNear.gain.setTargetAtTime(near * (0.42 + 0.58 * inside), t, 0.12);
  graph.house.gain.setTargetAtTime(near * (0.55 + 0.45 * inside), t, 0.12);
}

export function houseAudible(): boolean {
  return house.near > 0.01;
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();

export function loadBuffer(src: string): Promise<AudioBuffer | null> {
  let p = buffers.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => (graph ? graph.ctx.decodeAudioData(b) : null))
      .catch(() => null);
    buffers.set(src, p);
  }
  return p;
}
