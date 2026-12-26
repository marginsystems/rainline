import * as THREE from 'three';
import { SHUTTER } from '../render/camera-shutter.ts';
import { finiteRgb } from '../render/lens-pass.ts';
import type { PlanarReflection } from '../render/reflection.ts';
import { WAKE, WAKE_SHADER, WheelWake } from './wheel-wake.ts';
import { headlightOnRoad, headlightShareOn, standingWater } from './road-water.ts';
import { clamp, damp, lerp } from '../../sim/math.ts';
import { surfaceMaps } from './surfaces.ts';

export const ROAD = {
  tileMetres: 6,
  hue: [1.046, 0.993, 0.934],
  scannedTileMetres: 4,
  dryWetness: 0.12,
  tint: 0x84888d,
  environmentIntensity: 0.58,
  noiseFootprint: [0.21, 0.68],
  paintFootprint: [0.015, 0.065],
  rippleFootprint: [0.16, 0.85],
  puddleMip: [0.19, 0.88],
  asphaltMip: 3.1,
  wornTileMetres: 2,
  wornPatch: [0.54, 0.74],
  wornBlendSeconds: 0.58,
  puddleRoughness: [0.061, 0.145],
} as const;

export const TAR_SNAKES = {
  fieldMetres: 2.6,
  crossScale: 0.7,
  jagMetres: 0.45,
  jag: 0.13,
  patchMetres: 29,
  patch: [0.3, 0.46],
  halfWidth: 0.042,
  widthMetres: 0.3,
  widthSpread: [0.45, 1.6],
  crackSpacing: 13,
  crackWander: 0.35,
  crackWanderAcross: 0.45,
  crackWanderAlong: 0.05,
  crackWanderSeed: 13,
  crackKeep: 0.4,
  crackHalfWidth: 0.03,
  colour: [0.024, 0.024, 0.026],
  cover: 0.84,
  roughness: 0.62,
} as const;

export const STONES = {
  size: 1.35,
  shift: [0.37, 0.11],
  rushed: 0.1,
  rush: [0.012, 0.045],
  ground: 3.6,
  gain: 25,
  seen: [0.006, 0.024],
  grit: 0.2,
  gritRange: [-1, 1.3],
  still: 0.8,
  glint: { from: 1.45, gain: 0.009, most: 0.014, film: 0.6, seen: [0.004, 0.013], white: 0.5 },
} as const;

export const STREAK = {
  probes: 8,
  lean: [0.13, 0.029],
  reach: 22,
  rise: 0.64,
  above: 0.6,
  taps: [[-0.74, 0.26], [-0.24, 0.34], [0.22, 0.26], [0.72, 0.14]],
  box: 0.52,
  finest: 1.5,
  grit: 0.35,
  gritMiddle: 0.228,
  gritRange: [-0.7, 1.1],
  sparkle: 0.8,
  ripple: [0.033, 0.003],
  matte: 0.25,
  basin: [0.36, 0.2],
  still: 0.72,
  stillDamp: 0.7,
} as const;

export const WET_SHARE = { water: 0.045, most: [0.42, 0.64], gain: [0.5, 1.15], near: { steep: [0.14, 0.42], keep: 0.36 } } as const;

export const LAMP_PULL = { middle: 0.09, curve: 0.5, range: [0.55, 3.6] } as const;

export const MIRROR_EDGE = { gone: -0.34, whole: -0.01 } as const;

export const WET_PAINT = { film: [0.25, 0.75], keep: 0.8, tail: 0.6 } as const;

export const SOFT_GRAIN = { texels: 1024, most: 3.2, rate: 5, flat: 0.29, grit: 0.26 } as const;

export const PAINT_RUSH = { full: 0.1, across: 6, along: 0.4, over: [0.42, 0.86], share: 0.3 } as const;

export const TAIL_ON_ROAD = {
  behind: 2.05,
  apart: 0.6,
  height: 0.7,
  half: 0.05,
  side: 0.062,
  long: [0.44, 0.22],
  begin: [-0.3, 0.12],
  fades: 0.45,
  seen: [0.1, 0.6],
  colour: [1, 0.05, 0.018],
  gain: 0.55,
  brakeGain: 0.34,
  soft: 0.07,
  plain: { core: 0.15, skirt: 0.055, wider: 0.36, grain: 1.1 },
  film: 0.45,
  stones: { from: [2.5, -0.75], spill: 0.42, gain: 0.62, held: 0.5 },
  rushing: { soft: 0.22, skirt: 0.025, stones: 0.26 },
  shade: { reach: 0.62, half: [0.7, 1.35], begin: [-0.3, 0], dark: 0.5 },
} as const;

export const grainSmear = (speed: number): number => Math.abs(speed) * SHUTTER.exposureSeconds * SHUTTER.middle.share / ROAD.tileMetres;

