import * as THREE from "three";

const vert = `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Площадка плотнее у объекта и прозрачнее к краю. Отражения воды остаются видны. */
export function makePadFade(color: string, inner: number, outer: number, near = 0.42, far = 0.06) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uInner: { value: inner },
      uOuter: { value: outer },
      uNear: { value: near },
      uFar: { value: far },
    },
    vertexShader: vert,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uInner;
      uniform float uOuter;
      uniform float uNear;
      uniform float uFar;
      varying vec3 vLocal;
      void main() {
        float d = length(vLocal.xz);
        float t = smoothstep(mix(uInner, uOuter, 0.78), uOuter, d);
        gl_FragColor = vec4(uColor, mix(uNear, uFar, t));
      }
    `,
  });
}

export function makeYardFade(color: string, halfW: number, halfD: number, near = 0.4, far = 0.06) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uHalf: { value: new THREE.Vector2(halfW, halfD) },
      uNear: { value: near },
      uFar: { value: far },
    },
    vertexShader: vert,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec2 uHalf;
      uniform float uNear;
      uniform float uFar;
      varying vec3 vLocal;
      void main() {
        float d = max(abs(vLocal.x) / max(uHalf.x, 0.001), abs(vLocal.z) / max(uHalf.y, 0.001));
        float t = smoothstep(0.72, 1.0, d);
        gl_FragColor = vec4(uColor, mix(uNear, uFar, t));
      }
    `,
  });
}
