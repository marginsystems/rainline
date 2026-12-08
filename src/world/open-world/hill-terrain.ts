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
  canopy: {
    fieldScale: 0.032,
    fieldOffset: 3,
    lushSoil: [0.76, 0.92, 0.74],
    drySoil: [1.12, 1.02, 0.75],
    stemGreen: [0.4, 0.42, 0.24],
    stemDry: [0.66, 0.58, 0.38],
    dryField: [0.5, 0.87],
    tipLift: 1.28,
    tipShare: 0.55,
    viewTipShare: 0.8,
    bladeShare: 0.85,
    shade: 1,
    reach: [10, 28],
    flat: [0.6, 3],
    share: 0.95,
  },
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
    clumpCap: 1.4,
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
    crownReach: 2,
    crownCellMargin: 0.1,
    crownJitter: 0.8,
    crownInset: 0.1,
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
    bareWeights: [0.62, 0.26, 0.12],
    bareOffsets: [5.3, 2.1, 8.7],
    trailMetres: 62,
    trailOffset: 91,
    trailWiggleMetres: 9,
    trailWiggleOffset: 13,
    trailWiggle: 0.05,
    trailContour: 0.5,
    trailSlopeFloor: 0.00001,
    trailPatchMetres: 160,
    trailPatchOffset: 37,
    trailPatch: [0.4, 0.52],
    gauge: 1.65,
    rutHalfWidth: 0.26,
    rutCover: 0.88,
    crownCover: 0.25,
    rutFeather: 0.08,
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

export interface NoiseSlope {
  readonly value: number;
  readonly dx: number;
  readonly dy: number;
}

export function fieldNoiseSlope(x: number, y: number): NoiseSlope {
  const cx = Math.floor(x), cy = Math.floor(y);
  const fx = x - cx, fy = y - cy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = fieldHash(cx, cy), b = fieldHash(cx + 1, cy), c = fieldHash(cx, cy + 1), d = fieldHash(cx + 1, cy + 1);
  const twist = a - b - c + d;
  return {
    value: a + (b - a) * ux + (c - a) * uy + twist * ux * uy,
    dx: 6 * fx * (1 - fx) * (b - a + twist * uy),
    dy: 6 * fy * (1 - fy) * (c - a + twist * ux),
  };
}

const flatShare = (height: number): number => 1 - smooth(HILL_TERRAIN.field.flat[0], HILL_TERRAIN.field.flat[1], height);

function fieldBareRaw(x: number, z: number): number {
  const field = HILL_TERRAIN.field;
  const [coarseWeight, detailWeight, grainWeight] = field.bareWeights;
  const [coarseOffset, detailOffset, grainOffset] = field.bareOffsets;
  const bare = fieldNoise(x / field.bareMetres + coarseOffset, z / field.bareMetres + coarseOffset) * coarseWeight
    + fieldNoise(x / field.bareDetailMetres + detailOffset, z / field.bareDetailMetres + detailOffset) * detailWeight
    + fieldNoise(x / field.bareGrainMetres + grainOffset, z / field.bareGrainMetres + grainOffset) * grainWeight;
  return smooth(field.bare[0], field.bare[1], bare) * field.bareCover;
}

export function fieldBareShare(x: number, z: number, height: number): number {
  return fieldBareRaw(x, z) * flatShare(height);
}

export interface FieldTrail {
  readonly across: number;
  readonly patch: number;
}

export function fieldTrailAt(x: number, z: number): FieldTrail {
  const field = HILL_TERRAIN.field;
  const patch = smooth(field.trailPatch[0], field.trailPatch[1], fieldNoise(x / field.trailPatchMetres + field.trailPatchOffset, z / field.trailPatchMetres + field.trailPatchOffset));
  const broad = fieldNoiseSlope(x / field.trailMetres + field.trailOffset, z / field.trailMetres + field.trailOffset);
  const wiggle = fieldNoiseSlope(x / field.trailWiggleMetres + field.trailWiggleOffset, z / field.trailWiggleMetres + field.trailWiggleOffset);
  const level = broad.value + (wiggle.value - field.trailContour) * field.trailWiggle;
  const dx = broad.dx / field.trailMetres + wiggle.dx * field.trailWiggle / field.trailWiggleMetres;
  const dz = broad.dy / field.trailMetres + wiggle.dy * field.trailWiggle / field.trailWiggleMetres;
  return { across: Math.abs(level - field.trailContour) / Math.max(Math.hypot(dx, dz), field.trailSlopeFloor), patch };
}