export const grainBlur = (speed: number): number =>
  Math.min(SOFT_GRAIN.most, Math.log2(Math.max(1, Math.abs(speed) * SHUTTER.exposureSeconds / SHUTTER.velocitySamples * SOFT_GRAIN.texels / ROAD.tileMetres)));

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const TAR_SEAL = `
float tarSeal = 0.0;
if (uTarSeal > 0.5) {
vec2 tarPlace = vRoadWorld.xz / ${glsl(TAR_SNAKES.fieldMetres)};
float tarJag = (roadNoise(vRoadWorld.xz / ${glsl(TAR_SNAKES.jagMetres)} + 5.0) - 0.5) * ${glsl(TAR_SNAKES.jag)};
float tarLevel = roadNoise(tarPlace) + tarJag;
float tarSlope = max(length(fwidth(tarLevel)) / max(roadFootprint, 0.0001), 0.0001);
float tarCross = roadNoise(vec2(tarPlace.y, -tarPlace.x) * ${glsl(TAR_SNAKES.crossScale)} + 29.0) - tarJag;
float tarCrossSlope = max(length(fwidth(tarCross)) / max(roadFootprint, 0.0001), 0.0001);
float tarDistance = min(abs(tarLevel - 0.5) / tarSlope, abs(tarCross - 0.5) / tarCrossSlope);
float tarPatch = smoothstep(${glsl(TAR_SNAKES.patch[0])}, ${glsl(TAR_SNAKES.patch[1])}, roadNoise(vRoadWorld.xz / ${glsl(TAR_SNAKES.patchMetres)} + 77.0));
float tarWidth = ${glsl(TAR_SNAKES.halfWidth)} * mix(${glsl(TAR_SNAKES.widthSpread[0])}, ${glsl(TAR_SNAKES.widthSpread[1])}, roadNoise(vRoadWorld.xz / ${glsl(TAR_SNAKES.widthMetres)} + 61.0));
float tarBand = max(min(tarWidth, tarDistance + roadFootprint * 0.5) - max(-tarWidth, tarDistance - roadFootprint * 0.5), 0.0);
float tarSnake = min(1.0, tarBand / max(roadFootprint, 0.0001)) * tarPatch;
float crackRun = roadMetres.y / ${glsl(TAR_SNAKES.crackSpacing)} + (roadNoise(vec2(acrossRoad * ${glsl(TAR_SNAKES.crackWanderAcross)}, roadMetres.y * ${glsl(TAR_SNAKES.crackWanderAlong)}) + ${glsl(TAR_SNAKES.crackWanderSeed)}) - 0.5) * ${glsl(TAR_SNAKES.crackWander)};
float crackDistance = min(fract(crackRun), 1.0 - fract(crackRun)) * ${glsl(TAR_SNAKES.crackSpacing)};
float crackKept = step(${glsl(TAR_SNAKES.crackKeep)}, roadHash(vec2(floor(crackRun + 0.5), 3.0))) * (1.0 - shoulder);
float crackBand = max(min(${glsl(TAR_SNAKES.crackHalfWidth)}, crackDistance + roadFootprint * 0.5) - max(-${glsl(TAR_SNAKES.crackHalfWidth)}, crackDistance - roadFootprint * 0.5), 0.0);
float tarCrack = min(1.0, crackBand / max(roadFootprint, 0.0001)) * crackKept;
tarSeal = max(tarSnake, tarCrack);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${TAR_SNAKES.colour.map(glsl).join(', ')}), tarSeal * ${glsl(TAR_SNAKES.cover)});
}
`;

const ROAD_NOISE = `float roadHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float roadNoise(vec2 p){
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(roadHash(cell), roadHash(cell + vec2(1.0, 0.0)), f.x), mix(roadHash(cell + vec2(0.0, 1.0)), roadHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
float filteredRoadNoise(vec2 p, float footprint){
  float detail = 1.0 - smoothstep(${ROAD.noiseFootprint.join(', ')}, footprint);
  if (detail <= 0.0) return 0.5;
  return mix(0.5, roadNoise(p), detail);
}`;

const ROAD_PARS = `${WAKE_SHADER}
uniform sampler2D tReflection;
uniform float uWetness;
uniform float uStandingWater;
uniform float uMirror;
uniform float uMirrorLevel;
uniform float uMirrorGain;
uniform float uTarSeal;
uniform float uLaneWidth;
uniform float uRoadEdge;
varying vec4 vReflectionCoord;
varying vec3 vRoadWorld;
${ROAD_NOISE}`;

const mirrorTap = ([at, share]: readonly [number, number]): string => {
  const span = at < 0 ? 'low' : 'high', box = `${span} * ${glsl(STREAK.box)}`;
  return `textureGrad(tReflection, vec2(at.x, at.y - max(${glsl(at)} * ${span} + shift, -rise)), vec2(max(side, ${box} * size.y / uMirrorStretch) / size.x, 0.0), vec2(0.0, max(${box}, side / size.y))).rgb * ${glsl(share)}`;
};

