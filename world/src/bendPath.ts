import type { ScreenRect } from "./screenRects";

export type Pt = [number, number];

const STEP = 14;
const ROUNDS = 6;

/**
 * A smooth polyline through `anchors` that keeps out of `rects`.
 * Each run of points caught inside a box leaves it on one shared side, so the line bends around
 * an obstacle instead of splitting across it.
 */
export function bendPath(anchors: Pt[], rects: ScreenRect[]): Pt[] {
  const pts: Pt[] = [];
  const fixed: boolean[] = [];
  for (let a = 0; a < anchors.length - 1; a++) {
    const [x1, y1] = anchors[a];
    const [x2, y2] = anchors[a + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / STEP));
    for (let k = 0; k < n; k++) {
      pts.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
      fixed.push(k === 0);
    }
  }
  pts.push([...anchors[anchors.length - 1]]);
  fixed.push(true);

  for (let round = 0; round < ROUNDS; round++) {
    pushOut(pts, fixed, rects);
    for (let pass = 0; pass < 3; pass++) smooth(pts, fixed);
  }
  pushOut(pts, fixed, rects);
  return pts;
}

function pushOut(pts: Pt[], fixed: boolean[], rects: ScreenRect[]) {
  for (const r of rects) {
    const inside = (p: Pt) => p[0] > r.l && p[0] < r.r && p[1] > r.t && p[1] < r.b;
    let i = 0;
    while (i < pts.length) {
      if (fixed[i] || !inside(pts[i])) { i++; continue; }
      let j = i;
      while (j < pts.length && !fixed[j] && inside(pts[j])) j++;
      const cost = [0, 0, 0, 0];
      for (let k = i; k < j; k++) {
        const [x, y] = pts[k];
        cost[0] += x - r.l;
        cost[1] += r.r - x;
        cost[2] += y - r.t;
        cost[3] += r.b - y;
      }
      const side = cost.indexOf(Math.min(...cost));
      for (let k = i; k < j; k++) {
        if (side === 0) pts[k][0] = r.l;
        else if (side === 1) pts[k][0] = r.r;
        else if (side === 2) pts[k][1] = r.t;
        else pts[k][1] = r.b;
      }
      i = j;
    }
  }
}

function smooth(pts: Pt[], fixed: boolean[]) {
  let prev: Pt = [...pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const cur: Pt = [...pts[i]];
    if (!fixed[i]) {
      pts[i][0] = cur[0] * 0.5 + (prev[0] + pts[i + 1][0]) * 0.25;
      pts[i][1] = cur[1] * 0.5 + (prev[1] + pts[i + 1][1]) * 0.25;
    }
    prev = cur;
  }
}
