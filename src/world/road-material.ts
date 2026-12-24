import * as THREE from 'three';
import { SHUTTER } from '../render/camera-shutter.ts';
import { finiteRgb } from '../render/lens-pass.ts';
import type { PlanarReflection } from '../render/reflection.ts';
import { WAKE, WAKE_SHADER, WheelWake } from './wheel-wake.ts';
import { standingWater } from './road-water.ts';
import { damp, lerp } from '../../sim/math.ts';
import { surfaceMaps } from './surfaces.ts';

export const ROAD = {
  tileMetres: 6,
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

export const STREAK = {
  spread: [0.078, 0.007],
  height: 0.85,
  below: 0.65,
  taps: [[-0.8, 0.3], [0.3, 0.32], [1.35, 0.24], [2.6, 0.14]],
  grit: 0.8,
  gritMiddle: 0.228,
  gritRange: [-0.7, 1.1],
  matte: [0.25, 0.34],
  roll: { from: 0.6, most: 1 },
  basin: [0.36, 0.2],
  still: 0.72,
} as const;

export const WET_PAINT = { film: [0.76, 0.96], smooth: 0.6 } as const;

export const SOFT_GRAIN = { texels: 1024, most: 3.2, rate: 5, flat: 0.24 } as const;

export const TAIL_ON_ROAD = {
  behind: 2.05,
  apart: 0.6,
  height: 0.7,
  wide: [0.17, 0.07],
  begin: -0.35,
  fade: 0.5,
  seen: [0.1, 0.6],
  colour: [1, 0.04, 0.014],
  gain: 0.12,
  matte: 0.62,
} as const;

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

const SOFT_PARS = `
uniform float uGrain;
uniform vec4 uTail;`;

const soften = (chunk: string, look: string): string => chunk.replace(look, look.replace(' )', ', uGrain )'));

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
${streaked ? soften(THREE.ShaderChunk.map_fragment, 'texture2D( map, vMapUv )') : '#include <map_fragment>'}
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

export const MIRROR_ROLL = `float roadGlance = roadFresnel * uMirrorGain;
  roadGlance = min(roadGlance, ${glsl(STREAK.roll.from)}) + ${glsl(STREAK.roll.most - STREAK.roll.from)} * (1.0 - exp(min(${glsl(STREAK.roll.from)} - roadGlance, 0.0) / ${glsl(STREAK.roll.most - STREAK.roll.from)}));`;

const MIRROR_BLUR = `vec2 roadBorder = smoothstep(vec2(0.0), vec2(0.016), min(roadUv, 1.0 - roadUv));
  vec2 roadTexels = fwidth(roadUv) * vec2(textureSize(tReflection, 0));
  float footprintMip = log2(max(1.0, length(roadTexels)));
  float puddleMip = mix(${ROAD.puddleMip.join(', ')}, distanceFilter);
  float surfaceMip = mix(${ROAD.asphaltMip}, puddleMip, puddle) + uMirrorLevel;`;

const MIRROR_SPREAD = `float roadSpread = mix(${STREAK.spread.join(', ')}, puddle), roadRise = max(cameraPosition.y - vRoadWorld.y, 0.0) / max(vReflectionCoord.w, 0.0001) * ${glsl(STREAK.below)};`;

const mirrorTaps = (grit: string): string => `vec3 roadSample = ${STREAK.taps.map(([at, share]) => `textureLod(tReflection, roadUv - vec2(0.0, max((${glsl(at)}${grit}) * roadSpread, -roadRise) * ${glsl(STREAK.height)}), roadMip).rgb * ${glsl(share)}`).join('\n    + ')};`;

const STREAKED = `${MIRROR_SPREAD}
  float roadGrit = clamp(sampledDiffuseColor.g / ${glsl(STREAK.gritMiddle)} - 1.0, ${STREAK.gritRange.map(glsl).join(', ')}) * ${glsl(STREAK.grit)} * (1.0 - distanceFilter), roadMip = max(surfaceMip, footprintMip);
  ${mirrorTaps(' + roadGrit')}`;

const TAIL_SHEEN = `
if (uWetness > 0.0) {
  vec2 tailAway = vRoadWorld.xz - uTail.xy, tailWay = cameraPosition.xz - uTail.xy;
  float tailFar = max(length(tailWay), 0.01);
  tailWay /= tailFar;
  vec2 tailSide = vec2(tailWay.y, -tailWay.x);
  float tailRun = dot(tailAway, tailWay), tailMirror = tailFar * ${glsl(TAIL_ON_ROAD.height)} / max(cameraPosition.y - vRoadWorld.y + ${glsl(TAIL_ON_ROAD.height)}, ${glsl(TAIL_ON_ROAD.height)});
  float tailApart = ${glsl(TAIL_ON_ROAD.apart)} * abs(dot(tailSide, vec2(uTail.w, -uTail.z))) * (1.0 - clamp(tailRun / tailFar, 0.0, 1.0));
  float tailWide = (abs(dot(tailAway, tailSide)) - tailApart) / (${glsl(TAIL_ON_ROAD.wide[0])} + max(tailRun, 0.0) * ${glsl(TAIL_ON_ROAD.wide[1])});
  float tailLight = smoothstep(${glsl(TAIL_ON_ROAD.begin)}, max(tailMirror, 0.1), tailRun) * exp(-tailWide * tailWide - max(tailRun - tailMirror, 0.0) * ${glsl(TAIL_ON_ROAD.fade)}) * smoothstep(${TAIL_ON_ROAD.seen.map(glsl).join(', ')}, -dot(tailWay, uTail.zw));
  outgoingLight += vec3(${TAIL_ON_ROAD.colour.map(glsl).join(', ')}) * tailLight * mix(${glsl(TAIL_ON_ROAD.matte)}, 1.0, puddle) * uWetness * ${glsl(TAIL_ON_ROAD.gain)};
}`;

const roadReflection = (retained: boolean, streaked: boolean): string => `if (uMirror > 0.0) {
  ${MIRROR_VIEW}
  vec2 roadRipple = ${streaked ? 'mapN.xy' : '(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0)'} * mix(0.033, 0.003, puddle) * (1.0 - distanceFilter);
  vec2 roadUv = vReflectionCoord.xy / max(vReflectionCoord.w, 0.0001) + roadRipple + tireSlope * ${WAKE.distortion};
  ${MIRROR_BLUR}
  ${streaked ? `${STREAKED}\n  ${MIRROR_ROLL}` : ONE_SAMPLE}
  vec3 roadMirror = ${finiteRgb('roadSample')};
  if (vReflectionCoord.w > 0.0) {
    outgoingLight += roadMirror * ${streaked ? `roadGlance * mix(${glsl(STREAK.matte[1])}, 1.0, puddle)` : `roadFresnel * mix(${glsl(STREAK.matte[0])}, 1.04, puddle)`} * ${retained ? 'max(damp, puddle)' : 'damp'} * uMirror${streaked ? '' : ' * uMirrorGain'} * roadBorder.x * roadBorder.y;
  }
}${streaked ? TAIL_SHEEN : ''}`;

const PAINT_MIRROR = `if (uMirror * uWetness > 0.0) {
  float puddle = ${glsl(WET_PAINT.smooth)}, distanceFilter = smoothstep(${ROAD.rippleFootprint.join(', ')}, paintFootprint);
  ${MIRROR_VIEW}
  vec2 roadUv = vReflectionCoord.xy / max(vReflectionCoord.w, 0.0001);
  ${MIRROR_BLUR}
  ${MIRROR_SPREAD}
  float roadMip = max(surfaceMip, footprintMip);
  ${mirrorTaps('')}
  ${MIRROR_ROLL}
  vec3 roadMirror = ${finiteRgb('roadSample')};
  if (vReflectionCoord.w > 0.0) {
    outgoingLight += roadMirror * roadGlance * mix(${WET_PAINT.film.join(', ')}, paintWeather) * uWetness * uMirror * roadBorder.x * roadBorder.y;
  }
}`;

export interface RoadSurface {
  readonly material: THREE.MeshStandardMaterial;
  readonly wetness: THREE.IUniform<number>;
  readonly tarSeal: THREE.IUniform<number>;
  readonly wake: WheelWake;
  updateRain(rain: number, seconds: number): void;
  follow(car: RoadRider): void;
}

export interface RoadRider {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed?: number;
  readonly dt?: number;
}

export function createRoadSurface(reflection: PlanarReflection, laneWidth: number, edge: number, mirrorGain: number = 1, wornMalibu: boolean = false, streaked: boolean = false): RoadSurface {
  const wetness: THREE.IUniform<number> = { value: 1 };
  const tarSeal: THREE.IUniform<number> = { value: 1 };
  const wake = new WheelWake();
  const retained = { value: 0 };
  let initialRain = !wornMalibu;
  const worn = wornMalibu ? surfaceMaps('worn_asphalt') : null;
  const wornReady = { value: 0 };
  const grain: THREE.IUniform<number> = { value: 0 }, tail: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 0, 0, 1) };
  const material = new THREE.MeshStandardMaterial({
    ...surfaceMaps('asphalt', wornMalibu ? ROAD.tileMetres / ROAD.scannedTileMetres : 1),
    color: ROAD.tint,
    roughness: 1,
    metalness: 0,
    envMapIntensity: ROAD.environmentIntensity,
  });
  material.customProgramCacheKey = () => wornMalibu ? 'malibu-worn-asphalt' : streaked ? 'pbr-streaked-road' : 'pbr-wet-road';
  material.onBeforeCompile = (shader) => {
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
    if (streaked) Object.assign(shader.uniforms, { uGrain: grain, uTail: tail });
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
      .replace('#include <roughnessmap_fragment>', (wornMalibu ? `float roughnessFactor = mix(roughness * scan.g, ${glsl(TAR_SNAKES.roughness)}, tarSeal);` : streaked ? soften(THREE.ShaderChunk.roughnessmap_fragment, 'texture2D( roughnessMap, vRoughnessMapUv )') : '#include <roughnessmap_fragment>') + `\nfloat wetRoughness = mix(${ROAD.puddleRoughness.join(', ')}, distanceFilter);
roughnessFactor = clamp(mix(roughnessFactor * mix(1.0, 0.72, damp) + shoulder * 0.1, wetRoughness, puddle), ${ROAD.puddleRoughness[0]}, 1.0);`)
      .replace('#include <normal_fragment_maps>', (worn ? THREE.ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(tWornNormal, wornUv).xyz, wornShare) * 2.0 - 1.0;',
      ) : streaked ? soften(THREE.ShaderChunk.normal_fragment_maps, 'texture2D( normalMap, vNormalMapUv )') : '#include <normal_fragment_maps>') + `\nnormal = normalize(mix(normal, nonPerturbedNormal, max(puddle * 0.9, ${streaked ? `max(distanceFilter, uGrain * ${glsl(SOFT_GRAIN.flat)})` : 'distanceFilter'})));\nvec2 tireSlope = wakeSlope(vRoadWorld.xz, puddle, roadFootprint);\nnormal = normalize(normal + mat3(viewMatrix) * vec3(tireSlope.x, 0.0, tireSlope.y));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
vec3 glint = reflectedLight.directSpecular;
float peak = max(glint.r, max(glint.g, glint.b));
reflectedLight.directSpecular /= 1.0 + max(0.0, peak - 0.42) * smoothstep(0.0, 0.65, puddle) * 2.2;`)
      .replace('#include <opaque_fragment>', `${roadReflection(wornMalibu, streaked)}\n#include <opaque_fragment>${streaked ? `\ngl_FragColor.a = 1.0 - puddle * uWetness * ${glsl(STREAK.still)};` : ''}`);
  };
  return { material, wetness, tarSeal, wake, updateRain(rain, seconds) {
    wake.step(seconds);
    const amount = Math.max(0, Math.min(1, rain));
    wetness.value = THREE.MathUtils.lerp(ROAD.dryWetness, 1, amount);
    retained.value = initialRain ? amount : standingWater(retained.value, amount, seconds);
    initialRain = false;
    if (worn && worn.map.image && worn.normalMap.image && worn.roughnessMap.image) {
      wornReady.value = lerp(wornReady.value, 1, Math.min(1, seconds / ROAD.wornBlendSeconds));
    }
  }, follow({ x, z, yaw, speed = 0, dt = 0 }) {
    const ahead = Math.sin(yaw), side = Math.cos(yaw);
    grain.value = damp(grain.value, grainBlur(speed), SOFT_GRAIN.rate, dt);
    tail.value.set(x - ahead * TAIL_ON_ROAD.behind, z - side * TAIL_ON_ROAD.behind, ahead, side);
  } };
}

