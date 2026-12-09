import * as THREE from 'three';
import type { Road } from '../../../sim/world/roads.ts';
import { TOWN } from '../../../sim/world/town.ts';
import { seededRandom } from '../random.ts';

export const SIDEWALK_WEAR = {
  atlasUrl: 'textures/sidewalk-wear.webp',
  edgesUrl: 'textures/sidewalk-edges.webp',
  cells: 4,
  slabWidth: TOWN.sidewalkWidth,
  edgeBand: 0.8,
  edgeTile: 24,
  edgeStagger: 0.37,
  soilTint: [0.5, 0.4, 0.28],
  soilStrength: 1,
  grimeTint: [0.52, 0.51, 0.49],
  grimeStrength: 0.65,
  seedSlots: 16,
  seedMetres: 64,
  apronShift: 100,
  cellInset: 0.003,
  contrast: 1.6,
  jointWander: 0.56,
  jointTilt: 0.024,
  slabTone: [0.86, 1.04],
} as const;

export function walkSeedOffset(road: Road, side: number): number {
  const first = road.samples[0];
  if (!first) return 0;
  const random = seededRandom(Math.imul(Math.round(first.x), 73856093) ^ Math.imul(Math.round(first.z), 19349663) ^ (side > 0 ? 0x5a : 0xa5));
  return Math.floor(random() * SIDEWALK_WEAR.seedSlots) * SIDEWALK_WEAR.seedMetres;
}

function loadTexture(url: string, color: boolean, repeatAlong: boolean): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  if (repeatAlong) texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

let shared: { uWearAtlas: THREE.IUniform<THREE.Texture>; uWearEdges: THREE.IUniform<THREE.Texture> } | undefined;

export function wearUniforms(): { uWearAtlas: THREE.IUniform<THREE.Texture>; uWearEdges: THREE.IUniform<THREE.Texture> } {
  shared ??= {
    uWearAtlas: { value: loadTexture(SIDEWALK_WEAR.atlasUrl, true, false) },
    uWearEdges: { value: loadTexture(SIDEWALK_WEAR.edgesUrl, false, true) },
  };
  return shared;
}

const glslFloat = (value: number): string => value.toFixed(4);
const glslColor = (rgb: readonly number[]): string => `vec3(${rgb.map(glslFloat).join(', ')})`;

export const WEAR_UNIFORMS_GLSL = `uniform sampler2D uWearAtlas;
uniform sampler2D uWearEdges;
float sidewalkHash(float index) { return fract(sin(index * 12.9898 + 4.1414) * 43758.5453); }`;

export function wearGlsl(tileMetres: number, curbWidth: number): string {
  const w = SIDEWALK_WEAR;
  const cells = glslFloat(w.cells);
  return `float wearAcross = vMapUv.x * ${glslFloat(tileMetres)};
float wearAlong = vMapUv.y * ${glslFloat(tileMetres)};
float apron = step(${glslFloat(w.apronShift / 2)}, wearAcross);
wearAcross -= apron * ${glslFloat(w.apronShift)};
float seam = jointRow * period + jointOffset + across * jointTilt;
float slabIndex = jointRow - step(along, seam);
float nextIndex = slabIndex + 1.0;
float slabStart = slabIndex * period + (sidewalkHash(slabIndex) - 0.5) * ${glslFloat(w.jointWander)};
float slabEnd = nextIndex * period + (sidewalkHash(nextIndex) - 0.5) * ${glslFloat(w.jointWander)};
slabStart += wearAcross * (sidewalkHash(slabIndex + 371.0) - 0.5) * ${glslFloat(w.jointTilt)};
slabEnd += wearAcross * (sidewalkHash(nextIndex + 371.0) - 0.5) * ${glslFloat(w.jointTilt)};
float slabPick = sidewalkHash(slabIndex);
float slabCell = floor(slabPick * ${glslFloat(w.cells * w.cells)});
float slabV = clamp((wearAlong - slabStart) / (slabEnd - slabStart), 0.0, 1.0);
slabV = mix(slabV, 1.0 - slabV, step(0.5, fract(slabPick * 13.7)));
float slabSpan = wearAcross / ${glslFloat(w.slabWidth)};
float slabU = 1.0 - abs(mod(slabSpan, 2.0) - 1.0);
vec2 slabUv = (vec2(mod(slabCell, ${cells}), floor(slabCell / ${cells})) + clamp(vec2(slabU, slabV), ${glslFloat(w.cellInset)}, ${glslFloat(1 - w.cellInset)})) / ${cells};
vec2 slabFlow = vec2(slabSpan, wearAlong / period) / ${cells};
vec3 wear = pow(max(textureGrad(uWearAtlas, slabUv, dFdx(slabFlow), dFdy(slabFlow)).rgb, 0.0), vec3(${glslFloat(w.contrast)}));
vec2 soilAt = vec2((${glslFloat(w.slabWidth)} - wearAcross) / ${glslFloat(w.edgeBand)}, wearAlong / ${glslFloat(w.edgeTile)});
vec2 curbAt = vec2((wearAcross - ${glslFloat(curbWidth)}) / ${glslFloat(w.edgeBand)}, wearAlong / ${glslFloat(w.edgeTile)} + ${glslFloat(w.edgeStagger)});
float soil = textureGrad(uWearEdges, vec2(clamp(soilAt.x, 0.0, 1.0), soilAt.y), dFdx(soilAt), dFdy(soilAt)).r * (1.0 - apron);
float grime = textureGrad(uWearEdges, vec2(clamp(curbAt.x, 0.0, 1.0), curbAt.y), dFdx(curbAt), dFdy(curbAt)).g * (1.0 - apron);
wear *= mix(vec3(1.0), ${glslColor(w.soilTint)}, soil * ${glslFloat(w.soilStrength)});
wear *= mix(vec3(1.0), ${glslColor(w.grimeTint)}, grime * ${glslFloat(w.grimeStrength)});
diffuseColor.rgb *= wear * mix(${w.slabTone.map(glslFloat).join(', ')}, slabPick);`;
}
