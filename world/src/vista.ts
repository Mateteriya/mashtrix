import { getLayout, getPose, type LayoutId, type Pose } from "./layout";

/** Where the house stood when its windows were composed. */
export const HOUSE_HOME_X = 1.2;
export const HOUSE_HOME_Z = 4.6;
const LIFT = 2.14;

/**
 * A spot seen from the room. `deg` turns left from the back wall, so the left window is near 90
 * and the right one near -90. The object faces the house.
 */
const seen = (deg: number, dist: number, scale = 1, turn = 0, y = 0): Pose => {
  const a = (deg * Math.PI) / 180;
  return { x: HOUSE_HOME_X - Math.sin(a) * dist, y, z: HOUSE_HOME_Z - Math.cos(a) * dist, scale, yaw: a + turn };
};

/** The island as seen through the side windows of the house, in the house's original frame. */
export const VISTA_LAYOUT: Record<LayoutId, Pose> = {
  calm: { x: HOUSE_HOME_X, y: 0, z: HOUSE_HOME_Z, scale: 1, yaw: 0 },
  // Left window.
  observatory: seen(50, 11, 0.95),
  lighthouse: seen(68, 8.6, 0.95),
  lab: seen(88, 8.4, 1),
  note: seen(78, 4.6, 1.4),
  saturn: seen(78, 34, 5.5, 0, 5.6 + LIFT),
  // Right window.
  station: seen(-50, 6.8, 1, -0.35),
  core: seen(-68, 9.6, 0.95),
  library: seen(-88, 8.2, 0.96),
  plate: seen(-78, 4.8, 1.1),
  planet: seen(-78, 30, 3.4, 0, 5 + LIFT),
};

let on = false;

export function setVista(next: boolean) {
  on = next;
}

export function inVista() {
  return on;
}

export function scenePose(id: LayoutId) {
  return on ? VISTA_LAYOUT[id] : getPose(id);
}

export function sceneLayout() {
  return on ? VISTA_LAYOUT : getLayout();
}