export interface WetPaint {
  readonly reflection: PlanarReflection;
  readonly wetness: THREE.IUniform<number>;
  readonly gain: number;
}

function mirrorPaint(shader: Parameters<THREE.Material['onBeforeCompile']>[0], { reflection, wetness, gain }: WetPaint): void {
  Object.assign(shader.uniforms, {
    tReflection: { value: reflection.target.texture }, uReflectionMatrix: { value: reflection.textureMatrix },
    uWetness: wetness, uMirror: reflection.strength, uMirrorLevel: reflection.level, uMirrorGain: { value: gain },
  });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform mat4 uReflectionMatrix;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;')
    .replace('vPaintAcross = uv.x;', 'vPaintAcross = uv.x;\nvRoadWorld = (modelMatrix * paintPosition).xyz;\nvReflectionCoord = uReflectionMatrix * vec4(vRoadWorld, 1.0);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D tReflection;\nuniform float uWetness;\nuniform float uMirror;\nuniform float uMirrorLevel;\nuniform float uMirrorGain;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;')
    .replace('#include <opaque_fragment>', `${PAINT_MIRROR}\n#include <opaque_fragment>`);
}

export function roadPaint(colour: number, roughness: number, wet?: WetPaint): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: colour, roughness, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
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
      .replace('#include <common>', `#include <common>\nvarying vec2 vPaintWorld;\nvarying float vPaintAcross;\n${ROAD_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float paintFootprint = length(fwidth(vPaintWorld));
float nearPaint = 1.0 - smoothstep(${ROAD.paintFootprint.join(', ')}, paintFootprint);
float flecks = filteredRoadNoise(vPaintWorld * 37.0, paintFootprint * 37.0);
float paintWeather = filteredRoadNoise(vPaintWorld * 3.6, paintFootprint * 3.6);
float edgeDistance = min(vPaintAcross, 1.0 - vPaintAcross);
float chipped = smoothstep(0.56, 0.82, flecks * 0.66 + paintWeather * 0.34 - edgeDistance * 0.32);
diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.2 * paintWeather), vec3(0.078, 0.079, 0.081), chipped * nearPaint * 0.85);`);
    if (wet) mirrorPaint(shader, wet);
  };
  if (wet) material.customProgramCacheKey = () => 'wet-road-paint';
  return material;
}
