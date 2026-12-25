import * as THREE from 'three';
import { createWrapUniforms, LIVERIES, loadWrap, wrapGlsl, type Livery, type LiveryId } from './car-livery.ts';
import { createMarkUniforms, MARKS_GLSL, placeMarks } from './car-marks.ts';
import type { Dressing } from './car-coat.ts';

export const FLAKE = {
  size: 0.0011,
  tilt: 0.6,
  pixels: 1.6,
  fade: 0.9,
  quiet: 0.3,
  lively: 1.7,
  tight: 18,
} as const;

export const METAL_BY_DAY = {
  solid: 0.16, gain: 6, pearl: 0.2, most: 0.92, rough: 0.27, pigment: 0.9, edge: 0.6,
  candy: [0.5, 0.85],
  plain: { gain: 1.5, most: 0.55, rough: 0.34 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const FLAKE_GLSL = `
uniform mat3 normalMatrix;
vec3 flakeHash(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) - 0.5;
}
vec3 flakeTilt(vec3 p, float pixel){
  float level = max(log2(max(pixel * ${glsl(FLAKE.pixels)} / ${glsl(FLAKE.size)}, 1.0)), 0.0);
  float low = floor(level), blend = level - low;
  float size = ${glsl(FLAKE.size)} * exp2(low);
  vec3 near = flakeHash(floor(p / size) + 71.0), far = flakeHash(floor(p / (size * 2.0)) + 71.0);
  return (near * (1.0 - blend) + far * blend) * ${glsl(FLAKE.tilt)} * exp2(-level * ${glsl(FLAKE.fade)});
}`;

const SURFACE = `
vec3 restAcross = dFdx(vRest), restDown = dFdy(vRest);
vec3 wrapColour;
vec2 wrapSheen;
if (uWrapLayers > 0) wrapAt(vRest, restAcross, restDown, wrapColour, wrapSheen);
else { wrapColour = uInk[0].rgb; wrapSheen = uInkSheen[0]; }
stampMarks(vRest, restAcross, restDown, normalize(vRestNormal), wrapColour, wrapSheen);
coatFlake = 1.0;
coatWorld = 1.0 - uCarNight;
coatCandy = smoothstep(${METAL_BY_DAY.candy.map(glsl).join(', ')}, 1.0 - min(wrapColour.r, min(wrapColour.g, wrapColour.b)) / max(max(wrapColour.r, wrapColour.g), max(wrapColour.b, 0.0001)));
vec2 wrapMetal = min(${glsl(METAL_BY_DAY.pearl)} + vec2(${glsl(METAL_BY_DAY.plain.gain)}, ${glsl(METAL_BY_DAY.gain)}) * max(wrapSheen.x - ${glsl(METAL_BY_DAY.solid)}, 0.0), vec2(${glsl(METAL_BY_DAY.plain.most)}, ${glsl(METAL_BY_DAY.most)}));
metalnessFactor = mix(mix(wrapMetal.x, wrapMetal.y, coatCandy), wrapSheen.x, uCarNight);
diffuseColor.rgb = wrapColour * mix(1.0, mix(${glsl(METAL_BY_DAY.edge)}, ${glsl(METAL_BY_DAY.pigment)}, clamp(dot(normalize(vRestView), normalize(vRestNormal)), 0.0, 1.0)), metalnessFactor * coatWorld);
roughnessFactor = mix(max(wrapSheen.y, roughness), mix(${glsl(METAL_BY_DAY.plain.rough)}, ${glsl(METAL_BY_DAY.rough)}, coatCandy), coatWorld);
float flakeNear = ${glsl(FLAKE.quiet)};
#if NUM_DIR_LIGHTS > 0
  flakeNear = mix(${glsl(FLAKE.quiet)}, ${glsl(FLAKE.lively)}, pow(max(dot(normal, normalize(directionalLights[0].direction + normalize(vViewPosition))), 0.0), ${glsl(FLAKE.tight)}));
#endif
normal = normalize(normal + normalMatrix * flakeTilt(vRest, max(length(restAcross), length(restDown))) * wrapSheen.x * flakeNear);`;

export function lacquerParts(car: THREE.Object3D, names: readonly string[]): number {
  const meshes: THREE.Mesh[] = [];
  car.traverse((child) => {
    if (child instanceof THREE.Mesh) meshes.push(child);
  });
  const lacquer = meshes.map(({ material }) => material).find((material) => !Array.isArray(material) && material.name === 'Paint');
  if (!lacquer) return 0;
  const parts = meshes.filter(({ name }) => names.includes(name));
  for (const part of parts) part.material = lacquer;
  return parts.length;
}

export interface PlainPaint {
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
  readonly livery?: LiveryId;
  readonly wrap?: Livery;
}

export interface PaintShop {
  readonly dressing: Dressing;
  spray(paint: PlainPaint): void;
}

export function createPaintShop(marks: THREE.Texture | null): PaintShop {
  const wrap = createWrapUniforms(), stamps = createMarkUniforms(marks);
  return {
    dressing: { key: 'paint', declare: `${wrapGlsl()}\n${MARKS_GLSL}\n${FLAKE_GLSL}`, surface: SURFACE, uniforms: { ...wrap, ...stamps }, spill: true },
    spray(paint) {
      const livery = paint.wrap ?? (paint.livery ? LIVERIES[paint.livery] : null);
      loadWrap(wrap, livery, { colour: paint.colour, metalness: paint.metalness, roughness: paint.roughness, tone: 0 });
      placeMarks(stamps, livery?.marks ?? []);
    },
  };
}
