import { audio, getSoundSettings, loadBuffer } from "./engine";
import { MOTIF, midiHz, moodRoot } from "./music";

type Bus = "sfx" | "house";
type CueOptions = { mood?: number; on?: boolean; strength?: number };

/**
 * Every sound slot of the site. `src` is null while the real sound isn't made yet:
 * a synthesized placeholder plays instead. To replace one, drop the file into public/audio/
 * and set src (e.g. "./audio/lever-on.mp3"); `where` says what triggers it.
 */
export const CUES = {
  "panel.button": { where: "Кнопки цвета света на пульте; звучит в тональности нового трека", src: null as string | null, bus: "sfx" as Bus, gain: 0.8 },
  "panel.lever": { where: "Тумблеры пульта: Неон, Лента, Качка, Музыка", src: null as string | null, bus: "sfx" as Bus, gain: 0.9 },
  "sway.splash": { where: "Качка: журчание через секунду после того, как домик коснулся воды", src: null as string | null, bus: "house" as Bus, gain: 0.7, delay: 1 },
  "door.enter": { where: "Вход в домик: мотив острова вверх", src: null as string | null, bus: "sfx" as Bus, gain: 0.7 },
  "door.exit": { where: "Выход из домика: мотив острова вниз", src: null as string | null, bus: "sfx" as Bus, gain: 0.55 },
  "link.open": { where: "Клик по вывеске-ссылке перед открытием проекта", src: null as string | null, bus: "sfx" as Bus, gain: 0.6 },
};

export type CueId = keyof typeof CUES;

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: AudioContext) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function env(ctx: AudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: AudioContext, out: AudioNode, hz: number, t: number, peak: number, decay: number, type: OscillatorType = "sine", glideTo?: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + decay * 0.7);
  o.connect(env(ctx, out, t, peak, 0.004, decay));
  o.start(t);
  o.stop(t + decay + 0.05);
}

function hiss(ctx: AudioContext, out: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, from: number, to: number, q = 1) {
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

/** A thin veil of running water: narrow band of noise that fades in and out, no rumble. */
function trickle(ctx: AudioContext, out: AudioNode, t: number, dur: number, peak: number) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.1;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 1.1;
  f.frequency.setValueAtTime(2100, t);
  f.frequency.exponentialRampToValueAtTime(1500, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + dur * 0.3);
  g.gain.setTargetAtTime(0, t + dur * 0.4, dur * 0.2);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.8);
  src.stop(t + dur + 0.6);
}

/** One tiny water bubble: a soft sine that slides up, like a drop in a brook. */
function bubble(ctx: AudioContext, out: AudioNode, t: number, hz: number, peak: number) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(hz * 1.5, t + 0.05);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.09);
}

const SYNTH: Record<CueId, (ctx: AudioContext, out: AudioNode, t: number, o: CueOptions) => void> = {
  "panel.button": (ctx, out, t, o) => {
    const root = moodRoot(o.mood ?? 0);
    if ((o.mood ?? 0) < 0) return tone(ctx, out, midiHz(55), t, 0.12, 0.25, "triangle", midiHz(43));
    tone(ctx, out, midiHz(root + 12), t, 0.16, 0.6, "triangle");
    tone(ctx, out, midiHz(root + 19), t + 0.055, 0.1, 0.8, "sine");
    hiss(ctx, out, t, 0.04, 0.05, "highpass", 6000, 9000);
  },
  "panel.lever": (ctx, out, t, o) => {
    hiss(ctx, out, t, 0.025, 0.35, "bandpass", 2600, 1800, 2);
    tone(ctx, out, o.on ? 150 : 120, t + 0.012, 0.22, 0.09, "sine", o.on ? 95 : 70);
    tone(ctx, out, o.on ? 1320 : 990, t + 0.03, 0.05, 0.05, "square");
    tone(ctx, out, o.on ? 560 : 470, t + 0.02, 0.07, 0.16, "triangle");
  },
  "sway.splash": (ctx, out, t, o) => {
    const s = o.strength ?? 1;
    trickle(ctx, out, t, 1.6, 0.022 * s);
    const drops = 5 + Math.round(Math.random() * 3);
    for (let i = 0; i < drops; i++) {
      const at = t + 0.1 + (i / drops) * 1.1 + Math.random() * 0.12;
      bubble(ctx, out, at, 700 + Math.random() * 800, (0.012 + Math.random() * 0.01) * s);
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
};

export function playCue(id: CueId, o: CueOptions = {}) {
  const g = audio();
  if (!g || !getSoundSettings().sfx) return;
  const cue: { src: string | null; bus: Bus; gain: number; delay?: number } = CUES[id];
  const t = g.ctx.currentTime + 0.005 + (cue.delay ?? 0);
  const out = g.ctx.createGain();
  out.gain.value = cue.gain;
  out.connect(cue.bus === "house" ? g.house : g.sfx);
  setTimeout(() => out.disconnect(), 8000);
  if (!cue.src) return SYNTH[id](g.ctx, out, t, o);
  void loadBuffer(cue.src).then((buf) => {
    const now = audio();
    if (!buf || !now) return;
    const node = now.ctx.createBufferSource();
    node.buffer = buf;
    node.playbackRate.value = 0.97 + Math.random() * 0.06;
    node.connect(out);
    node.start(Math.max(t, now.ctx.currentTime));
  });
}