export const WET_MIRROR = `uniform float uMirrorStretch;
float roadLamps = 1.0, roadBroken = 0.0;
float wetShare(vec3 eye, float film){
  float steep = clamp(eye.y / max(length(eye), 0.01), 0.0, 1.0), most = mix(${WET_SHARE.most.map(glsl).join(', ')}, film);
  return most * (1.0 - exp(-(${glsl(WET_SHARE.water)} + ${glsl(1 - WET_SHARE.water)} * pow(max(1.0 - steep, 0.0), 5.0)) * uMirrorGain * mix(1.0, ${glsl(WET_SHARE.near.keep)}, smoothstep(${WET_SHARE.near.steep.map(glsl).join(', ')}, steep)) * mix(${WET_SHARE.gain.map(glsl).join(', ')}, film) / most));
}
vec3 wetMirror(vec2 at, vec3 eye, float ahead, float film, float grit){
  vec2 size = vec2(textureSize(tReflection, 0));
  float away = max(length(eye), 0.01), lean = mix(${STREAK.lean.map(glsl).join(', ')}, film) * ${glsl(STREAK.reach)} / (${glsl(STREAK.reach)} + away);
  float rise = max(eye.y, 0.0) / max(ahead, 0.0001) * ${glsl(STREAK.rise)}, low = min(lean, rise), high = lean * ${glsl(STREAK.above)}, shift = grit * lean * ${glsl(STREAK.grit)};
  float side = max(lean * 2.0 * clamp(eye.y / away, 0.0, 1.0) * size.y, max(length(fwidth(at) * size), ${glsl(STREAK.finest)}));
  vec3 seen = ${STREAK.taps.map(mirrorTap).join('\n    + ')};
  float bright = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  return seen * mix(1.0, clamp(pow(max(bright / ${glsl(LAMP_PULL.middle)}, 0.0), ${glsl(LAMP_PULL.curve)}), ${LAMP_PULL.range.map(glsl).join(', ')}), roadLamps) * (1.0 + grit * ${glsl(STREAK.sparkle)});
}`;

const STREAK_PARS = `uniform float uGrain;
uniform float uSmear;
uniform float uStreaks;`;

const TAIL_PARS = `uniform vec4 uTail;
uniform float uTailGain;`;

const SOFT_PARS = `
${STREAK_PARS}
${TAIL_PARS}
${WET_MIRROR}`;

const soften = (chunk: string, look: string): string => chunk.replace(look, look.replace('texture2D', 'textureGrad').replace(' )', ', roadAcross, roadAlong )'));

const SOFT_ASPHALT = `vec2 roadStep = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * mix(exp2(uGrain), 1.0, uStreaks), roadAcross = vec2(max(roadStep.x, 0.00001), 0.0), roadAlong = vec2(0.0, max(roadStep.y, uSmear * uStreaks));
${soften(THREE.ShaderChunk.map_fragment, 'texture2D( map, vMapUv )')}
diffuseColor.rgb = diffuse * dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * vec3(${ROAD.hue.join(', ')});`;
const stonesLaid = (pace: number): string => {
  const across = glsl(STONES.size), along = glsl(Number((STONES.size * pace).toFixed(4))), at = `vMapUv * vec2(${across}, ${along}) + vec2(${STONES.shift.map(glsl).join(', ')})`;
  return `textureGrad(map, ${at}, vec2(stoneStep.x * ${across}, 0.0), vec2(0.0, stoneStep.y * ${along})).g - textureLod(map, ${at}, ${glsl(STONES.ground)}).g`;
};
export const WET_STONES = `float stones = 0.0, stoneSeen = 0.0, stoneRough = clamp(sampledDiffuseColor.g / ${glsl(STREAK.gritMiddle)} - 1.0, ${STREAK.gritRange.map(glsl).join(', ')});
if (uWetness * uStreaks > 0.0) {
  stoneSeen = (1.0 - smoothstep(${STONES.seen.map(glsl).join(', ')}, roadStep.x * ${glsl(ROAD.tileMetres)})) * uWetness;
  if (stoneSeen > 0.0) {
    vec2 stoneStep = max(roadStep, vec2(0.00001));
    float stoneRush = smoothstep(${STONES.rush.map(glsl).join(', ')}, uSmear);
    if (stoneRush < 1.0) stones += (${stonesLaid(1)}) * (1.0 - stoneRush) * ${glsl(STONES.still)};
    if (stoneRush > 0.0) stones += (${stonesLaid(STONES.rushed)}) * stoneRush;
    stones *= stoneSeen * ${glsl(STONES.gain)};
  }
}`;
const SOFT_ROUGHNESS = soften(THREE.ShaderChunk.roughnessmap_fragment, 'texture2D( roughnessMap, vRoughnessMapUv )');
const SOFT_NORMAL = soften(THREE.ShaderChunk.normal_fragment_maps, 'texture2D( normalMap, vNormalMapUv )');

export interface RoadRush {
  readonly uGrain: THREE.IUniform<number>;
  readonly uSmear: THREE.IUniform<number>;
  readonly uStreaks: THREE.IUniform<number>;
  readonly uTail: THREE.IUniform<THREE.Vector4>;
  readonly uTailGain: THREE.IUniform<number>;
}

export function streakAsphalt(material: THREE.MeshStandardMaterial, rush: RoadRush): void {
  const dress = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${key.call(material)}-streaked`;
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    Object.assign(shader.uniforms, rush);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${STREAK_PARS}`)
      .replace('#include <map_fragment>', SOFT_ASPHALT)
      .replace('#include <roughnessmap_fragment>', SOFT_ROUGHNESS)
      .replace('#include <normal_fragment_maps>', SOFT_NORMAL);
  };
}

