// Расстановка острова. Этот файл перезаписывает кнопка «Сохранить в код» в режиме «Расстановка».
import type { LayoutId, OverlayPose, Pose, StarPose } from "./layout";

export const SAVED_LAYOUT: Record<LayoutId, Pose> = {
  "lighthouse": { x: -4.119, y: 0, z: -5.1252, scale: 0.93, yaw: 0 },
  "observatory": { x: 0.6814, y: 0, z: -4.4862, scale: 0.88, yaw: 0 },
  "station": { x: 9.8859, y: 0, z: 7.3682, scale: 1.06, yaw: 0 },
  "calm": { x: 3.4557, y: 0, z: 8.7992, scale: 0.8344, yaw: -2.24 },
  "core": { x: -8.2002, y: 0, z: -2.6522, scale: 0.88, yaw: 1.424 },
  "library": { x: 8.2363, y: 0, z: -0.3233, scale: 0.96, yaw: -2.512 },
  "lab": { x: -5.3308, y: 0, z: 5.8115, scale: 1.07, yaw: 2.128 },
  "note": { x: 0.2075, y: 0, z: 2.326, scale: 1.28, yaw: 0 },
  "plate": { x: 4.6899, y: 0, z: 4.1624, scale: 1.36, yaw: -0.28 },
  "saturn": { x: 0.918, y: 5.12, z: -21.0505, scale: 3.3484, yaw: 0 },
  "planet": { x: 32, y: 6, z: -48, scale: 3, yaw: 0 },
};

/** Сдвиги надписей в долях экрана, масштаб и поворот в градусах. */
export const SAVED_OVERLAYS: Record<string, OverlayPose> = {
  "hero.title": { x: 0.1589, y: -0.018, scale: 1.0369, rotate: 0 },
  "hero.lead": { x: 0.1202, y: -0.2769, scale: 1, rotate: 0 },
  "hero.kicker": { x: -0.0419, y: -0.0171, scale: 1, rotate: 0 },
};

/** Сдвиги звёзд в долях экрана и их масштаб, по хранилищам созвездий. */
export const SAVED_STARS: Record<string, Record<string, StarPose>> = {
  "mashter.stars.v6": {
    "Cosmos of Hopes": { x: 0.03, y: -0.0297, scale: 1 },
    "SpySelf": { x: -0.0161, y: -0.2727, scale: 1 },
    "Мини-игры": { x: -0.0166, y: 0.2331, scale: 1 },
    "Музыкальный редактор": { x: -0.0031, y: -0.0813, scale: 1 },
    "Up&Down": { x: -0.0465, y: -0.202, scale: 1 },
    "ProText": { x: 0.0257, y: -0.091, scale: 1 },
    "Mult-terra": { x: 0.0894, y: -0.0242, scale: 1 },
    "wantom": { x: 0.0219, y: 0.0025, scale: 1 },
  },
};
