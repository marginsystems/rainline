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
  dryTint: [1.04, 0.98, 0.84],
  lushTint: [0.74, 1.0, 0.74],
  lushCover: [0.2, 0.62],
  shade: [0.78, 1.12],
  shadeMetres: 23,
  normalScale: 1.35,
  roughness: 1,
  chaparral: {
    patchMetres: 64,
    detailMetres: 17,
    edge: [0.5, 0.56],
    northBias: 0.22,
    slopeBias: 0.3,
    rise: [0.8, 5],
    clumpMetres: 1.6,
    crownBump: 0.34,
    crownFade: [0.25, 0.7],
    crownAverage: 0.62,
    grey: [0.075, 0.08, 0.055],
    crown: [0.22, 0.86],
    crownLight: [0.55, 1.35],
    shadow: [0.018, 0.024, 0.01],
    leaf: [0.085, 0.105, 0.032],
    rockShow: 0.45,
    textureShare: [0.65, 1.3],
    warpMetres: 3.4,
    warp: 0.42,
    thicketMetres: 11,
    thicket: [0.62, 1.32],
    sun: [0.28, 0.96],
    sideShade: [0.62, 1.18],
    sideReach: 0.55,
    leafMetres: 0.38,
    leafShade: [0.42, 1.48],
    rust: [0.074, 0.058, 0.03],
    rustShare: 0.12,
    twigMetres: 0.16,
    twigFade: [0.25, 0.7],
    gapMetres: 5.5,
    gapFloor: [0.1, 0.92],
  },
  field: {
    flat: [0.25, 0.9],
    soilUrl: 'textures/field_soil_diff.jpg',
    soilNormalUrl: 'textures/field_soil_nor_gl.jpg',
    soilNormalScale: 1.1,
    soilMetres: 3,
    soilTint: [2.2, 2.08, 1.98],
    soilBroadMetres: 8.3,
    soilBroadTurn: [0.6, 0.8],
    soilBlendMetres: 13,
    bareMetres: 46,
    bareDetailMetres: 11,
    bareGrainMetres: 2.3,
    bare: [0.63, 0.71],
    bareCover: 0.82,
    trailMetres: 62,
    trailWiggleMetres: 9,
    trailWiggle: 0.05,
    trailPatchMetres: 160,
    trailPatch: [0.4, 0.52],
    gauge: 1.65,
    rutHalfWidth: 0.26,
    rutCover: 0.88,
    crownCover: 0.25,
  },
} as const;

const fract = (value: number): number => value - Math.floor(value);

export function fieldHash(x: number, y: number): number {
  let qx = fract(x * 0.1031), qy = fract(y * 0.1031), qz = fract(x * 0.1031);
  const shift = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += shift; qy += shift; qz += shift;
  return fract((qx + qy) * qz);
}

export function fieldNoise(x: number, y: number): number {
  const cx = Math.floor(x), cy = Math.floor(y);
  const fx = x - cx, fy = y - cy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const bottom = fieldHash(cx, cy) + (fieldHash(cx + 1, cy) - fieldHash(cx, cy)) * ux;
  const top = fieldHash(cx, cy + 1) + (fieldHash(cx + 1, cy + 1) - fieldHash(cx, cy + 1)) * ux;
  return bottom + (top - bottom) * uy;
}

