// Расстановка острова. Этот файл перезаписывает кнопка «Сохранить в код» в режиме «Расстановка».
import type { LayoutId, OverlayPose, Pose, StarPose } from "./layout";

export const SAVED_LAYOUT: Record<LayoutId, Pose> = {
  "lighthouse": { x: -4.119, y: 0, z: -5.1252, scale: 0.93, yaw: 0 },
  "observatory": { x: 2.09, y: 0, z: -2.63, scale: 0.88, yaw: 0 },
  "station": { x: 8.5405, y: 0, z: 7.3842, scale: 1.06, yaw: 0 },
  "calm": { x: 2.7729, y: 0, z: 8.7089, scale: 0.8344, yaw: -2.168 },
  "core": { x: -8.4671, y: 0, z: -1.0792, scale: 0.88, yaw: 1.424 },
  "library": { x: 9.9762, y: 0, z: 2.3722, scale: 0.96, yaw: -2.512 },
  "lab": { x: -4.2528, y: 0, z: 7.0281, scale: 1.07, yaw: 2.128 },
  "note": { x: 1.0172, y: 0, z: 2.5749, scale: 1.28, yaw: 0 },
  "plate": { x: 4.6899, y: 0, z: 4.1624, scale: 1.36, yaw: -0.28 },
  "saturn": { x: 2.56, y: 5.12, z: -16.15, scale: 5.95, yaw: 0 },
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
    "Cosmos of Hopes": { x: -0.0233, y: -0.069, scale: 1 },
    "SpySelf": { x: -0.0287, y: 0.2057, scale: 1 },
    "Мини-игры": { x: -0.0167, y: 0.2855, scale: 1 },
    "Музыкальный редактор": { x: 0, y: -0.0128, scale: 1 },
    "Up&Down": { x: -0.0389, y: -0.1849, scale: 1 },
    "ProText": { x: 0.0001, y: -0.0668, scale: 1 },
    "Mult-terra": { x: 0.0247, y: 0.0313, scale: 1 },
    "wantom": { x: 0.0054, y: 0.0358, scale: 1 },
  },
};