const asphalt = (localLanes: boolean, streaked: boolean): string => `vec2 roadMetres = vMapUv * ${(localLanes ? ROAD.scannedTileMetres : ROAD.tileMetres).toFixed(1)};
float acrossRoad = abs(roadMetres.x);
float roadEdge = ${localLanes ? 'vRoadProfile.y' : 'uRoadEdge'};
float lanePosition = ${localLanes ? 'acrossRoad - vRoadProfile.x' : 'mod(acrossRoad, uLaneWidth) - uLaneWidth * 0.5'};
float shoulder = smoothstep(roadEdge - 0.54, roadEdge + 0.38, acrossRoad);
float wheelPath = (1.0 - smoothstep(0.17, 0.59, abs(abs(lanePosition) - 0.81))) * (1.0 - shoulder);
vec2 drainCell = roadMetres * vec2(${streaked ? STREAK.basin.map(glsl).join(', ') : localLanes ? '0.83, 0.24' : '0.83, 0.11'});
float roadFootprint = length(fwidth(vRoadWorld.xz));
float drainage = filteredRoadNoise(drainCell, length(fwidth(drainCell)));
float aggregate = filteredRoadNoise(vRoadWorld.xz * 1.3 + 17.0, roadFootprint * 1.3);
float resurfacing = filteredRoadNoise(vRoadWorld.xz * 0.09 + 41.0, roadFootprint * 0.09);
float pooling = drainage * 0.74 + aggregate * 0.14 + resurfacing * 0.12 + shoulder * 0.07 - wheelPath * 0.14;
float basinLevel = pooling - mix(0.94, 0.46, uStandingWater);
float shore = max(0.025, fwidth(basinLevel));
float puddle = smoothstep(-shore, shore, basinLevel) * smoothstep(0.0, 0.08, uStandingWater);
float damp = uWetness * mix(0.56, 1.0, drainage);
float joinWidth = max(fwidth(acrossRoad), 0.035);
float joinCoverage = 1.0 - smoothstep(0.03, 0.11 + joinWidth, abs(acrossRoad - roadEdge + 0.34));
float pavingJoin = joinCoverage * (1.0 - smoothstep(0.12, 0.42, joinWidth)) * smoothstep(0.24, 0.62, drainage);
float binder = mix(0.84, 1.12, smoothstep(0.21, 0.79, resurfacing));
float distanceFilter = smoothstep(${ROAD.rippleFootprint.join(', ')}, roadFootprint);
${streaked ? `${SOFT_ASPHALT}\n${WET_STONES}` : '#include <map_fragment>'}
diffuseColor.rgb *= binder * mix(1.04, 0.69, damp)
  * (1.0 - wheelPath * 0.07 - puddle * 0.15 - pavingJoin * 0.18)
  * mix(0.93, 1.09, aggregate);`;

const WORN_MAPS = `uniform sampler2D tWornColour;
uniform sampler2D tWornNormal;
uniform sampler2D tWornRoughness;
uniform float uWornReady;`;

const MALIBU_ASPHALT = `
vec2 wornUv = vRoadWorld.xz / ${glsl(ROAD.wornTileMetres)};
float wornShare = smoothstep(${ROAD.wornPatch.join(', ')}, resurfacing) * uWornReady;
vec4 scan = texture2D(roughnessMap, vRoughnessMapUv);
float gutter = 1.0 - smoothstep(0.2, 2.05, abs(roadEdge - acrossRoad));
vec3 wornColour = texture2D(tWornColour, wornUv).rgb * vec3(0.56, 0.59, 0.61) * mix(1.03, 0.69, damp);
diffuseColor.rgb = mix(diffuseColor.rgb, wornColour, wornShare);
scan.g = mix(scan.g, texture2D(tWornRoughness, wornUv).g, wornShare);
float basin = 0.56 * drainage + 0.24 * resurfacing + 0.13 * aggregate + 0.24 * gutter + 0.055 * wheelPath;
float depression = basin + (0.49 - scan.r) * 0.23;
float level = depression - mix(1.12, 0.59, uStandingWater);
float edgeWidth = max(0.014, fwidth(level));
puddle = smoothstep(-edgeWidth, edgeWidth, level);
float dampRim = smoothstep(-0.10 - edgeWidth, -edgeWidth, level);
damp = max(damp, dampRim * 0.79);
diffuseColor.rgb *= mix(1.0, 0.58, dampRim) * mix(1.0, 0.84, puddle);
float nearGrit = 1.0 - smoothstep(0.055, 0.19, roadFootprint);
float exposedStone = smoothstep(0.42, 0.7, filteredRoadNoise(vRoadWorld.xz * 5.1 + 31.0, roadFootprint * 5.1));
float vergeWear = smoothstep(0.29, 0.87, mix(aggregate, resurfacing, 0.42)) * shoulder;
diffuseColor.rgb *= mix(1.0, mix(0.91, 1.11, exposedStone), nearGrit);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.155, 0.111), vergeWear * 0.24 * (1.0 - uWetness * 0.48));
${TAR_SEAL}`;