const smooth = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export function fieldBareShare(x: number, z: number, height: number): number {
  const field = HILL_TERRAIN.field;
  const bare = fieldNoise(x / field.bareMetres + 5.3, z / field.bareMetres + 5.3) * 0.62
    + fieldNoise(x / field.bareDetailMetres + 2.1, z / field.bareDetailMetres + 2.1) * 0.26
    + fieldNoise(x / field.bareGrainMetres + 8.7, z / field.bareGrainMetres + 8.7) * 0.12;
  return smooth(field.bare[0], field.bare[1], bare) * field.bareCover * (1 - smooth(field.flat[0], field.flat[1], height));
}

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
uniform sampler2D uHillSoil;
uniform sampler2D uHillSoilNormal;
varying vec3 vHillWorld;
varying vec3 vHillNormal;
float hillHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hillNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hillHash(cell), hillHash(cell + vec2(1.0, 0.0)), f.x), mix(hillHash(cell + vec2(0.0, 1.0)), hillHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
float fieldHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float fieldNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fieldHash(cell), fieldHash(cell + vec2(1.0, 0.0)), f.x), mix(fieldHash(cell + vec2(0.0, 1.0)), fieldHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 hillCrowns(vec2 p, float grow) {
  vec2 cell = floor(p), f = fract(p);
  float nearest = 8.0, pick = 0.0;
  vec2 toward = vec2(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 offset = vec2(float(x), float(y));
      float seed = hillHash(cell + offset);
      vec2 centre = offset + vec2(seed, hillHash(cell + offset + 17.0)) * 0.8 + 0.1 - f;
      float d = length(centre) / ((0.38 + 0.75 * hillHash(cell + offset + 41.0)) * grow);
      if (d < nearest) { nearest = d; pick = seed; toward = centre; }
    }
  }
  return vec4(nearest, pick, toward);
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
float hillSpeckle = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.speckleMetres)} + 7.0);
vec3 hillGround = mix(hillNear, hillBroad, mix(${glslList(HILL_TERRAIN.broadShare)}, hillPatch));
hillGround *= mix(vec3(${glslList(HILL_TERRAIN.dryTint)}), vec3(${glslList(HILL_TERRAIN.lushTint)}), smoothstep(${glslList(HILL_TERRAIN.lushCover)}, hillPatch * 0.6 + hillSpeckle * 0.4));
hillGround *= mix(${glslList(HILL_TERRAIN.shade)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.shadeMetres)} + 19.0));
float fieldFlat = 1.0 - smoothstep(${glslList(HILL_TERRAIN.field.flat)}, vHillWorld.y);
float fieldLevel = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.trailMetres)} + 91.0) + (hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.trailWiggleMetres)} + 13.0) - 0.5) * ${glslFloat(HILL_TERRAIN.field.trailWiggle)};
float fieldFootprint = max(length(fwidth(vHillWorld.xz)), 0.0001);
float fieldAcross = abs(fieldLevel - 0.5) / max(length(fwidth(fieldLevel)) / fieldFootprint, 0.00001);
vec2 fieldSoilTurn = vec2(${glslList(HILL_TERRAIN.field.soilBroadTurn)});
vec2 fieldSoilBroad = mat2(fieldSoilTurn.y, fieldSoilTurn.x, -fieldSoilTurn.x, fieldSoilTurn.y) * vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilBroadMetres)};
float fieldSoilMix = smoothstep(0.3, 0.7, fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilBlendMetres)} + 29.0));
vec3 fieldDirt = mix(texture2D(uHillSoil, vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilMetres)}).rgb, texture2D(uHillSoil, fieldSoilBroad).rgb, fieldSoilMix) * vec3(${glslList(HILL_TERRAIN.field.soilTint)});
float fieldSoilShare = 0.0;
if (fieldFlat > 0.0) {
  float fieldBare = fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareMetres)} + 5.3) * 0.62 + fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareDetailMetres)} + 2.1) * 0.26 + fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareGrainMetres)} + 8.7) * 0.12;
  float fieldRut = 1.0 - smoothstep(${glslFloat(HILL_TERRAIN.field.rutHalfWidth)} - fieldFootprint * 0.5, ${glslFloat(HILL_TERRAIN.field.rutHalfWidth)} + fieldFootprint * 0.5, abs(fieldAcross - ${glslFloat(HILL_TERRAIN.field.gauge / 2)}));
  float fieldCrown = 1.0 - smoothstep(${glslFloat(HILL_TERRAIN.field.gauge / 2 - HILL_TERRAIN.field.rutHalfWidth)}, ${glslFloat(HILL_TERRAIN.field.gauge / 2)}, fieldAcross);
  float fieldTrail = smoothstep(${glslList(HILL_TERRAIN.field.trailPatch)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.trailPatchMetres)} + 37.0)) * min(1.0, ${glslFloat(HILL_TERRAIN.field.rutHalfWidth * 2)} / fieldFootprint);
  float fieldSoil = max(smoothstep(${glslList(HILL_TERRAIN.field.bare)}, fieldBare) * ${glslFloat(HILL_TERRAIN.field.bareCover)}, min(1.0, fieldRut * ${glslFloat(HILL_TERRAIN.field.rutCover)} + fieldCrown * ${glslFloat(HILL_TERRAIN.field.crownCover)}) * fieldTrail) * fieldFlat;
  fieldSoilShare = fieldSoil;
  hillGround = mix(hillGround, fieldDirt, fieldSoil);
}
vec3 hillUp = normalize(vHillNormal);
float hillSlope = 1.0 - clamp(hillUp.y, 0.0, 1.0);
float hillScrubField = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.patchMetres)} + 31.0) * 0.7 + hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.detailMetres)} + 53.0) * 0.3;
float hillNorth = -hillUp.z / max(length(hillUp.xz), 0.0001) * smoothstep(0.02, 0.12, hillSlope);
hillScrubField += hillNorth * ${glslFloat(HILL_TERRAIN.chaparral.northBias)} + hillSlope * ${glslFloat(HILL_TERRAIN.chaparral.slopeBias)};
float hillScrub = smoothstep(${glslList(HILL_TERRAIN.chaparral.edge)}, hillScrubField) * smoothstep(${glslList(HILL_TERRAIN.chaparral.rise)}, vHillWorld.y);
float hillCrownSharp = 1.0 - smoothstep(${glslFloat(HILL_TERRAIN.chaparral.crownFade[0] * HILL_TERRAIN.chaparral.clumpMetres)}, ${glslFloat(HILL_TERRAIN.chaparral.crownFade[1] * HILL_TERRAIN.chaparral.clumpMetres)}, length(fwidth(vHillWorld.xz)));
float hillTwigSharp = 1.0 - smoothstep(${glslFloat(HILL_TERRAIN.chaparral.twigFade[0] * HILL_TERRAIN.chaparral.twigMetres)}, ${glslFloat(HILL_TERRAIN.chaparral.twigFade[1] * HILL_TERRAIN.chaparral.twigMetres)}, length(fwidth(vHillWorld.xz)));
vec4 hillCrown = vec4(1.0, 0.5, 0.0, 0.0);
vec3 hillChaparral = vec3(0.0);
if (hillScrub > 0.0) {
  vec2 hillCrownAt = vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.clumpMetres)};
  vec2 hillWarpAt = vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.warpMetres)};
  hillCrownAt += (vec2(hillNoise(hillWarpAt + 3.0), hillNoise(hillWarpAt + 61.0)) - 0.5) * ${glslFloat(HILL_TERRAIN.chaparral.warp * 2)};
  float hillThicket = mix(${glslList(HILL_TERRAIN.chaparral.thicket)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.thicketMetres)} + 83.0));
  hillCrown = hillCrowns(hillCrownAt, hillThicket);
  float hillInside = 1.0 - smoothstep(${glslList(HILL_TERRAIN.chaparral.crown)}, hillCrown.x);
  float hillSide = dot(-hillCrown.zw / max(length(hillCrown.zw), 0.0001), vec2(${glslList(HILL_TERRAIN.chaparral.sun)})) * smoothstep(0.0, ${glslFloat(HILL_TERRAIN.chaparral.sideReach)}, hillCrown.x);
  float hillLeaf = mix(${glslList(HILL_TERRAIN.chaparral.leafShade)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.leafMetres)} + 97.0) * 0.6 + mix(0.5, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.twigMetres)} + 131.0), hillTwigSharp) * 0.4);
  float hillGapFloor = mix(${glslList(HILL_TERRAIN.chaparral.gapFloor)}, smoothstep(0.25, 0.75, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.chaparral.gapMetres)} + 113.0)));
  float hillClump = mix(hillGapFloor, 1.0, hillInside) * mix(${glslList(HILL_TERRAIN.chaparral.crownLight)}, hillCrown.y) * mix(${glslList(HILL_TERRAIN.chaparral.sideShade)}, hillSide * 0.5 + 0.5) * hillLeaf;
  float hillNearLight = clamp(dot(hillNear, vec3(1.0)) * 1.4, 0.0, 1.0);
  hillClump = mix(${glslFloat(HILL_TERRAIN.chaparral.crownAverage)}, hillClump, hillCrownSharp);
  float hillKind = fract(hillCrown.y * 7.31);
  vec3 hillFoliage = hillKind < ${glslFloat(HILL_TERRAIN.chaparral.rustShare)} ? vec3(${glslList(HILL_TERRAIN.chaparral.rust)}) : mix(vec3(${glslList(HILL_TERRAIN.chaparral.leaf)}), vec3(${glslList(HILL_TERRAIN.chaparral.grey)}), hillKind);
  hillChaparral = mix(vec3(${glslList(HILL_TERRAIN.chaparral.shadow)}), hillFoliage, clamp(hillClump, 0.0, ${glslFloat(HILL_TERRAIN.chaparral.crownLight[1] * HILL_TERRAIN.chaparral.sideShade[1] * HILL_TERRAIN.chaparral.leafShade[1])})) * mix(${glslList(HILL_TERRAIN.chaparral.textureShare)}, hillNearLight);
}
float hillRockShare = smoothstep(${glslList(HILL_TERRAIN.rockSlope)}, hillSlope + (hillSpeckle - 0.5) * ${glslFloat(HILL_TERRAIN.rockNoise)});
vec3 hillSurface = mix(hillGround, hillRockSample(vHillWorld, hillUp), hillRockShare);
diffuseColor.rgb *= mix(hillSurface, hillChaparral, hillScrub * (1.0 - hillRockShare * ${glslFloat(HILL_TERRAIN.chaparral.rockShow)}));
#endif`;

