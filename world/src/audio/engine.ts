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

type Shared = {
  settings: SoundSettings;
  listeners: Set<(s: SoundSettings) => void>;
  graph: Graph | null;
  ready: Set<(g: Graph) => void>;
  house: { near: number; inside: number };
};

/** One audio state per page, even when hot reload loads a second copy of this module. */
const shared: Shared = ((globalThis as unknown as { __mashterAudio?: Shared }).__mashterAudio ??= {
  settings: loadSettings(),
  listeners: new Set(),
  graph: null,
  ready: new Set(),
  house: { near: 0, inside: 0 },
});

export function getSoundSettings(): SoundSettings {
  return shared.settings;
}

export function setSoundSettings(patch: Partial<SoundSettings>) {
  shared.settings = { ...shared.settings, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shared.settings));
  } catch {}
  applyBusLevels();
  shared.listeners.forEach((l) => l(shared.settings));
}

export function subscribeSoundSettings(cb: (s: SoundSettings) => void): () => void {
  shared.listeners.add(cb);
  return () => shared.listeners.delete(cb);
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

/**
 * Many sound cards and Bluetooth headsets doze off on pure digital silence and swallow
 * the start of the next sound, so short clicks vanish while the music is off.
 * A noise floor around -82 dBFS keeps the output awake and stays inaudible; quieter
 * would round to zero on a 16-bit output.
 */
function keepAwake(ctx: AudioContext) {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const floor = ctx.createGain();
  floor.gain.value = 0.00008;
  src.connect(floor).connect(ctx.destination);
  src.start();
}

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
  keepAwake(ctx);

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
  const g = shared.graph;
  if (!g) return;
  const t = g.ctx.currentTime;
  g.music.gain.setTargetAtTime(shared.settings.music ? 0.55 : 0, t, 0.35);
  g.sfx.gain.setTargetAtTime(shared.settings.sfx ? 1 : 0, t, 0.05);
}

/** Browsers start audio only after a gesture: the first pointer or key press anywhere wakes the graph. */
export function installAudioUnlock() {
  const wake = () => {
    if (!shared.graph) {
      const g = build();
      if (!g) return;
      shared.graph = g;
      applyBusLevels();
      shared.ready.forEach((l) => l(g));
    }
    if (shared.graph.ctx.state !== "running") void shared.graph.ctx.resume();
  };
  window.addEventListener("pointerdown", wake, { capture: true });
  window.addEventListener("keydown", wake, { capture: true });
  return () => {
    window.removeEventListener("pointerdown", wake, { capture: true });
    window.removeEventListener("keydown", wake, { capture: true });
  };
}

export function onAudioReady(cb: (g: Graph) => void): () => void {
  if (shared.graph) cb(shared.graph);
  shared.ready.add(cb);
  return () => shared.ready.delete(cb);
}

export function audio(): Graph | null {
  const g = shared.graph;
  if (!g) return null;
  if (g.ctx.state !== "running") {
    void g.ctx.resume();
    return null;
  }
  return g;
}

/**
 * Called every frame by the scene: `near` 0..1 fades with distance to the house,
 * `inside` 0..1 opens the wall filter (music is heard through the walls from outside).
 */
export function setHouseListener(near: number, inside: number) {
  shared.house.near = near;
  shared.house.inside = inside;
  const g = shared.graph;
  if (!g) return;
  const t = g.ctx.currentTime;
  const hz = MUFFLED_HZ * Math.pow(OPEN_HZ / MUFFLED_HZ, inside);
  g.musicWall.frequency.setTargetAtTime(hz, t, 0.12);
  g.musicNear.gain.setTargetAtTime(near * (0.42 + 0.58 * inside), t, 0.12);
  g.house.gain.setTargetAtTime(near * (0.55 + 0.45 * inside), t, 0.12);
}

export function houseAudible(): boolean {
  return shared.house.near > 0.01;
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();

export function loadBuffer(src: string): Promise<AudioBuffer | null> {
  let p = buffers.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => (shared.graph ? shared.graph.ctx.decodeAudioData(b) : null))
      .catch(() => null);
    buffers.set(src, p);
  }
  return p;
}
