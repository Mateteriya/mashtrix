// ProText-style line history for portfolio text: every block remembers
// when it first appeared, when it last changed and how many times it changed.
import fs from "node:fs";

const words = (s) => new Set(String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.max(A.size, B.size);
}

export function loadHistory(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; }
}

export function saveHistory(file, history) {
  fs.writeFileSync(file, JSON.stringify(history, null, 1) + "\n");
}

// texts: ordered block texts of one source file. Returns meta per block and updates history in place.
export function trackBlocks(history, key, texts, today) {
  const old = history[key] ?? [];
  const used = new Set();
  const metas = texts.map((text, idx) => {
    let hit = old.findIndex((o, j) => !used.has(j) && o.text === text);
    if (hit >= 0) { used.add(hit); return { ...old[hit] }; }
    let best = -1, bestScore = 0.45;
    old.forEach((o, j) => {
      if (used.has(j)) return;
      const score = similarity(o.text, text) - Math.abs(j - idx) * 0.01;
      if (score > bestScore) { bestScore = score; best = j; }
    });
    if (best >= 0) {
      used.add(best);
      const o = old[best];
      return { text, born: o.born, edited: today, edits: o.edits + 1 };
    }
    return { text, born: today, edited: today, edits: 0 };
  });
  history[key] = metas;
  return metas;
}
