import { audio, getSoundSettings, houseAudible, loadBuffer, onAudioReady } from "./engine";

/**
 * Soundtrack slots, one per light mood (same order as MOODS in Interior.tsx).
 * `src` stays null until the real track exists; then put the file in public/audio/
 * and set e.g. src: "./audio/dusk.mp3" with the track's real bpm, so mood switches land on its bars.
 * While `src` is null a generated placeholder in the same key and tempo plays.
 */
export const MOOD_SCORES: { name: string; root: number; minor: boolean; bpm: number; src: string | null }[] = [
  { name: "Сумерки", root: 62, minor: false, bpm: 68, src: null },
  { name: "Аметист", root: 57, minor: true, bpm: 64, src: null },
  { name: "Лагуна", root: 64, minor: false, bpm: 70, src: null },
  { name: "Фламинго", root: 65, minor: false, bpm: 74, src: null },
  { name: "Глубина", root: 60, minor: true, bpm: 58, src: null },
  { name: "Праздник", root: 67, minor: false, bpm: 108, src: null },
];

/** The island's three-note signature, in semitones above the mood root. */
export const MOTIF = [12, 7, 9];

const PROG = {
  major: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
  minor: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
};

export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let wanted = -1;
let playing = -1;
let nextBar = 0;
let bar = 0;
let file: { src: string; node: AudioBufferSourceNode; gain: GainNode } | null = null;

/** Mood changes are applied on the next bar line, so the switch always lands in time. */
export function setMusicMood(mood: number) {
  wanted = mood;
  const g = audio();
  if (g && playing < 0) nextBar = g.ctx.currentTime + 0.06;
}

/** Root note of a mood, for cues that should sit in its key. */
export function moodRoot(mood: number): number {
  return (MOOD_SCORES[mood] ?? MOOD_SCORES[0]).root;
}

/** Mood the island is playing, or the one already chosen for the next bar. */
export function currentMood(): number {
  const mood = playing >= 0 ? playing : wanted;
  return mood >= 0 ? mood : 0;
}

export function moodMinor(mood: number): boolean {
  return (MOOD_SCORES[mood] ?? MOOD_SCORES[0]).minor;
}

function voice(ctx: AudioContext, out: AudioNode, hz: number, t: number, dur: number, type: OscillatorType, peak: number, attack: number, release: number, detune = 0) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = hz;
  o.detune.value = detune;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + Math.max(attack, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, dur) + release);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + Math.max(attack, dur) + release + 0.05);
}

const echoes = new WeakMap<AudioContext, AudioNode>();

/** Soft tape-like echo: the calm moods send their bells here. */
function echoSend(ctx: AudioContext, out: AudioNode): AudioNode {
  let input = echoes.get(ctx);
  if (!input) {
    const send = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.46;
    const fb = ctx.createGain();
    fb.gain.value = 0.36;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1500;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    send.connect(delay);
    delay.connect(tone).connect(fb).connect(delay);
    tone.connect(wet).connect(out);
    echoes.set(ctx, send);
    input = send;
  }
  return input;
}

/** Calm moods: rests, ringing bells, velocity drift; the party mood keeps the busy arpeggio. */
const CALM_STEPS: (number | null)[] = [0, null, 2, 1, null, 2, null, 1];