export function fieldRutShare(trail: FieldTrail, footprint: number): number {
  const field = HILL_TERRAIN.field;
  const half = field.gauge / 2;
  const rut = 1 - smooth(field.rutHalfWidth - footprint * 0.5, field.rutHalfWidth + footprint * 0.5, Math.abs(trail.across - half));
  const crown = 1 - smooth(half - field.rutHalfWidth, half, trail.across);
  return Math.min(1, rut * field.rutCover + crown * field.crownCover) * trail.patch;
}

export function fieldSoilShare(x: number, z: number, height: number): number {
  const flat = flatShare(height);
  if (flat <= 0) return 0;
  return Math.max(fieldBareRaw(x, z), fieldRutShare(fieldTrailAt(x, z), HILL_TERRAIN.field.rutFeather)) * flat;
}

export const HILL_TERRAIN_KEY = 'malibu-scanned-hillside';

const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const glslList = (values: readonly number[]): string => values.map(glslFloat).join(', ');
const linearList = (values: readonly [number, number, number]): string => {
  const colour = new THREE.Color().setRGB(values[0], values[1], values[2], THREE.SRGBColorSpace);
  return [colour.r, colour.g, colour.b].map((value) => value.toFixed(5)).join(', ');
};
const CANOPY = HILL_TERRAIN.canopy;
const FIELD = HILL_TERRAIN.field;

