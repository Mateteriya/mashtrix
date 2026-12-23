/** Bob of the floating house. `level` (0..1) is eased by the house; both the house and the camera read `swayAt` with the same clock, so they never drift by a frame. */
export const SWAY_AMP = 0.04;
export const SWAY = { level: 1 };

export function swayAt(time: number): number {
  return Math.sin(time * 0.8) * SWAY_AMP * SWAY.level;
}
