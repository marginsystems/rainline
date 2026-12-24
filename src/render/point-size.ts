import type * as THREE from 'three';

export const POINT_SCALE: THREE.IUniform<number> = { value: 1 };
export const HELD_PIXELS = 2;

export const POINT_GLSL = `uniform float uPointScale;
float pointSize(float pixels){
  float drawn = pixels * uPointScale, held = uPointScale < 1.0 ? max(drawn, ${HELD_PIXELS.toFixed(1)}) : drawn, share = drawn / held;
  gl_PointSize = held;
  return share * share;
}`;

export function shrinkPoints<Result>(scale: number, draw: () => Result): Result {
  const before = POINT_SCALE.value;
  POINT_SCALE.value = scale;
  try {
    return draw();
  } finally {
    POINT_SCALE.value = before;
  }
}
