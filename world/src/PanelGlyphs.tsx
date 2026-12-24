import { memo, useMemo } from "react";
import { Line } from "@react-three/drei";

type P = [number, number];

const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 18): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

const wave = (y: number, amp: number, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = -1 + (2 * i) / n;
    return [x, y + Math.sin(x * Math.PI * 1.5) * amp];
  });

export type GlyphKind = "dusk" | "crystal" | "lagoon" | "flamingo" | "deep" | "party" | "neon" | "strip" | "sway" | "music";

export const MOOD_GLYPHS: GlyphKind[] = ["dusk", "crystal", "lagoon", "flamingo", "deep", "party"];
export const SWITCH_GLYPHS: GlyphKind[] = ["neon", "strip", "sway", "music"];

const SHAPES: Record<GlyphKind, P[][]> = {
  dusk: [[[-1, -0.45], [1, -0.45]], arc(0, -0.45, 0.62, 0, Math.PI), [[0, 0.45], [0, 0.95]], [[-0.62, 0.35], [-0.88, 0.62]], [[0.62, 0.35], [0.88, 0.62]]],
  crystal: [[[0, 1], [0.62, 0.3], [0, -1], [-0.62, 0.3], [0, 1]], [[-0.62, 0.3], [0.62, 0.3]], [[0, 1], [0, -1]]],
  lagoon: [wave(0.38, 0.22), wave(-0.32, 0.22), [[-0.25, -0.9], [0.25, -0.9]]],
  flamingo: [arc(0, 0.3, 0.42, 0, Math.PI * 2, 24), [[0, -1], [0, 1]], [[-0.55, -0.62], [0.55, -0.62]]],
  deep: [[[-0.9, 0.85], [0, 0.25], [0.9, 0.85]], [[-0.65, 0.2], [0, -0.3], [0.65, 0.2]], [[-0.38, -0.42], [0, -0.75], [0.38, -0.42]]],
  party: [[[0, -1], [0, 1]], [[-1, 0], [1, 0]], [[-0.6, -0.6], [0.6, 0.6]], [[-0.6, 0.6], [0.6, -0.6]], arc(0, 0, 0.3, 0, Math.PI * 2, 16)],
  neon: [[[-0.3, 1], [0.25, 0.12], [-0.2, 0.12], [0.35, -1]]],
  strip: [[[-0.85, -0.65], [0.85, -0.65], [0.85, 0.65], [-0.85, 0.65], [-0.85, -0.65]], [[-0.45, 0], [0.45, 0]]],
  sway: [arc(0, 0.9, 1.25, -Math.PI * 0.68, -Math.PI * 0.32), [[0, 0.9], [0, -0.35]], arc(0, -0.55, 0.2, 0, Math.PI * 2, 14)],
  music: [arc(-0.45, -0.62, 0.3, 0, Math.PI * 2, 16), [[-0.15, -0.62], [-0.15, 0.85], [0.6, 1], [0.6, -0.35]], arc(0.3, -0.35, 0.3, 0, Math.PI * 2, 16)],
};

export const PanelGlyph = memo(function PanelGlyph({ kind, size, color, lit, y }: { kind: GlyphKind; size: number; color: string; lit: boolean; y: number }) {
  const strokes = useMemo(() => SHAPES[kind].map((s) => s.map(([x, py]) => [x * size, py * size, 0] as [number, number, number])), [kind, size]);
  return (
    <group position={[0, y, 0.0015]}>
      {strokes.map((pts, i) => (
        <Line key={i} points={pts} color={lit ? color : "#7d6fae"} lineWidth={lit ? 1.8 : 1.2} toneMapped={!lit} transparent opacity={lit ? 1 : 0.75} />
      ))}
    </group>
  );
});
