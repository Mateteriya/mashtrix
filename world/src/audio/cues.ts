import { audio, getSoundSettings, loadBuffer, onAudioReady } from "./engine";
import { MOTIF, midiHz, moodMinor, moodRoot } from "./music";

type Bus = "sfx" | "house";
type CueOptions = { mood?: number; on?: boolean; strength?: number };
type Ctx = BaseAudioContext;

/**
 * Every sound slot of the site. `src` is null while the real sound isn't made yet:
 * a synthesized placeholder plays instead. To replace one, drop the file into public/audio/
 * and set src (e.g. "./audio/lever-on.mp3"); `where` says what triggers it.
 */
export const CUES = {
  "panel.button": { where: "Кнопки цвета света на пульте; звучит в тональности нового трека", src: null as string | null, bus: "sfx" as Bus, gain: 0.8 },
  "panel.lever": { where: "Тумблеры пульта: Неон, Лента, Качка, Музыка", src: null as string | null, bus: "sfx" as Bus, gain: 0.9 },
  "sway.splash": { where: "Качка: капли через секунду после того, как домик коснулся воды", src: null as string | null, bus: "house" as Bus, gain: 0.7, delay: 1 },
  "door.enter": { where: "Вход в домик: мотив острова вверх", src: null as string | null, bus: "sfx" as Bus, gain: 0.7 },
  "door.exit": { where: "Выход из домика: мотив острова вниз", src: null as string | null, bus: "sfx" as Bus, gain: 0.55 },
  "link.open": { where: "Клик по вывеске-ссылке перед открытием проекта", src: null as string | null, bus: "sfx" as Bus, gain: 0.6 },
  "note.bells": { where: "Клик по Ноте: короткие колокольчики в тональности острова", src: null as string | null, bus: "sfx" as Bus, gain: 0.55 },
};

export type CueId = keyof typeof CUES;

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: Ctx) {
  if (!noise) {
    noise = ctx.createBuffer(1, 48000, 48000);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function env(ctx: Ctx, out: AudioNode, t: number, peak: number, attack: number, decay: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: Ctx, out: AudioNode, hz: number, t: number, peak: number, decay: number, type: OscillatorType = "sine", glideTo?: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + decay * 0.7);
  o.connect(env(ctx, out, t, peak, 0.004, decay));
  o.start(t);
  o.stop(t + decay + 0.05);
}

function hiss(ctx: Ctx, out: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, from: number, to: number, q = 1) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  src.connect(f).connect(env(ctx, out, t, peak, dur * 0.18, dur * 0.82));
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

/** One tiny water drop: a soft sine that slides up, rounded at the start so it never clicks. */
function bubble(ctx: Ctx, out: AudioNode, t: number, hz: number, peak: number) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(hz * 1.35, t + 0.1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.12);
}