const ONE_SAMPLE = 'vec3 roadSample = textureLod(tReflection, roadUv, max(surfaceMip, footprintMip)).rgb;';

const MIRROR_VIEW = `vec3 roadView = normalize(cameraPosition - vRoadWorld);
  float roadFresnel = 0.025 + 0.975 * pow(max(1.0 - roadView.y, 0.0), 5.0);`;

export const mirrorBorder = (name: string, at: string): string => `vec2 ${name} = smoothstep(vec2(${glsl(MIRROR_EDGE.gone)}), vec2(${glsl(MIRROR_EDGE.whole)}), min(${at}, 1.0 - ${at}));`;

const MIRROR_BORDER = mirrorBorder('roadBorder', 'roadUv');

const MIRROR_BLUR = `${MIRROR_BORDER}
  vec2 roadTexels = fwidth(roadUv) * vec2(textureSize(tReflection, 0));
  float footprintMip = log2(max(1.0, length(roadTexels)));
  float puddleMip = mix(${ROAD.puddleMip.join(', ')}, distanceFilter);
  float surfaceMip = mix(${ROAD.asphaltMip}, puddleMip, puddle) + uMirrorLevel;`;

const STREAKED = `float roadGrit = stoneRough * (1.0 - distanceFilter) * (1.0 - uGrain * ${glsl(SOFT_GRAIN.grit)}) + roadBroken;
  roadGrit = clamp(roadGrit + stones * ${glsl(STONES.grit)}, ${STONES.gritRange.map(glsl).join(', ')});
  vec3 roadSample = wetMirror(roadUv, roadEye, vReflectionCoord.w, puddle, roadGrit);`;

const { stones: tailStones, shade: tailShade, rushing: tailRushing } = TAIL_ON_ROAD;

const tailSheen = (film: string): string => `
if (uWetness > 0.0) {
  vec2 tailAway = vRoadWorld.xz - uTail.xy, tailWay = cameraPosition.xz - uTail.xy;
  float tailFar = max(length(tailWay), 0.01);
  tailWay /= tailFar;
  vec2 tailSide = vec2(tailWay.y, -tailWay.x);
  float tailRun = dot(tailAway, tailWay), tailLeft = max(tailFar - tailRun, 0.0), tailOff = abs(dot(tailAway, tailSide)), tailEye = max(cameraPosition.y - vRoadWorld.y, 0.1);
  float tailGap = ${glsl(TAIL_ON_ROAD.apart)} * abs(dot(tailSide, vec2(uTail.w, -uTail.z))) - tailOff;
  float tailNear = length(vec3(tailGap, ${glsl(TAIL_ON_ROAD.height)}, tailRun)), tailSight = length(vec3(tailOff, tailEye, tailLeft)), tailRise = ${glsl(TAIL_ON_ROAD.height)} / tailNear + tailEye / tailSight;
  float tailLean = (tailLeft / tailSight - tailRun / tailNear) / tailRise;
  vec2 tailMiss = vec2(max(abs(tailGap / tailNear - tailOff / tailSight) - ${glsl(TAIL_ON_ROAD.half)} / tailNear, 0.0) / tailRise / ${glsl(TAIL_ON_ROAD.side)}, tailLean / (tailLean > 0.0 ? ${glsl(TAIL_ON_ROAD.long[0])} : ${glsl(TAIL_ON_ROAD.long[1])}));
  float tailShown = smoothstep(${TAIL_ON_ROAD.seen.map(glsl).join(', ')}, -dot(tailWay, uTail.zw)), tailLobe = exp(-0.5 * dot(tailMiss, tailMiss)) * smoothstep(${TAIL_ON_ROAD.begin.map(glsl).join(', ')}, tailRun) * tailShown / (1.0 + tailNear * tailNear * ${glsl(TAIL_ON_ROAD.fades)}), tailFirm = pow(max(tailLobe, 0.0), ${glsl(tailStones.spill)});
  float tailBits = max(stones - mix(${tailStones.from.map(glsl).join(', ')}, tailFirm), 0.0) * ${glsl(tailStones.gain)};
  float tailRush = smoothstep(${STONES.rush.map(glsl).join(', ')}, uSmear), tailSkirt = pow(max(tailLobe, 0.0), ${glsl(TAIL_ON_ROAD.plain.wider)});
  float tailLight = mix((tailLobe * ${glsl(TAIL_ON_ROAD.plain.core)} + tailSkirt * ${glsl(TAIL_ON_ROAD.plain.skirt)}) * (1.0 + stoneRough * ${glsl(TAIL_ON_ROAD.plain.grain)}), tailLobe * mix(${glsl(TAIL_ON_ROAD.soft)}, ${glsl(tailRushing.soft)}, tailRush) + tailSkirt * ${glsl(tailRushing.skirt)} * tailRush + tailBits / (1.0 + tailBits * ${glsl(tailStones.held)}) * tailFirm * mix(1.0, ${glsl(tailRushing.stones)}, tailRush), stoneSeen);
  outgoingLight *= 1.0 - exp(-max(tailRun, 0.0) / ${glsl(tailShade.reach)}) * (1.0 - smoothstep(${tailShade.half.map(glsl).join(', ')}, tailOff)) * smoothstep(${tailShade.begin.map(glsl).join(', ')}, tailRun) * tailShown * ${glsl(tailShade.dark)} * uWetness;
  outgoingLight += vec3(${TAIL_ON_ROAD.colour.map(glsl).join(', ')}) * tailLight * mix(1.0, ${glsl(TAIL_ON_ROAD.film)}, ${film}) * uWetness * uTailGain * (1.0 + roadBroken);
}`;

