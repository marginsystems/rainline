import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import type { CarHull } from '../../sim/world/car-hull.ts';
import type { RivalNote } from './rival-pack.ts';

export const FOOT_SHADOW = {
  size: [3.2, 5.8],
  texels: [160, 288],
  corner: 0.4,
  gap: 0.13,
  flank: 0.5,
  wide: 0.8,
  tyre: { half: [0.15, 0.09], height: 0.24 },
  print: { half: [0.17, 0.13], height: 0.05 },
  border: 0.3,
} as const;

export const FOOT_BY_DAY = { wide: [0.12, 0.5], shade: 0.6, print: [0.68, 0.86], core: 0.33 } as const;
export const FOOT_BY_NIGHT = 1.22;

type Outline = Pick<CarHull, 'front' | 'rear' | 'halfWidth'>;

const covered = (away: number, height: number): number => 0.5 * (1 - away / Math.hypot(away, height));

function outside(x: number, z: number, wide: number, long: number, corner: number): number {
  const across = Math.abs(x) - wide + corner, along = Math.abs(z) - long + corner;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0) - corner;
}

export function footShade(x: number, z: number, { front, rear, halfWidth }: Outline, hubs: RivalNote['hubs']): number {
  const { corner, gap, flank, tyre, print, size: [across, long], border } = FOOT_SHADOW, body = outside(x, z - (front + rear) / 2, halfWidth, (front - rear) / 2, corner);
  let light = 1 - covered(body, body > 0 ? flank : gap), printed = 1;
  for (const [hubX, , hubZ] of [hubs.front, hubs.rear]) {
    const aside = Math.abs(x) - Math.abs(hubX), ahead = z - hubZ;
    light *= 1 - covered(outside(aside, ahead, ...tyre.half, 0), tyre.height);
    printed *= 1 - covered(outside(aside, ahead, ...print.half, 0), print.height);
  }
  return (1 - (1 - (1 - light) * FOOT_SHADOW.wide) * printed) * smoothstep(0, border, Math.min(across / 2 - Math.abs(x), long / 2 - Math.abs(z)));
}

export function footShadow(outline: Outline, hubs: RivalNote['hubs']): THREE.DataTexture {
  const { size: [wide, long], texels: [across, down] } = FOOT_SHADOW, data = new Uint8Array(across * down * 4);
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across / 2; column++) {
      const shade = Math.round(footShade(((column + 0.5) / across - 0.5) * wide, (0.5 - (row + 0.5) / down) * long, outline, hubs) * 255);
      data[(row * across + column) * 4 + 3] = shade;
      data[((row + 1) * across - 1 - column) * 4 + 3] = shade;
    }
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
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.a = mix(min(diffuseColor.a * ${FOOT_BY_NIGHT}, opacity), smoothstep(${FOOT_BY_DAY.wide.join(', ')}, diffuseColor.a) * ${FOOT_BY_DAY.shade} + smoothstep(${FOOT_BY_DAY.print.join(', ')}, diffuseColor.a) * ${FOOT_BY_DAY.core}, uFootDay);`);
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
