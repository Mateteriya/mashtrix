/** Viewport-space boxes of 3D objects, refreshed every frame, so the HTML layer can steer around them. */
export interface ScreenRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export const screenRects = new Map<string, ScreenRect>();