const STONE_GLINTS = `
if (stoneSeen > 0.0) {
  vec3 stoneLight = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.002));
  outgoingLight += mix(stoneLight, vec3(dot(stoneLight, vec3(0.2126, 0.7152, 0.0722))), ${glsl(STONES.glint.white)}) * min(max(stones - ${glsl(STONES.glint.from)}, 0.0) * ${glsl(STONES.glint.gain)}, ${glsl(STONES.glint.most)}) * (1.0 - puddle * ${glsl(STONES.glint.film)}) * (1.0 - smoothstep(${STONES.glint.seen.map(glsl).join(', ')}, roadStep.x * ${glsl(ROAD.tileMetres)}));
}`;

const roadReflection = (retained: boolean, streaked: boolean): string => `if (uMirror > 0.0) {
  ${streaked ? 'vec3 roadEye = cameraPosition - vRoadWorld;' : MIRROR_VIEW}
  vec2 roadRipple = ${streaked ? 'mapN.xy * vec2(clamp(roadEye.y / max(length(roadEye), 0.01), 0.0, 1.0), 1.0)' : '(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0)'} * mix(${STREAK.ripple.join(', ')}, puddle) * (1.0 - distanceFilter);
  vec2 roadUv = vReflectionCoord.xy / max(vReflectionCoord.w, 0.0001) + roadRipple + tireSlope * ${WAKE.distortion};
  ${streaked ? `${MIRROR_BORDER}\n  ${STREAKED}` : `${MIRROR_BLUR}\n  ${ONE_SAMPLE}`}
  vec3 roadMirror = ${finiteRgb('roadSample')};
  if (vReflectionCoord.w > 0.0) {
    outgoingLight += roadMirror * ${streaked ? 'wetShare(roadEye, puddle)' : `roadFresnel * mix(${glsl(STREAK.matte)}, 1.04, puddle)`} * ${retained ? 'max(damp, puddle)' : 'damp'} * uMirror${streaked ? '' : ' * uMirrorGain'} * roadBorder.x * roadBorder.y;
  }
}${streaked ? `${STONE_GLINTS}${tailSheen('puddle')}` : ''}`;

const PAINT_MIRROR = `if (uMirror * uWetness > 0.0) {
  float paintFilm = mix(${WET_PAINT.film.join(', ')}, paintWeather);
  vec3 roadEye = cameraPosition - vRoadWorld;
  vec2 roadUv = vReflectionCoord.xy / max(vReflectionCoord.w, 0.0001);
  ${MIRROR_BORDER}
  vec3 roadSample = wetMirror(roadUv, roadEye, vReflectionCoord.w, paintFilm, 0.0);
  vec3 roadMirror = ${finiteRgb('roadSample')};
  if (vReflectionCoord.w > 0.0) {
    outgoingLight += roadMirror * wetShare(roadEye, paintFilm) * ${glsl(WET_PAINT.keep)} * uWetness * uMirror * roadBorder.x * roadBorder.y;
  }
}`;

const stretchOf = (renderer: THREE.WebGLRenderer | null): THREE.IUniform<number> => ({ value: Math.max(1, Math.min(STREAK.probes, renderer?.capabilities.getMaxAnisotropy() ?? 1)) });

export interface RoadSurface {
  readonly material: THREE.MeshStandardMaterial;
  readonly wetness: THREE.IUniform<number>;
  readonly tarSeal: THREE.IUniform<number>;
  readonly streaks: THREE.IUniform<number>;
  readonly rush: RoadRush;
  readonly wake: WheelWake;
  updateRain(rain: number, seconds: number): void;
  follow(car: RoadRider): void;
}

export interface RoadRider {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed?: number;
  readonly brakeLevel?: number;
  readonly dt?: number;
}