const SYNTH: Record<CueId, (ctx: Ctx, out: AudioNode, t: number, o: CueOptions) => void> = {
  "panel.button": (ctx, out, t, o) => {
    const root = moodRoot(o.mood ?? 0);
    if ((o.mood ?? 0) < 0) return tone(ctx, out, midiHz(55), t, 0.12, 0.25, "triangle", midiHz(43));
    tone(ctx, out, midiHz(root + 12), t, 0.16, 0.6, "triangle");
    tone(ctx, out, midiHz(root + 19), t + 0.055, 0.1, 0.8, "sine");
    hiss(ctx, out, t, 0.04, 0.05, "highpass", 6000, 9000);
  },
  "panel.lever": (ctx, out, t, o) => {
    hiss(ctx, out, t, 0.02, 0.12, "bandpass", 2600, 1800, 2);
    tone(ctx, out, o.on ? 150 : 120, t + 0.01, 0.12, 0.09, "sine", o.on ? 95 : 70);
    const [a, b] = o.on ? [76, 83] : [83, 76];
    tone(ctx, out, midiHz(a), t + 0.01, 0.13, 0.3, "triangle");
    tone(ctx, out, midiHz(b), t + 0.07, 0.1, 0.45, "sine");
  },
  "sway.splash": (ctx, out, t, o) => {
    const s = o.strength ?? 1;
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.3 + Math.random() * 0.03;
      bubble(ctx, out, at, 760 + Math.random() * 560, (0.007 + Math.random() * 0.006) * s);
    }
  },
  "door.enter": (ctx, out, t, o) => {
    const root = moodRoot(o.mood ?? 0);
    MOTIF.forEach((m, i) => tone(ctx, out, midiHz(root + m), t + i * 0.16, 0.12, i === 2 ? 1.4 : 0.5, "triangle"));
    hiss(ctx, out, t, 0.7, 0.05, "lowpass", 400, 2500);
  },
  "door.exit": (ctx, out, t, o) => {
    const root = moodRoot(o.mood ?? 0);
    [...MOTIF].reverse().forEach((m, i) => tone(ctx, out, midiHz(root + m - 12), t + i * 0.14, 0.09, i === 2 ? 1 : 0.4, "triangle"));
    hiss(ctx, out, t, 0.6, 0.04, "lowpass", 2500, 400);
  },
  "link.open": (ctx, out, t) => {
    tone(ctx, out, midiHz(84), t, 0.07, 0.5, "sine");
    tone(ctx, out, midiHz(91), t + 0.07, 0.06, 0.7, "sine");
  },
  "note.bells": (ctx, out, t, o) => {
    const mood = o.mood ?? 0;
    const root = moodRoot(mood);
    const third = moodMinor(mood) ? 3 : 4;
    const phrase = [12, 12 + 7, 12 + third, 24, 12 + 7, 12 + third];
    const at = [0, 0.11, 0.22, 0.36, 0.5, 0.64];
    phrase.forEach((step, i) => {
      const hz = midiHz(root + step);
      const peak = i === 0 || i === 3 ? 0.055 : 0.038;
      tone(ctx, out, hz, t + at[i], peak, 0.42, "sine");
      tone(ctx, out, hz * 2, t + at[i], peak * 0.18, 0.22, "sine");
    });
  },
};

/**
 * Click-time cues are rendered once into buffers. A buffer always plays from its first sample,
 * however late the browser starts it; a live envelope started late loses its attack, and a short
 * click comes out almost silent. The water drops stay live: they are scheduled a second ahead.
 */
const LENGTH: Partial<Record<CueId, number>> = { "panel.button": 1, "panel.lever": 0.65, "door.enter": 1.9, "door.exit": 1.5, "link.open": 0.85, "note.bells": 1.15 };
const rendered = new Map<string, Promise<AudioBuffer | null>>();

function prerender(id: CueId, o: CueOptions, sampleRate: number): Promise<AudioBuffer | null> {
  const key = `${id}|${o.mood ?? ""}|${o.on ?? ""}`;
  let p = rendered.get(key);
  if (!p) {
    const off = new OfflineAudioContext(1, Math.ceil((LENGTH[id] ?? 1) * sampleRate), sampleRate);
    SYNTH[id](off, off.destination, 0, o);
    p = off.startRendering().catch(() => null);
    rendered.set(key, p);
  }
  return p;
}

onAudioReady((g) => {
  const sr = g.ctx.sampleRate;
  for (const on of [true, false]) prerender("panel.lever", { on }, sr);
  for (let mood = -1; mood < 6; mood++) prerender("panel.button", { mood }, sr);
  for (let mood = 0; mood < 6; mood++) {
    prerender("door.enter", { mood }, sr);
    prerender("door.exit", { mood }, sr);
  }
  prerender("link.open", {}, sr);
  for (let mood = 0; mood < 6; mood++) prerender("note.bells", { mood }, sr);
});

export function playCue(id: CueId, o: CueOptions = {}) {
  const g = audio();
  if (!g || !getSoundSettings().sfx) return;
  const cue: { src: string | null; bus: Bus; gain: number; delay?: number } = CUES[id];
  const delay = cue.delay ?? 0;
  const out = g.ctx.createGain();
  out.gain.value = cue.gain;
  out.connect(cue.bus === "house" ? g.house : g.sfx);
  setTimeout(() => out.disconnect(), 8000 + delay * 1000);
  const play = (buf: AudioBuffer | null, rate = 1) => {
    const now = audio();
    if (!buf || !now) return;
    const node = now.ctx.createBufferSource();
    node.buffer = buf;
    node.playbackRate.value = rate;
    node.connect(out);
    node.start(delay ? now.ctx.currentTime + delay : 0);
  };
  if (cue.src) return void loadBuffer(cue.src).then((buf) => play(buf, 0.97 + Math.random() * 0.06));
  if (LENGTH[id]) return void prerender(id, o, g.ctx.sampleRate).then((buf) => play(buf));
  SYNTH[id](g.ctx, out, g.ctx.currentTime + delay, o);
}
