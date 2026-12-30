

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface SaturnProps {
  position: [number, number, number];
  scale?: number;
  rotationSpeed?: number;
  tone?: "gold" | "lilac";
  /** Keeps the ring hues from burning out to white on small screens. */
  soft?: boolean;
}

function softRing(hex: number) {
  const c = new THREE.Color(hex);
  const hsl = c.getHSL({ h: 0, s: 0, l: 0 });
  c.setHSL(hsl.h, Math.max(hsl.s, 0.9), Math.min(hsl.l, 0.55));
  const luma = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.multiplyScalar(Math.min(1.4, 0.6 / Math.max(luma, 0.01)));
}

/**
 * Сатурн с кольцами
 * 
 * Декоративный элемент - планета Сатурн с кольцами
 */
export default function Saturn({
  position,
  scale = 1,
  rotationSpeed = 0.1,
  tone = "gold",
  soft = false,
}: SaturnProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringsRef = useRef<THREE.Group>(null);
  const lilac = tone === "lilac";

  const planetColor = new THREE.Color(lilac ? 0x6d3dff : 0xfad5a5);
  const ringColor = new THREE.Color(lilac ? 0xff2bd6 : 0xd4a574);
  const glowColor = new THREE.Color(lilac ? 0x7a5cff : 0xffd700);

  // Размеры
  const planetRadius = 0.5 * scale;
  const ringInnerRadius = planetRadius * (lilac ? 1.42 : 1.35);
  const ringOuterRadius = planetRadius * (lilac ? 2.38 : 2.2);
  const innerRim = lilac ? planetRadius * 1.28 : ringInnerRadius * 0.85;
  const outerRim = lilac ? planetRadius * 2.54 : ringOuterRadius * 1.1;
  const ringThickness = 0.02 * scale;

  // Анимация вращения
  useFrame((state) => {
    if (!groupRef.current || !ringsRef.current) return;

    const time = state.clock.getElapsedTime();

    // Вращение планеты
    if (groupRef.current) {
      groupRef.current.rotation.y = time * rotationSpeed;
    }

    // Кольца не вращаются отдельно - вращаются вместе с планетой
  });

  return (
    <group 
      ref={groupRef} 
      position={[position[0], position[1], position[2]]}
      rotation={[0, 0, Math.PI / 10]} // Наклон оси планеты (18 градусов по оси Z)
    >
      {/* Основная планета (сфера) */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[planetRadius, 32, 32]} />
        <meshStandardMaterial
          color={planetColor}
          emissive={glowColor}
          emissiveIntensity={lilac ? 0.42 : 0.2}
          metalness={lilac ? 0.18 : 0.3}
          roughness={lilac ? 0.42 : 0.7}
        />
      </mesh>

      {/* Полосы на планете - неоновые цвета прямо на поверхности планеты */}
      {Array.from({ length: 9 }).map((_, i) => {
        const y = (i - 4) * (planetRadius * 0.2);
        // Вычисляем радиус сферы на этой высоте Y (планета сужается к полюсам)
        const horizontalRadius = Math.sqrt(planetRadius * planetRadius - y * y);
        // Неоновые цвета для полос Сатурна - яркие, светящиеся
        const colors = lilac
          ? [0xc4b5fd, 0x6d4dff, 0x4f7dff, 0x8b6cff, 0xa78bfa, 0x4f46e5, 0x818cf8, 0x67e8f9, 0x9d8cff]
          : [
          0xffd700, // Неоновый золотой
          0xffa500, // Неоновый оранжевый
          0xffeb3b, // Неоновый желтый
          0xffd700, // Неоновый золотой
          0xffa500, // Неоновый оранжевый (центральный)
          0xffeb3b, // Неоновый желтый
          0xffd700, // Неоновый золотой
          0xffa500, // Неоновый оранжевый
          0xffeb3b, // Неоновый желтый
        ];
        // Толщина полос - некоторые толще для неоднородности
        const thicknesses = [
          0.005, // Тонкая
          0.012, // Толстая
          0.005, // Тонкая
          0.010, // Средняя
          0.015, // Толстая (центральная)
          0.005, // Тонкая
          0.010, // Средняя
          0.005, // Тонкая
          0.012, // Толстая
        ];
        // Ширина полосы
        const bandWidth = planetRadius * thicknesses[i] * 2;
        // Создаем очень тонкий сферический слой с неоновым цветом - полоса прямо на поверхности планеты
        // Используем sphereGeometry с ограниченным углом theta для создания полосы на определенной высоте
        const thetaStart = Math.acos((y - bandWidth * 0.5) / planetRadius);
        const thetaEnd = Math.acos((y + bandWidth * 0.5) / planetRadius);
        const thetaLength = thetaStart - thetaEnd;
        return (
          <mesh key={`band-${i}`} position={[0, 0, 0]}>
            <sphereGeometry args={[planetRadius * 1.001, 32, 16, 0, Math.PI * 2, thetaStart, thetaLength]} />
            <meshStandardMaterial
              color={colors[i]}
              emissive={colors[i]}
              emissiveIntensity={lilac ? 1.35 : 0.8}
              metalness={0.1}
              roughness={0.3}
              transparent
              opacity={lilac ? 0.88 : 0.6}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}

      {/* Легкое свечение вокруг планеты - рендерится ДО колец */}
      <mesh position={[0, 0, 0]} renderOrder={-1}>
        <sphereGeometry args={[planetRadius * 1.05, 16, 16]} />
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={lilac ? 0.28 : 0.1}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Кольца Сатурна */}
      <group ref={ringsRef} renderOrder={1}>
        {/* Основное кольцо - состоит из множества вложенных колец с разными оттенками */}
        {(() => {
          const lilacBands = [
            { color: 0x3a14ff, w: 0.46 },
            { color: 0x00eaff, w: 1.34 },
            { color: 0x7428ff, w: 0.13 },
            { color: 0xff24d6, w: 0.9 },
            { color: 0x1638ff, w: 0.15 },
            { color: 0xd8b8ff, w: 0.64 },
            { color: 0x55d4ff, w: 0.11 },
            { color: 0x2a10ff, w: 1.26 },
            { color: 0x8e32ff, w: 0.2 },
            { color: 0x00d6ff, w: 0.94 },
            { color: 0xff36e8, w: 0.12 },
            { color: 0x2254ff, w: 0.72 },
            { color: 0xceb0ff, w: 0.16 },
            { color: 0x3412ff, w: 1.12 },
            { color: 0x6cdcff, w: 0.1 },
            { color: 0x7c2aff, w: 0.5 },
            { color: 0x1234ff, w: 1.02 },
            { color: 0xe4c8ff, w: 0.14 },
            { color: 0x00c4ff, w: 0.56 },
            { color: 0x4618ff, w: 0.4 },
            { color: 0xff2cde, w: 0.34 },
            { color: 0x0e28ff, w: 0.13 },
            { color: 0x5a1eff, w: 0.86 },
            { color: 0x3ed2ff, w: 0.18 },
            { color: 0x3010ff, w: 0.48 },
            { color: 0xd4b6ff, w: 0.19 },
          ];
          const goldBands = [0xd4a574, 0xc9a882, 0xdeb887, 0xe6c89a, 0xd4a574, 0xc9a882, 0xdeb887, 0xe6c89a].map((color) => ({ color, w: 1 }));
          const bands = lilac ? lilacBands : goldBands;
          const weight = bands.reduce((sum, band) => sum + band.w, 0);
          let cursor = ringInnerRadius;
          return bands.map((band, ringIndex) => {
            const innerR = cursor;
            const outerR = cursor + ((ringOuterRadius - ringInnerRadius) * band.w) / weight;
            cursor = outerR;
            const currentColor = band.color;
            return (
            <mesh key={`main-ring-${ringIndex}`} rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[innerR, outerR, 64]} />
              {soft ? <meshBasicMaterial color={softRing(currentColor)} side={THREE.DoubleSide} toneMapped={false} /> : <meshStandardMaterial
                color={currentColor}
                emissive={lilac ? currentColor : glowColor}
                emissiveIntensity={lilac ? 1.72 : 0.1}
                metalness={0.05}
                roughness={0.35}
                transparent
                opacity={1}
                toneMapped
                side={THREE.DoubleSide}
              />}
            </mesh>
            );
          });
        })()}

        {/* Внутреннее кольцо (более темное) - отодвинуто дальше от планеты */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[innerRim, ringInnerRadius, 64]} />
          <meshStandardMaterial
            color={lilac ? "#3a18ff" : "#b8956a"}
            emissive={lilac ? "#3a18ff" : glowColor}
            emissiveIntensity={soft ? 0.7 : lilac ? 1.05 : 0.05}
            metalness={0.2}
            roughness={0.45}
            toneMapped
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Внешнее тонкое кольцо */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[ringOuterRadius, outerRim, 64]} />
          <meshStandardMaterial
            color={lilac ? "#4a22ff" : ringColor}
            emissive={lilac ? "#4a22ff" : glowColor}
            emissiveIntensity={soft ? 0.9 : lilac ? 1.45 : 0.15}
            metalness={0.08}
            roughness={0.32}
            toneMapped
            side={THREE.DoubleSide}
          />
        </mesh>

      </group>
    </group>
  );
}