export function createRoadSurface(reflection: PlanarReflection, laneWidth: number, edge: number, mirrorGain: number = 1, wornMalibu: boolean = false, streaked: boolean = false): RoadSurface {
  const wetness: THREE.IUniform<number> = { value: 1 };
  const tarSeal: THREE.IUniform<number> = { value: 1 };
  const wake = new WheelWake();
  const retained = { value: 0 };
  const tailGain: THREE.IUniform<number> = { value: TAIL_ON_ROAD.gain };
  if (streaked) reflection.smear(STREAK.probes);
  let initialRain = !wornMalibu;
  const worn = wornMalibu ? surfaceMaps('worn_asphalt') : null;
  const wornReady = { value: 0 };
  const grain: THREE.IUniform<number> = { value: 0 }, smear: THREE.IUniform<number> = { value: 0 }, streaks: THREE.IUniform<number> = { value: 1 }, tail: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 0, 0, 1) }, rush: RoadRush = { uGrain: grain, uSmear: smear, uStreaks: streaks, uTail: tail, uTailGain: tailGain };
  const material = new THREE.MeshStandardMaterial({
    ...surfaceMaps('asphalt', wornMalibu ? ROAD.tileMetres / ROAD.scannedTileMetres : 1),
    color: ROAD.tint,
    roughness: 1,
    metalness: 0,
    envMapIntensity: ROAD.environmentIntensity,
  });
  material.customProgramCacheKey = () => wornMalibu ? 'malibu-worn-asphalt' : streaked ? 'pbr-streaked-road' : 'pbr-wet-road';
  material.onBeforeCompile = (shader, renderer) => {
    const profile = wornMalibu ? '\nvarying vec2 vRoadProfile;' : '';
    const profileAttribute = wornMalibu ? '\nattribute vec2 aRoadProfile;' : '';
    const assignProfile = wornMalibu ? '\nvRoadProfile = aRoadProfile;' : '';
    shader.uniforms['tReflection'] = { value: reflection.target.texture };
    shader.uniforms['uReflectionMatrix'] = { value: reflection.textureMatrix };
    shader.uniforms['uWaves'] = { value: wake.waves };
    shader.uniforms['uWetness'] = wetness;
    shader.uniforms['uTarSeal'] = tarSeal;
    shader.uniforms['uStandingWater'] = retained;
    shader.uniforms['uMirror'] = reflection.strength;
    shader.uniforms['uMirrorLevel'] = reflection.level;
    shader.uniforms['uMirrorGain'] = { value: mirrorGain };
    shader.uniforms['uLaneWidth'] = { value: laneWidth };
    shader.uniforms['uRoadEdge'] = { value: edge };
    if (streaked) Object.assign(shader.uniforms, rush, { uMirrorStretch: stretchOf(renderer) });
    if (worn) {
      shader.uniforms.tWornColour = { value: worn.map };
      shader.uniforms.tWornNormal = { value: worn.normalMap };
      shader.uniforms.tWornRoughness = { value: worn.roughnessMap };
      shader.uniforms.uWornReady = wornReady;
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uReflectionMatrix;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;' + profile + profileAttribute)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 roadWorld = modelMatrix * vec4(transformed, 1.0);\nvRoadWorld = roadWorld.xyz;\nvReflectionCoord = uReflectionMatrix * roadWorld;' + assignProfile);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROAD_PARS}${streaked ? SOFT_PARS : ''}${profile}${worn ? '\n' + WORN_MAPS : ''}`)
      .replace('#include <map_fragment>', asphalt(wornMalibu, streaked) + (wornMalibu ? MALIBU_ASPHALT : ''))
      .replace('#include <roughnessmap_fragment>', (wornMalibu ? `float roughnessFactor = mix(roughness * scan.g, ${glsl(TAR_SNAKES.roughness)}, tarSeal);` : streaked ? SOFT_ROUGHNESS : '#include <roughnessmap_fragment>') + `\nfloat wetRoughness = mix(${ROAD.puddleRoughness.join(', ')}, distanceFilter);
roughnessFactor = clamp(mix(roughnessFactor * mix(1.0, 0.72, damp) + shoulder * 0.1, wetRoughness, puddle), ${ROAD.puddleRoughness[0]}, 1.0);`)
      .replace('#include <normal_fragment_maps>', (worn ? THREE.ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(tWornNormal, wornUv).xyz, wornShare) * 2.0 - 1.0;',
      ) : streaked ? SOFT_NORMAL : '#include <normal_fragment_maps>') + `\nnormal = normalize(mix(normal, nonPerturbedNormal, max(puddle * 0.9, ${streaked ? `max(distanceFilter, uGrain * ${glsl(SOFT_GRAIN.flat)})` : 'distanceFilter'})));\nvec2 tireSlope = wakeSlope(vRoadWorld.xz, puddle, roadFootprint);\nnormal = normalize(normal + mat3(viewMatrix) * vec3(tireSlope.x, 0.0, tireSlope.y));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
vec3 glint = reflectedLight.directSpecular;
float peak = max(glint.r, max(glint.g, glint.b));
reflectedLight.directSpecular /= 1.0 + max(0.0, peak - 0.42) * smoothstep(0.0, 0.65, puddle) * 2.2;`)
      .replace('#include <opaque_fragment>', `${roadReflection(wornMalibu, streaked)}\n#include <opaque_fragment>${streaked ? `\ngl_FragColor.a = 1.0 - mix(${glsl(STREAK.stillDamp)}, 1.0, puddle) * uWetness * ${glsl(STREAK.still)};` : ''}`);
  };
  return { material, wetness, tarSeal, streaks, rush, wake, updateRain(rain, seconds) {
    wake.step(seconds);
    const amount = Math.max(0, Math.min(1, rain));
    wetness.value = THREE.MathUtils.lerp(ROAD.dryWetness, 1, amount);
    headlightOnRoad.share = 1;
    retained.value = initialRain ? amount : standingWater(retained.value, amount, seconds);
    initialRain = false;
    if (worn && worn.map.image && worn.normalMap.image && worn.roughnessMap.image) {
      wornReady.value = lerp(wornReady.value, 1, Math.min(1, seconds / ROAD.wornBlendSeconds));
    }
  }, follow({ x, z, yaw, speed = 0, brakeLevel = 0, dt = 0 }) {
    const ahead = Math.sin(yaw), side = Math.cos(yaw);
    grain.value = damp(grain.value, grainBlur(speed), SOFT_GRAIN.rate, dt);
    smear.value = damp(smear.value, grainSmear(speed), SOFT_GRAIN.rate, dt);
    tail.value.set(x - ahead * TAIL_ON_ROAD.behind, z - side * TAIL_ON_ROAD.behind, ahead, side);
    tailGain.value = TAIL_ON_ROAD.gain + TAIL_ON_ROAD.brakeGain * (Number.isFinite(brakeLevel) ? clamp(brakeLevel, 0, 1) : 0);
    headlightOnRoad.share = headlightShareOn(wetness.value);
  } };
}

