import { useMemo, type ComponentProps } from "react";
import { useThree } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";

class SoftSparklesMaterial extends THREE.ShaderMaterial {
  constructor() {
    super({
      uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float pixelRatio;
        uniform float time;
        attribute float size;
        attribute float speed;
        attribute float opacity;
        attribute vec3 noise;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          vec4 modelPosition = modelMatrix * vec4(position, 1.0);
          modelPosition.y += sin(time * speed + modelPosition.x * noise.x * 100.0) * 0.2;
          modelPosition.z += cos(time * speed + modelPosition.x * noise.y * 100.0) * 0.2;
          modelPosition.x += cos(time * speed + modelPosition.x * noise.z * 100.0) * 0.2;
          vec4 viewPosition = viewMatrix * modelPosition;
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = size * 25. * pixelRatio * (1.0 / -viewPosition.z);
          vColor = color;
          vOpacity = opacity;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vOpacity;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5));
          float strength = clamp(0.05 / max(d, 0.001) - 0.1, 0.0, 1.0) * smoothstep(0.5, 0.3, d);
          if (strength < 0.003) discard;
          gl_FragColor = vec4(vColor, strength * vOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
  get time() {
    return this.uniforms.time.value as number;
  }
  set time(v: number) {
    this.uniforms.time.value = v;
  }
}

/** drei Sparkles with alpha clamped to [0, 1]: the stock shader goes negative in the point corners and draws faint squares. */
export function SoftSparkles(props: ComponentProps<typeof Sparkles>) {
  const dpr = useThree((s) => s.viewport.dpr);
  const material = useMemo(() => new SoftSparklesMaterial(), []);
  material.uniforms.pixelRatio.value = dpr;
  return (
    <Sparkles {...props}>
      <primitive object={material} attach="material" />
    </Sparkles>
  );
}
