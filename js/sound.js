// Sounds made in the Up&Down studio, plus two of its synth voices ported
// from src/audio/lab/renderVoice.ts. Silent until the visitor turns sound on.
(function () {
  const KEY = "pf-sound";
  const base = document.body.dataset.base || "";
  let ctx = null;
  const buffers = {};

  const enabled = () => localStorage.getItem(KEY) === "1";

  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  async function load(name) {
    if (buffers[name]) return buffers[name];
    const res = await fetch(`${base}audio/${name}.wav`);
    buffers[name] = await audio().decodeAudioData(await res.arrayBuffer());
    return buffers[name];
  }

  function playBuffer(buf, gain = 0.5) {
    const c = audio();
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = gain;
    src.buffer = buf;
    src.connect(g).connect(c.destination);
    src.start();
  }

  async function play(name, gain = 0.45, force = false) {
    if (!enabled() && !force) return;
    try { playBuffer(await load(name), gain); } catch { /* file:// or decode failure: stay silent */ }
  }

  // ---- synth voices (same formulas as the studio) ----
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  function env(t, attack, decay, sustain, release, dur) {
    if (t < 0) return 0;
    if (t < attack) return attack <= 0 ? 1 : t / attack;
    if (t < attack + decay) return 1 - ((t - attack) / Math.max(1e-6, decay)) * (1 - sustain);
    if (t < dur - release) return sustain;
    if (t < dur) return sustain * (1 - (t - (dur - release)) / Math.max(1e-6, release));
    return 0;
  }
  function fitAdsr(dur, attack, release) {
    const d = Math.max(0.05, dur);
    let atk = Math.max(0.001, attack), rel = Math.max(0.02, release);
    const maxSum = d * 0.8;
    if (atk + rel > maxSum) { const s = maxSum / (atk + rel); atk *= s; rel *= s; }
    return { atk, rel };
  }
  const decayFor = (t, dur, rate) => Math.exp(-t * rate * (0.55 / Math.max(0.08, dur)));

  function rhodes(freq, sr, n, p) {
    const out = new Float32Array(n);
    const { atk, rel } = fitAdsr(p.duration, 0.002, 0.3);
    const tremHz = 4.2 + p.depth * 2.8, tremAmt = 0.04 + p.depth * 0.14;
    const cutoff = 900 + p.brightness * 2800 + p.presence * 900;
    const rc = 1 / (2 * Math.PI * cutoff), dt = 1 / sr, k = dt / (rc + dt);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const a = env(t, atk, Math.min(0.28 + p.depth * 0.2, p.duration * 0.4), 0.32 + p.depth * 0.12, rel, p.duration) * 0.4 * p.volume;
      const trem = 1 + tremAmt * Math.sin(2 * Math.PI * tremHz * t);
      const tine = Math.sin(2 * Math.PI * freq * t);
      const bell = (0.35 + p.brightness * 0.35) * Math.sin(2 * Math.PI * freq * 2 * t) * decayFor(t, p.duration, 2.1);
      const air = (0.08 + p.presence * 0.12) * Math.sin(2 * Math.PI * freq * 3.01 * t) * decayFor(t, p.duration, 4.5);
      const bark = (0.06 + p.presence * 0.1) * Math.sin(2 * Math.PI * freq * 7.2 * t) * Math.exp(-t * 28);
      lp += k * ((tine * 0.7 + bell + air + bark) * a * trem - lp);
      out[i] = Math.tanh(lp * 0.95);
    }
    return out;
  }

  function bell(freq, sr, n, p) {
    const out = new Float32Array(n);
    const { atk, rel } = fitAdsr(p.duration, 0.004, 0.4);
    const decay = Math.min(0.22, p.duration * 0.32);
    const modIdx = 0.35 + p.depth * 0.9 + p.brightness * 0.35;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const a = env(t, atk, decay, 0.28 + p.depth * 0.14, rel, p.duration) * 0.42 * p.volume;
      const mod = Math.sin(2 * Math.PI * freq * 2 * t) * modIdx * decayFor(t, p.duration, 2.2 + (1 - p.depth));
      const fund = Math.sin(2 * Math.PI * freq * t + mod * 0.35);
      const h2 = (0.18 + p.brightness * 0.12) * Math.sin(2 * Math.PI * freq * 2.005 * t) * decayFor(t, p.duration, 2.4);
      const h3 = (0.06 + p.brightness * 0.08) * Math.sin(2 * Math.PI * freq * 2.99 * t) * decayFor(t, p.duration, 3.5);
      out[i] = Math.tanh((fund + h2 + h3) * a * 1.15);
    }
    return out;
  }

  function space(samples, sr, wet) {
    const out = new Float32Array(samples.length);
    const d1 = Math.floor(0.023 * sr), d2 = Math.floor(0.037 * sr);
    for (let i = 0; i < samples.length; i++) {
      const e1 = i >= d1 ? samples[i - d1] : 0, e2 = i >= d2 ? samples[i - d2] : 0;
      out[i] = samples[i] * (1 - wet * 0.38) + (e1 * 0.5 + e2 * 0.35) * (0.55 + wet * 0.7);
    }
    return out;
  }

  const VOICES = { rhodes, bell };
  const noteCache = {};

  function note(midi, voice = "rhodes", velocity = 0.8) {
    const c = audio();
    const key = `${voice}:${midi}`;
    if (!noteCache[key]) {
      const p = { duration: voice === "bell" ? 1.1 : 1.4, depth: 0.55, brightness: 0.62, presence: 0.48, volume: 0.8 };
      const sr = c.sampleRate;
      const n = Math.floor(sr * (p.duration + 0.25));
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const data = space(VOICES[voice](freq, sr, Math.floor(sr * p.duration), p).slice(), sr, 0.25);
      const padded = new Float32Array(n);
      padded.set(data.subarray(0, Math.min(n, data.length)));
      const buf = c.createBuffer(1, n, sr);
      buf.copyToChannel(padded, 0);
      noteCache[key] = buf;
    }
    playBuffer(noteCache[key], 0.35 + velocity * 0.5);
  }

  window.pfSound = {
    enabled,
    set(on) { localStorage.setItem(KEY, on ? "1" : "0"); if (on) audio(); },
    play,
    note,
  };
})();
