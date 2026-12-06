import * as THREE from 'three';

export const LOD_FADE = {
  noiseScale: 52.9829189,
  noiseStep: [0.06711056, 0.00583715],
  minWidth: 1e-3,
} as const;

export const LOD_CLASS_ATTRIBUTE = 'lodClass';

export type LodSide = 'near' | 'far';

export interface LodFadeRange {
  readonly start: number;
  readonly end: number;
}

export interface LodShader {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export interface LodUniforms {
  readonly centre: THREE.IUniform<THREE.Vector2>;
  readonly ends: THREE.IUniform<THREE.Vector2>;
  readonly width: THREE.IUniform<number>;
}

export interface LodFade extends LodUniforms {
  follow(x: number, z: number): void;
  setEnds(primary: number, secondary?: number): void;
  apply(material: THREE.Material, side: LodSide, classified?: boolean): THREE.Material;
}

export function lodNearWeight(distance: number, range: LodFadeRange): number {
  if (range.end <= range.start) return distance < range.start ? 1 : 0;
  const t = Math.min(1, Math.max(0, (distance - range.start) / (range.end - range.start)));
  return 1 - t * t * (3 - 2 * t);
}

export function lodNoise(x: number, y: number): number {
  const inner = x * LOD_FADE.noiseStep[0] + y * LOD_FADE.noiseStep[1];
  const scaled = LOD_FADE.noiseScale * (inner - Math.floor(inner));
  return scaled - Math.floor(scaled);
}

export function lodKeeps(side: LodSide, weight: number, noise: number): boolean {
  return side === 'near' ? noise < weight : noise >= weight;
}

export function lodNeeds(side: LodSide, distance: number, range: LodFadeRange): boolean {
  return side === 'near' ? distance < range.end : distance >= range.start;
}

const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const vertexDeclarations = (classified: boolean): string => `#include <common>
uniform vec2 uLodCentre;
uniform vec2 uLodEnds;
uniform float uLodWidth;
${classified ? `attribute float ${LOD_CLASS_ATTRIBUTE};` : ''}
varying float vLodWeight;`;

const vertexWeight = (classified: boolean): string => `#include <begin_vertex>
vec4 lodOrigin = vec4(0.0, 0.0, 0.0, 1.0);
#ifdef USE_INSTANCING
  lodOrigin = instanceMatrix * lodOrigin;
#endif
lodOrigin = modelMatrix * lodOrigin;
float lodEnd = ${classified ? `mix(uLodEnds.x, uLodEnds.y, ${LOD_CLASS_ATTRIBUTE})` : 'uLodEnds.x'};
float lodT = clamp((distance(lodOrigin.xz, uLodCentre) - lodEnd + uLodWidth) / max(uLodWidth, ${glslFloat(LOD_FADE.minWidth)}), 0.0, 1.0);
vLodWeight = 1.0 - lodT * lodT * (3.0 - 2.0 * lodT);`;

const FRAGMENT_DECLARATIONS = `#include <common>
uniform float uLodSide;
varying float vLodWeight;
float lodNoise(vec2 pixel) {
  return fract(${glslFloat(LOD_FADE.noiseScale)} * fract(dot(pixel, vec2(${glslFloat(LOD_FADE.noiseStep[0])}, ${glslFloat(LOD_FADE.noiseStep[1])}))));
}`;

const FRAGMENT_DISCARD = `#include <clipping_planes_fragment>
if ((lodNoise(floor(gl_FragCoord.xy)) < vLodWeight) != (uLodSide > 0.5)) discard;`;

export const lodSideValue = (side: LodSide): number => (side === 'near' ? 1 : 0);

export function patchLodShader(shader: LodShader, side: LodSide, uniforms: LodUniforms, classified = false): void {
  shader.uniforms.uLodCentre = uniforms.centre;
  shader.uniforms.uLodEnds = uniforms.ends;
  shader.uniforms.uLodWidth = uniforms.width;
  shader.uniforms.uLodSide = { value: lodSideValue(side) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', vertexDeclarations(classified))
    .replace('#include <begin_vertex>', vertexWeight(classified));
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', FRAGMENT_DECLARATIONS)
    .replace('#include <clipping_planes_fragment>', FRAGMENT_DISCARD);
}

export function createLodFade(width: number, end: number): LodFade {
  const uniforms: LodUniforms = {
    centre: { value: new THREE.Vector2() },
    ends: { value: new THREE.Vector2(end, end) },
    width: { value: width },
  };
  return {
    ...uniforms,
    follow(x, z) {
      uniforms.centre.value.set(x, z);
    },
    setEnds(primary, secondary = primary) {
      uniforms.ends.value.set(primary, secondary);
    },
    apply(material, side, classified = false) {
      const previous = material.onBeforeCompile.bind(material);
      const previousKey = material.customProgramCacheKey.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        previous(shader, renderer);
        patchLodShader(shader, side, uniforms, classified);
      };
      material.customProgramCacheKey = () => `${previousKey()}|lod${classified ? '-classified' : ''}`;
      material.needsUpdate = true;
      return material;
    },
  };
}