export interface WetPaint {
  readonly reflection: PlanarReflection;
  readonly wetness: THREE.IUniform<number>;
  readonly gain: number;
  readonly rush?: RoadRush;
}

function mirrorPaint(shader: Parameters<THREE.Material['onBeforeCompile']>[0], renderer: THREE.WebGLRenderer | null, { reflection, wetness, gain, rush }: WetPaint): void {
  Object.assign(shader.uniforms, {
    tReflection: { value: reflection.target.texture }, uReflectionMatrix: { value: reflection.textureMatrix },
    uWetness: wetness, uMirror: reflection.strength, uMirrorGain: { value: gain }, uMirrorStretch: stretchOf(renderer),
  });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform mat4 uReflectionMatrix;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;')
    .replace('vPaintAcross = uv.x;', 'vPaintAcross = uv.x;\nvRoadWorld = (modelMatrix * paintPosition).xyz;\nvReflectionCoord = uReflectionMatrix * vec4(vRoadWorld, 1.0);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D tReflection;\nuniform float uWetness;\nuniform float uMirror;\nuniform float uMirrorGain;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;\n' + WET_MIRROR)
    .replace('#include <opaque_fragment>', `${PAINT_MIRROR}${rush ? tailSheen(glsl(WET_PAINT.tail)) : ''}\n#include <opaque_fragment>`);
}

const PAINT_STREAKS = `
float paintRush = min(uSmear * ${glsl(ROAD.tileMetres / PAINT_RUSH.full)}, 1.0) * uStreaks;
float paintRun = filteredRoadNoise(vec2(vPaintAcross * ${glsl(PAINT_RUSH.across)}, dot(vPaintWorld, vec2(0.7071)) * ${glsl(PAINT_RUSH.along)}), fwidth(vPaintAcross) * ${glsl(PAINT_RUSH.across)});
chipped = mix(chipped, smoothstep(${PAINT_RUSH.over.map(glsl).join(', ')}, paintRun * 0.66 + paintWeather * 0.34 - edgeDistance * 0.32) * ${glsl(PAINT_RUSH.share)}, paintRush);
flecks = mix(flecks, paintRun, paintRush);`;

const PAINT_CHIPPED = 'diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.2 * paintWeather), vec3(0.078, 0.079, 0.081), chipped * nearPaint * 0.85);';
const PAINT_WORN_THROUGH = 'diffuseColor *= vec4(vec3(0.8 + 0.2 * paintWeather), 1.0 - chipped * nearPaint * 0.85);';

export function roadPaint(colour: number, roughness: number, wet?: WetPaint): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: colour, roughness, transparent: Boolean(wet?.rush), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader, renderer) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaintWorld;\nvarying float vPaintAcross;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 paintPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  paintPosition = instanceMatrix * paintPosition;
#endif
vPaintWorld = (modelMatrix * paintPosition).xz;
vPaintAcross = uv.x;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPaintWorld;\nvarying float vPaintAcross;\n${ROAD_NOISE}${wet?.rush ? `\n${STREAK_PARS}\n${TAIL_PARS}\nfloat stones = 0.0, stoneSeen = 0.0, stoneRough = 0.0;` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float paintFootprint = length(fwidth(vPaintWorld));
float nearPaint = 1.0 - smoothstep(${ROAD.paintFootprint.join(', ')}, paintFootprint);
float flecks = filteredRoadNoise(vPaintWorld * 37.0, paintFootprint * 37.0);
float paintWeather = filteredRoadNoise(vPaintWorld * 3.6, paintFootprint * 3.6);
float edgeDistance = min(vPaintAcross, 1.0 - vPaintAcross);
float chipped = smoothstep(0.56, 0.82, flecks * 0.66 + paintWeather * 0.34 - edgeDistance * 0.32);${wet?.rush ? PAINT_STREAKS : ''}
${wet?.rush ? PAINT_WORN_THROUGH : PAINT_CHIPPED}`);
    if (wet) mirrorPaint(shader, renderer, wet);
    if (wet?.rush) Object.assign(shader.uniforms, wet.rush);
  };
  if (wet) material.customProgramCacheKey = () => wet.rush ? 'wet-road-paint-streaked' : 'wet-road-paint';
  return material;
}
