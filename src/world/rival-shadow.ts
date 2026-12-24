import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import type { CarHull } from '../../sim/world/car-hull.ts';
import type { RivalNote } from './rival-pack.ts';

export const FOOT_SHADOW = {
  size: [3.2, 5.8],
  texels: [96, 176],
  corner: 0.4,
  gap: 0.13,
  flank: 0.4,
  tyre: { half: [0.15, 0.09], height: 0.24 },
  border: 0.3,
} as const;

export const FOOT_BY_DAY = { curve: [0.24, 1.06] } as const;

type Outline = Pick<CarHull, 'front' | 'rear' | 'halfWidth'>;

const covered = (away: number, height: number): number => 0.5 * (1 - away / Math.hypot(away, height));

function outside(x: number, z: number, wide: number, long: number, corner: number): number {
  const across = Math.abs(x) - wide + corner, along = Math.abs(z) - long + corner;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0) - corner;
}

export function footShade(x: number, z: number, { front, rear, halfWidth }: Outline, hubs: RivalNote['hubs']): number {
  const { corner, gap, flank, tyre, size: [wide, long], border } = FOOT_SHADOW, body = outside(x, z - (front + rear) / 2, halfWidth, (front - rear) / 2, corner);
  let light = 1 - covered(body, body > 0 ? flank : gap);
  for (const [hubX, , hubZ] of [hubs.front, hubs.rear]) light *= 1 - covered(outside(Math.abs(x) - Math.abs(hubX), z - hubZ, ...tyre.half, 0), tyre.height);
  return (1 - light) * smoothstep(0, border, Math.min(wide / 2 - Math.abs(x), long / 2 - Math.abs(z)));
}

export function footShadow(outline: Outline, hubs: RivalNote['hubs']): THREE.DataTexture {
  const { size: [wide, long], texels: [across, down] } = FOOT_SHADOW, data = new Uint8Array(across * down * 4);
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) data[(row * across + column) * 4 + 3] = Math.round(footShade(((column + 0.5) / across - 0.5) * wide, (0.5 - (row + 0.5) / down) * long, outline, hubs) * 255);
  }
  const texture = new THREE.DataTexture(data, across, down);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export interface FootMaterial {
  readonly material: THREE.MeshBasicMaterial;
  setDay(day: number): void;
}

export function footMaterial(map: THREE.Texture, opacity: number): FootMaterial {
  const byDay = { value: 0 };
  const material = new THREE.MeshBasicMaterial({
    map, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    blendEquationAlpha: THREE.ReverseSubtractEquation, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.OneFactor,
  });
  material.customProgramCacheKey = () => 'foot-by-day';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFootDay = byDay;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFootDay;')
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.a = mix(diffuseColor.a, smoothstep(${FOOT_BY_DAY.curve.join(', ')}, diffuseColor.a), uFootDay);`);
  };
  return {
    material,
    setDay(day) {
      byDay.value = day;
      material.blendAlpha = day;
      material.blending = day > 0 ? THREE.CustomBlending : THREE.NormalBlending;
    },
  };
}
