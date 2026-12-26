import type * as THREE from 'three';
import { glslNumber as number, glslVector as vector } from './glsl.ts';

export const SLOT = {
  key: 'slot-lamps',
  half: 0.16,
  gain: 2.4,
  bar: [0.02, 0.021, 0.023],
  melts: [0.18, 0.6],
  pool: { colour: [1, 0.64, 0.33], gain: 0.85, reach: [0.5, 0.2], below: 1.3 },
} as const;

const { half, gain, bar, melts, pool } = SLOT;

export const slotMean = (every: number): number => Number((2 * half / every).toFixed(4));

export const slotPool = (height: number): string => `if (vMirage.y < ${number(pool.below)}) {
vec2 slotAway = vec2(max(abs(vCast.z) - ${number(half)}, 0.0) / ${number(pool.reach[0])}, (vMirage.y - ${number(height)}) / ${number(pool.reach[1])});
totalEmissiveRadiance += diffuseColor.rgb * ${vector(pool.colour)} * ${number(pool.gain)} * exp(-dot(slotAway, slotAway)) * uTurn;
}`;

export function slotLamps(material: THREE.MeshBasicMaterial, every: number): THREE.MeshBasicMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSlot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = position.z * length(instanceMatrix[2].xyz);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSlot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
float slotStep = max(fwidth(vSlot), 0.0005), slotLit = 1.0 - smoothstep(${number(half)} - slotStep * 0.5, ${number(half)} + slotStep * 0.5, abs(vSlot));
slotLit = mix(slotLit, ${number(slotMean(every))}, smoothstep(${melts.map(number).join(', ')}, slotStep));
diffuseColor.rgb = mix(${vector(bar)}, diffuseColor.rgb * ${number(gain)}, slotLit);`);
  };
  material.customProgramCacheKey = () => `${SLOT.key}-${every}`;
  return material;
}
