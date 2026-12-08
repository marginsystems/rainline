import * as THREE from 'three';
import { surfaceUrl, tiledTexture } from '../surfaces.ts';

export const HILL_TERRAIN = {
  groundMetres: 26,
  broadScale: 0.23,
  broadOffset: [0.37, 0.61],
  broadShare: [0.3, 0.65],
  rockMetres: 17,
  rockSlope: [0.14, 0.34],
  rockNoise: 0.22,
  patchMetres: 150,
  speckleMetres: 38,
  speckleOffset: 7,
  lushPatchShare: 0.6,
  lushSpeckleShare: 0.4,
  shadeOffset: 19,
  rockSpeckleCentre: 0.5,
  dryTint: [1.04, 0.98, 0.84],
  lushTint: [0.74, 1.0, 0.74],
  lushCover: [0.2, 0.62],
  shade: [0.78, 1.12],
  shadeMetres: 23,
  normalScale: 1.35,
  roughness: 1,
} as const;

export const HILL_TERRAIN_KEY = 'malibu-scanned-hillside';

const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const glslList = (values: readonly number[]): string => values.map(glslFloat).join(', ');

export function planarHillUvs(geometry: THREE.BufferGeometry, metres: number = HILL_TERRAIN.groundMetres): void {
  const position = geometry.getAttribute('position');
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uvs[i * 2] = position.getX(i) / metres;
    uvs[i * 2 + 1] = position.getZ(i) / metres;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

const FRAGMENT_PARS = `#include <common>
uniform sampler2D uHillRock;
varying vec3 vHillWorld;
varying vec3 vHillNormal;
float hillHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hillNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hillHash(cell), hillHash(cell + vec2(1.0, 0.0)), f.x), mix(hillHash(cell + vec2(0.0, 1.0)), hillHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 hillRockSample(vec3 world, vec3 normal) {
  vec3 weights = normal * normal;
  weights *= weights;
  weights /= max(weights.x + weights.y + weights.z, 0.0001);
  vec3 scaled = world / ${glslFloat(HILL_TERRAIN.rockMetres)};
  return texture2D(uHillRock, scaled.zy).rgb * weights.x + texture2D(uHillRock, scaled.xz).rgb * weights.y + texture2D(uHillRock, scaled.xy).rgb * weights.z;
}`;

const MAP_FRAGMENT = `#ifdef USE_MAP
vec3 hillNear = texture2D(map, vMapUv).rgb;
vec3 hillBroad = texture2D(map, vMapUv * ${glslFloat(HILL_TERRAIN.broadScale)} + vec2(${glslList(HILL_TERRAIN.broadOffset)})).rgb;
float hillPatch = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.patchMetres)});
float hillSpeckle = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.speckleMetres)} + ${glslFloat(HILL_TERRAIN.speckleOffset)});
vec3 hillGround = mix(hillNear, hillBroad, mix(${glslList(HILL_TERRAIN.broadShare)}, hillPatch));
hillGround *= mix(vec3(${glslList(HILL_TERRAIN.dryTint)}), vec3(${glslList(HILL_TERRAIN.lushTint)}), smoothstep(${glslList(HILL_TERRAIN.lushCover)}, hillPatch * ${glslFloat(HILL_TERRAIN.lushPatchShare)} + hillSpeckle * ${glslFloat(HILL_TERRAIN.lushSpeckleShare)}));
hillGround *= mix(${glslList(HILL_TERRAIN.shade)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.shadeMetres)} + ${glslFloat(HILL_TERRAIN.shadeOffset)}));
vec3 hillUp = normalize(vHillNormal);
float hillSlope = 1.0 - clamp(hillUp.y, 0.0, 1.0);
float hillRockShare = smoothstep(${glslList(HILL_TERRAIN.rockSlope)}, hillSlope + (hillSpeckle - ${glslFloat(HILL_TERRAIN.rockSpeckleCentre)}) * ${glslFloat(HILL_TERRAIN.rockNoise)});
diffuseColor.rgb *= mix(hillGround, hillRockSample(vHillWorld, hillUp), hillRockShare);
#endif`;

export interface HillShader {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export function patchHillShader(shader: HillShader, rock: THREE.Texture): void {
  shader.uniforms['uHillRock'] = { value: rock };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vHillWorld;\nvarying vec3 vHillNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHillWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHillNormal = normalize(mat3(modelMatrix) * objectNormal);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', FRAGMENT_PARS)
    .replace('#include <map_fragment>', MAP_FRAGMENT);
}

export function hillTerrainMaterial(): THREE.MeshStandardMaterial {
  const rock = tiledTexture(surfaceUrl('hill_rock', 'diff'), true, 1, 1);
  const material = new THREE.MeshStandardMaterial({
    map: tiledTexture(surfaceUrl('hill_grass', 'diff'), true, 1, 1),
    normalMap: tiledTexture(surfaceUrl('hill_grass', 'nor_gl'), false, 1, 1),
    roughnessMap: tiledTexture(surfaceUrl('hill_grass', 'rough'), false, 1, 1),
    normalScale: new THREE.Vector2(HILL_TERRAIN.normalScale, HILL_TERRAIN.normalScale),
    roughness: HILL_TERRAIN.roughness,
  });
  material.customProgramCacheKey = () => HILL_TERRAIN_KEY;
  material.onBeforeCompile = (shader) => patchHillShader(shader, rock);
  return material;
}