export const FIELD_GLSL = `float fieldHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float fieldNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fieldHash(cell), fieldHash(cell + vec2(1.0, 0.0)), f.x), mix(fieldHash(cell + vec2(0.0, 1.0)), fieldHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 fieldNoiseSlope(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = fieldHash(cell), b = fieldHash(cell + vec2(1.0, 0.0)), c = fieldHash(cell + vec2(0.0, 1.0)), d = fieldHash(cell + vec2(1.0, 1.0));
  float twist = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + twist * u.x * u.y, du * vec2(b - a + twist * u.y, c - a + twist * u.x));
}
float fieldTrailPatch(vec2 world) {
  return smoothstep(${glslList(FIELD.trailPatch)}, fieldNoise(world / ${glslFloat(FIELD.trailPatchMetres)} + ${glslFloat(FIELD.trailPatchOffset)}));
}
float fieldAcross(vec2 world) {
  vec3 broad = fieldNoiseSlope(world / ${glslFloat(FIELD.trailMetres)} + ${glslFloat(FIELD.trailOffset)});
  vec3 wiggle = fieldNoiseSlope(world / ${glslFloat(FIELD.trailWiggleMetres)} + ${glslFloat(FIELD.trailWiggleOffset)});
  float level = broad.x + (wiggle.x - ${glslFloat(FIELD.trailContour)}) * ${glslFloat(FIELD.trailWiggle)};
  vec2 slope = broad.yz / ${glslFloat(FIELD.trailMetres)} + wiggle.yz * ${glslFloat(FIELD.trailWiggle / FIELD.trailWiggleMetres)};
  return abs(level - ${glslFloat(FIELD.trailContour)}) / max(length(slope), ${glslFloat(FIELD.trailSlopeFloor)});
}
float fieldRutShare(float across, float trail, float footprint) {
  float rut = 1.0 - smoothstep(${glslFloat(FIELD.rutHalfWidth)} - footprint * 0.5, ${glslFloat(FIELD.rutHalfWidth)} + footprint * 0.5, abs(across - ${glslFloat(FIELD.gauge / 2)}));
  float crown = 1.0 - smoothstep(${glslFloat(FIELD.gauge / 2 - FIELD.rutHalfWidth)}, ${glslFloat(FIELD.gauge / 2)}, across);
  return min(1.0, rut * ${glslFloat(FIELD.rutCover)} + crown * ${glslFloat(FIELD.crownCover)}) * trail;
}`;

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
${FIELD_GLSL}
vec4 hillCrowns(vec2 p, float grow) {
  vec2 cell = floor(p), f = fract(p);
  float nearest = 8.0, pick = 0.0;
  vec2 toward = vec2(0.0);
  for (int y = -HILL_CROWN_REACH; y <= HILL_CROWN_REACH; y++) {
    for (int x = -HILL_CROWN_REACH; x <= HILL_CROWN_REACH; x++) {
      vec2 offset = vec2(float(x), float(y));
      float seed = hillHash(cell + offset);
      vec2 centre = offset + vec2(seed, hillHash(cell + offset + 17.0)) * ${glslFloat(HILL_TERRAIN.chaparral.crownJitter)} + ${glslFloat(HILL_TERRAIN.chaparral.crownInset)} - f;
      float d = length(centre) / min((0.38 + 0.75 * hillHash(cell + offset + 41.0)) * grow, float(HILL_CROWN_REACH) + ${glslFloat(HILL_TERRAIN.chaparral.crownCellMargin)});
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
float hillSpeckle = hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.speckleMetres)} + ${glslFloat(HILL_TERRAIN.speckleOffset)});
vec3 hillGround = mix(hillNear, hillBroad, mix(${glslList(HILL_TERRAIN.broadShare)}, hillPatch));
hillGround *= mix(vec3(${glslList(HILL_TERRAIN.dryTint)}), vec3(${glslList(HILL_TERRAIN.lushTint)}), smoothstep(${glslList(HILL_TERRAIN.lushCover)}, hillPatch * ${glslFloat(HILL_TERRAIN.lushPatchShare)} + hillSpeckle * ${glslFloat(HILL_TERRAIN.lushSpeckleShare)}));
hillGround *= mix(${glslList(HILL_TERRAIN.shade)}, hillNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.shadeMetres)} + ${glslFloat(HILL_TERRAIN.shadeOffset)}));
float canopyField = hillNoise(vHillWorld.xz * ${glslFloat(CANOPY.fieldScale)} + ${glslFloat(CANOPY.fieldOffset)});
vec3 canopySoil = hillGround * mix(vec3(${glslList(CANOPY.lushSoil)}), vec3(${glslList(CANOPY.drySoil)}), canopyField);
vec3 canopyTip = mix(vec3(${linearList(CANOPY.stemGreen)}), vec3(${linearList(CANOPY.stemDry)}), smoothstep(${glslList(CANOPY.dryField)}, canopyField));
canopyTip = mix(canopySoil * ${glslFloat(CANOPY.tipLift)}, canopyTip, ${glslFloat(CANOPY.viewTipShare)});
vec3 canopyColour = mix(canopySoil, canopyTip, ${glslFloat(CANOPY.bladeShare)}) * ${glslFloat(CANOPY.shade)};
float canopyShare = ${glslFloat(CANOPY.share)} * smoothstep(${glslList(CANOPY.reach)}, distance(cameraPosition.xz, vHillWorld.xz)) * (1.0 - smoothstep(${glslList(CANOPY.flat)}, vHillWorld.y));
hillGround = mix(hillGround, canopyColour, canopyShare);
float fieldFlat = 1.0 - smoothstep(${glslList(HILL_TERRAIN.field.flat)}, vHillWorld.y);
float fieldFootprint = max(length(fwidth(vHillWorld.xz)), 0.0001);
vec2 fieldSoilTurn = vec2(${glslList(HILL_TERRAIN.field.soilBroadTurn)});
vec2 fieldSoilBroad = mat2(fieldSoilTurn.y, fieldSoilTurn.x, -fieldSoilTurn.x, fieldSoilTurn.y) * vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilBroadMetres)};
float fieldSoilMix = smoothstep(0.3, 0.7, fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilBlendMetres)} + 29.0));
vec3 fieldDirt = mix(texture2D(uHillSoil, vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilMetres)}).rgb, texture2D(uHillSoil, fieldSoilBroad).rgb, fieldSoilMix) * vec3(${glslList(HILL_TERRAIN.field.soilTint)});
float fieldSoilShare = 0.0;
if (fieldFlat > 0.0) {
  float fieldBare = fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareMetres)} + ${glslFloat(HILL_TERRAIN.field.bareOffsets[0])}) * ${glslFloat(HILL_TERRAIN.field.bareWeights[0])} + fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareDetailMetres)} + ${glslFloat(HILL_TERRAIN.field.bareOffsets[1])}) * ${glslFloat(HILL_TERRAIN.field.bareWeights[1])} + fieldNoise(vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.bareGrainMetres)} + ${glslFloat(HILL_TERRAIN.field.bareOffsets[2])}) * ${glslFloat(HILL_TERRAIN.field.bareWeights[2])};
  float fieldTrail = fieldTrailPatch(vHillWorld.xz) * min(1.0, ${glslFloat(HILL_TERRAIN.field.rutHalfWidth * 2)} / fieldFootprint);
  float fieldRuts = fieldTrail > 0.0 ? fieldRutShare(fieldAcross(vHillWorld.xz), fieldTrail, fieldFootprint) : 0.0;
  float fieldSoil = max(smoothstep(${glslList(HILL_TERRAIN.field.bare)}, fieldBare) * ${glslFloat(HILL_TERRAIN.field.bareCover)}, fieldRuts) * fieldFlat;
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
  hillChaparral = mix(vec3(${glslList(HILL_TERRAIN.chaparral.shadow)}), hillFoliage, clamp(hillClump, 0.0, ${glslFloat(HILL_TERRAIN.chaparral.clumpCap)})) * mix(${glslList(HILL_TERRAIN.chaparral.textureShare)}, hillNearLight);
}
float hillRockShare = smoothstep(${glslList(HILL_TERRAIN.rockSlope)}, hillSlope + (hillSpeckle - ${glslFloat(HILL_TERRAIN.rockSpeckleCentre)}) * ${glslFloat(HILL_TERRAIN.rockNoise)});
vec3 hillSurface = mix(hillGround, hillRockSample(vHillWorld, hillUp), hillRockShare);
diffuseColor.rgb *= mix(hillSurface, hillChaparral, hillScrub * (1.0 - hillRockShare * ${glslFloat(HILL_TERRAIN.chaparral.rockShow)}));
#endif`;

