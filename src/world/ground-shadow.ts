import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';

export const GROUND_SHADOW = {
  size: [64, 128],
  spread: [1.3, 1.14],
  corner: 1.1,
  within: 1.25,
  opacity: 0.9,
} as const;

export function groundShadeAt(across: number, along: number): number {
  const { spread, corner, within } = GROUND_SHADOW, border = (value: number, over: number): number => (Math.abs(value) - 1 / over) / (1 - 1 / over) + corner;
  const x = border(across, spread[0]), z = border(along, spread[1]), outside = Math.hypot(Math.max(x, 0), Math.max(z, 0)) + Math.min(Math.max(x, z), 0) - corner;
  return 1 - smoothstep(-within, 1, outside);
}

export function groundShadowSheet(): Uint8Array<ArrayBuffer> {
  const [wide, high] = GROUND_SHADOW.size, data = new Uint8Array(wide * high * 4);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) data[(y * wide + x) * 4 + 3] = Math.round(groundShadeAt((x + 0.5) / wide * 2 - 1, (y + 0.5) / high * 2 - 1) * 255);
  return data;
}

export function groundShadowTexture(): THREE.DataTexture {
  const [wide, high] = GROUND_SHADOW.size, texture = new THREE.DataTexture(groundShadowSheet(), wide, high);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