function scheduleBar(mood: number, index: number, t0: number) {
  const g = audio();
  if (!g) return;
  const s = MOOD_SCORES[mood];
  const calm = mood !== 5;
  const beat = 60 / s.bpm;
  const barDur = beat * 4;
  const chord = (s.minor ? PROG.minor : PROG.major)[index % 4];
  const ctx = g.ctx;

  const warm = ctx.createBiquadFilter();
  warm.type = "lowpass";
  warm.frequency.value = calm ? 1300 : 1900;
  warm.connect(g.music);
  const bells = ctx.createBiquadFilter();
  bells.type = "lowpass";
  bells.frequency.value = calm ? 2400 : 8000;
  bells.connect(g.music);
  if (calm) bells.connect(echoSend(ctx, g.music));
  setTimeout(() => {
    warm.disconnect();
    bells.disconnect();
  }, (barDur + 4) * 1000 + (t0 - ctx.currentTime) * 1000);

  for (const n of chord) {
    const hz = midiHz(s.root - 12 + n);
    voice(ctx, warm, hz, t0, barDur, "triangle", calm ? 0.026 : 0.03, calm ? 1.6 : 0.9, calm ? 2.4 : 1.6);
    voice(ctx, warm, hz, t0, barDur, "sine", calm ? 0.03 : 0.03, calm ? 1.9 : 1.1, calm ? 2.6 : 1.8, 7);
  }
  const bassHz = midiHz(s.root - 24 + chord[0]);
  if (calm) voice(ctx, warm, bassHz, t0, barDur * 0.8, "sine", 0.055, 0.25, 1.2);
  else for (const b of [0, 2]) voice(ctx, warm, bassHz, t0 + b * beat, beat * 0.9, "sine", 0.09, 0.02, 0.5);

  if (index % 4 === 3) {
    const at = [0, 1, 1.5];
    MOTIF.forEach((m, i) =>
      voice(ctx, bells, midiHz(s.root + m), t0 + at[i] * beat, i === 2 ? beat * 2 : beat * 0.45, calm ? "sine" : "triangle", calm ? 0.04 : 0.05, calm ? 0.03 : 0.015, calm ? 1.6 : 0.9),
    );
    return;
  }
  if (calm) {
    CALM_STEPS.forEach((p, i) => {
      if (p === null) return;
      const vel = 0.016 + 0.01 * Math.abs(Math.sin(index * 1.7 + i * 2.3));
      voice(ctx, bells, midiHz(s.root + chord[p]), t0 + i * beat * 0.5, beat * 0.15, "sine", vel, 0.025, 1.1);
    });
    return;
  }
  const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
  pattern.forEach((p, i) => voice(ctx, bells, midiHz(s.root + chord[p]), t0 + i * beat * 0.5, beat * 0.2, "sine", 0.028, 0.01, 0.55));
}

function stopFile(t: number) {
  if (!file) return;
  const f = file;
  f.gain.gain.setTargetAtTime(0, t, 0.5);
  f.node.stop(t + 3);
  file = null;
}

function startFile(src: string, t: number) {
  const g = audio();
  if (!g) return;
  void loadBuffer(src).then((buf) => {
    const now = audio();
    if (!buf || !now || MOOD_SCORES[playing]?.src !== src) return;
    const node = now.ctx.createBufferSource();
    node.buffer = buf;
    node.loop = true;
    const gain = now.ctx.createGain();
    gain.gain.setValueAtTime(0, Math.max(t, now.ctx.currentTime));
    gain.gain.setTargetAtTime(1, Math.max(t, now.ctx.currentTime), 0.6);
    node.connect(gain).connect(now.music);
    node.start(Math.max(t, now.ctx.currentTime));
    file = { src, node, gain };
  });
}

function tick() {
  const g = audio();
  if (!g) return;
  const now = g.ctx.currentTime;
  if (nextBar < now - 0.1) nextBar = now + 0.05;
  while (nextBar < now + 0.35) {
    if (wanted !== playing) {
      const prevSrc = MOOD_SCORES[playing]?.src ?? null;
      playing = wanted;
      bar = 0;
      const src = MOOD_SCORES[playing]?.src ?? null;
      if (src !== prevSrc) {
        stopFile(nextBar);
        if (src) startFile(src, nextBar);
      }
    }
    if (playing < 0) {
      nextBar = now + 0.35;
      break;
    }
    const s = MOOD_SCORES[playing];
    if (!s.src && getSoundSettings().music && houseAudible()) scheduleBar(playing, bar, nextBar);
    bar++;
    nextBar += (60 / s.bpm) * 4;
  }
}

const timer = globalThis as unknown as { __mashterMusicTimer?: ReturnType<typeof setInterval> };
let started = false;
export function startMusic() {
  if (started) return;
  started = true;
  onAudioReady(() => {
    if (timer.__mashterMusicTimer) clearInterval(timer.__mashterMusicTimer);
    timer.__mashterMusicTimer = setInterval(tick, 110);
  });
}