const NORMAL_FRAGMENT = `#include <normal_fragment_maps>
#ifdef USE_MAP
vec2 hillCrownTilt = -hillCrown.zw * (1.0 - smoothstep(${glslList(HILL_TERRAIN.chaparral.crown)}, hillCrown.x)) * hillScrub * hillCrownSharp * ${glslFloat(HILL_TERRAIN.chaparral.crownBump)};
normal = normalize(normal + (viewMatrix * vec4(hillCrownTilt.x, 0.0, hillCrownTilt.y, 0.0)).xyz);
#ifdef USE_NORMALMAP_TANGENTSPACE
vec3 fieldNearNormal = texture2D(uHillSoilNormal, vHillWorld.xz / ${glslFloat(HILL_TERRAIN.field.soilMetres)}).xyz * 2.0 - 1.0;
vec3 fieldBroadNormal = texture2D(uHillSoilNormal, fieldSoilBroad).xyz * 2.0 - 1.0;
fieldBroadNormal.xy = fieldBroadNormal.xy * mat2(fieldSoilTurn.y, fieldSoilTurn.x, -fieldSoilTurn.x, fieldSoilTurn.y);
vec3 fieldSoilNormal = mix(fieldNearNormal, fieldBroadNormal, fieldSoilMix);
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

export function setHillCrownReach(material: THREE.MeshStandardMaterial, reach: number): void {
  const defines = material.defines ?? {};
  if (defines['HILL_CROWN_REACH'] === reach) return;
  material.defines = { ...defines, HILL_CROWN_REACH: reach };
  material.needsUpdate = true;
}

export function hillTerrainMaterial(crownReach: number = HILL_TERRAIN.chaparral.crownReach): THREE.MeshStandardMaterial {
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
  setHillCrownReach(material, crownReach);
  material.customProgramCacheKey = () => HILL_TERRAIN_KEY;
  material.onBeforeCompile = (shader) => patchHillShader(shader, rock, soil, soilNormal);
  return material;
}