const NORMAL_FRAGMENT = `#include <normal_fragment_maps>
#ifdef USE_MAP
vec2 hillCrownTilt = -hillCrown.zw * (1.0 - smoothstep(${glslList(HILL_TERRAIN.chaparral.crown)}, hillCrown.x)) * hillScrub * hillCrownSharp * ${glslFloat(HILL_TERRAIN.chaparral.crownBump)};
normal = normalize(normal + (viewMatrix * vec4(hillCrownTilt.x, 0.0, hillCrownTilt.y, 0.0)).xyz);
#ifdef USE_NORMALMAP_TANGENTSPACE
vec3 fieldSoilNormal = texture2D(uHillSoilNormal, vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilMetres)}).xyz * 2.0 - 1.0;
fieldSoilNormal.xy *= ${glslFloat(HILL_TERRAIN.field.soilNormalScale)};
normal = normalize(mix(normal, normalize(tbn * fieldSoilNormal), fieldSoilShare));
#endif
#endif`;

export interface HillShader {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

export function patchHillShader(shader: HillShader, rock: THREE.Texture, soil: THREE.Texture, soilNormal: THREE.Texture): void {
  shader.uniforms['uHillRock'] = { value: rock };
  shader.uniforms['uHillSoil'] = { value: soil };
  shader.uniforms['uHillSoilNormal'] = { value: soilNormal };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vHillWorld;\nvarying vec3 vHillNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHillWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHillNormal = normalize(mat3(modelMatrix) * objectNormal);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', FRAGMENT_PARS)
    .replace('#include <map_fragment>', MAP_FRAGMENT)
    .replace('#include <normal_fragment_maps>', NORMAL_FRAGMENT);
}

export function hillTerrainMaterial(): THREE.MeshStandardMaterial {
  const rock = tiledTexture(surfaceUrl('hill_rock', 'diff'), true, 1, 1);
  const soil = tiledTexture(HILL_TERRAIN.field.soilUrl, true, 1, 1);
  const soilNormal = tiledTexture(HILL_TERRAIN.field.soilNormalUrl, false, 1, 1);
  const material = new THREE.MeshStandardMaterial({
    map: tiledTexture(surfaceUrl('hill_grass', 'diff'), true, 1, 1),
    normalMap: tiledTexture(surfaceUrl('hill_grass', 'nor_gl'), false, 1, 1),
    roughnessMap: tiledTexture(surfaceUrl('hill_grass', 'rough'), false, 1, 1),
    normalScale: new THREE.Vector2(HILL_TERRAIN.normalScale, HILL_TERRAIN.normalScale),
    roughness: HILL_TERRAIN.roughness,
  });
  material.customProgramCacheKey = () => HILL_TERRAIN_KEY;
  material.onBeforeCompile = (shader) => patchHillShader(shader, rock, soil, soilNormal);
  return material;
}
