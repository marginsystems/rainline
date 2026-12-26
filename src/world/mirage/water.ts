import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { holdsLess, ownDevice, type Device } from '../../render/small-pictures.ts';
import { drawnOutside } from '../cabin/dry.ts';
import { seededRandom } from '../random.ts';
import { planFleet } from './anchorages.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { hazeAt, type MirageUniforms } from './finish.ts';
import { coarseLocator, groundAt, inHeadland, LAND, overWater } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import { HULL_MAP, hullMap } from './hull-map.ts';
import { PROBE_PARS } from './probes.ts';
import { offShore, SEA_WEATHER, seaWeather } from './sea-weather.ts';
import { handOver } from './sky.ts';

export const WATER = {
  size: 3000,
  waveTexture: 256,
  waveCount: 54,
  waveReach: 26,
  waveFalloff: 1.35,
  windAngle: 0.7,
  windSpread: 0.95,
  slopeRange: 3.2,
  heightRange: 1,
  peaked: { share: 0.3, passes: 3 },
  shoreTexture: 288,
  shoreHalf: 620,
  shoreDepth: 16,
  shoreLaterals: [-12.7, -14.5, -17, -21, -28, -33],
  shoreRise: [0, -3.6, -6.4, -9.5, -20, LAND.seabed],
  layers: [[61, -0.021, -0.017, 0.74, 0], [19.7, -0.044, -0.036, 0.8, 0.42], [6.1, -0.086, -0.071, 0.52, -0.37], [1.9, -0.17, -0.12, 0.34, 0.86]],
  chop: 0.112,
  near: {
    metres: [24, 110], waves: [1, 1.85, 2.35, 2.5], felt: [0.3, 1, 1, 0.6], least: 0.72, rough: 1.3, lean: 0.13, reach: 1.4, lift: 0.04, hidden: 0.05, sky: { colour: [0.22, 0.45, 0.62], press: 1.8, share: 0.78 },
    height: 0.115, body: { trough: 0.48, crest: 1.66, from: [-1.1, 1.3], sunny: 1.3, above: [0.26, 0.66], least: 0.3 }, thin: { from: [0.5, 2.4], faces: [0.02, 0.4], colour: [0.012, 0.1, 0.096], shade: 0.6, against: 1.6, sharp: 3 },
  },
  gust: { metres: [260, 96], pace: [0.004, 0.011], mip: 3, level: [0.41, 0.6], force: { night: [0.58, 1.2], day: [0.3, 1.14] }, body: { night: [1.06, 0.9], day: [1.2, 0.84] }, sky: [1.12, 0.92] },
  weather: { drift: 0.6, wide: [12, 60], mean: 0.55, far: 0.45, stir: 0.3, lee: [0.476, 0.952], swell: 0.6, bend: 1.6 },
  coast: {
    shelf: [6, 62], sand: [3, 20], ragged: [9, 5, 4], weed: { from: [0.1, 0.8], broad: 0.6, bare: 0.6, share: 0.75 }, blend: [-1, 1.2],
    colours: { sea: [0.006, 0.047, 0.056], blue: [0.0045, 0.036, 0.062], green: [0.012, 0.08, 0.085], sand: [0.048, 0.138, 0.13], weed: [0.008, 0.045, 0.045] },
  },
  lee: { metres: [3, 80], force: { night: 0.84, day: 0.4 }, swell: 0.2 },
  calm: { coarse: 1.6, unseen: { perMetre: 28.6, share: 0.109 }, smear: [0.02, 0.5], tint: [0.7, 0.73, 0.74], open: 1.8, glare: { from: 0.46, press: 0.9 } },
  reach: { least: 0.9, slack: 1.25, ahead: 3, heading: [0.2, 1.7], hull: [6, 13], tall: [1.8, 5], wall: [8, 17] },
  shade: { gone: [2.5, 9], heights: [0.6, 1.7], soft: [-0.6, 0.9], steep: 0.24, body: 0.46, contact: [-0.3, 1.5], dark: 0.5 },
  line: { from: 0.06, wide: 0.42, lace: [1.7, 0.83], tears: [0.4, 0.62], gain: { night: 0.74, day: 0.14 } },
  glow: { day: 0.82, dark: 1.7 },
  reachMetres: 170,
  farShore: 260,
  least: 0.004,
  margin: 0.75,
  smear: [0.016, 0.044],
  mips: [1.1, 2.6],
  brightest: { day: 1.6, night: 14 },
  sharp: 8,
  swell: [[47, 0.6, 0.62, 1], [29, 1.25, 0.83, 0.7], [17.5, 0.1, 1.1, 0.46]],
  swellSlope: 0.07,
  path: { near: 0.0016, far: 0.021, over: [0.15, 2.6], gain: 0.3, most: 5, glitter: [0.5, 0.95], streaks: { metres: [83, 23], level: [0.4, 0.62], low: 0.16, high: 1.5 }, calm: [0.5, 4] },
  surf: { deep: 0.8, metres: [7.5, 3.1], ragged: 1, wash: 0.8, gain: 0.45, even: [0.5, 2.4], mean: 0.4 },
  sand: { deep: 1.2, colour: [0.1, 0.1, 0.075], share: 0.5 },
} as const;

export interface WaterMood {
  readonly deep: readonly [number, number, number];
  readonly shallow: readonly [number, number, number];
  readonly foam: readonly [number, number, number];
  readonly sun: readonly [number, number, number];
  readonly coastal: number;
  readonly clear: number;
}

export const WATER_MOODS = {
  day: { deep: [0.005, 0.043, 0.058], shallow: [0.014, 0.084, 0.084], foam: [0.78, 0.76, 0.7], sun: [3.2, 2.36, 1.44], coastal: 1, clear: 0.34 },
  dusk: { deep: [0.018, 0.034, 0.046], shallow: [0.06, 0.09, 0.09], foam: [0.42, 0.33, 0.27], sun: [3.4, 1.9, 0.9], coastal: 0, clear: 0.32 },
  night: { deep: [0.0022, 0.005, 0.0095], shallow: [0.004, 0.009, 0.013], foam: [0.035, 0.042, 0.052], sun: [0.05, 0.06, 0.08], coastal: 0, clear: 0.32 },
} as const satisfies Record<string, WaterMood>;

export interface WaveTile {
  readonly slopes: Float32Array;
  readonly heights: Float32Array;
}

const wrapped = (field: Float32Array, size: number, x: number, z: number): number => {
  const column = Math.floor(x), row = Math.floor(z), across = x - column, along = z - row, m = size - 1, at = (r: number, c: number): number => field[(r & m) * size + (c & m)] ?? 0;
  return lerp(lerp(at(row, column), at(row, column + 1), across), lerp(at(row + 1, column), at(row + 1, column + 1), across), along);
};

export function waveTile(size: number): WaveTile {
  const random = seededRandom(909), cells = size * size, high = new Float32Array(cells), pullX = new Float32Array(cells), pullZ = new Float32Array(cells), cosines = new Float32Array(size), sines = new Float32Array(size), step = Math.PI * 2 / size;
  let sum = 0;
  for (let wave = 0; wave < WATER.waveCount; wave++) {
    const spin = WATER.windAngle + (random() + random() + random() - 1.5) * WATER.windSpread, reach = 1.5 + WATER.waveReach * random() ** 2;
    const kx = Math.round(Math.cos(spin) * reach), kz = Math.round(Math.sin(spin) * reach), k = Math.hypot(kx, kz);
    if (k < 1) continue;
    const tall = k ** (1 - WATER.waveFalloff) / k, phase = random() * Math.PI * 2;
    sum += (tall * k) ** 2 / 2;
    for (let column = 0; column < size; column++) {
      cosines[column] = Math.cos(kx * column * step + phase) * tall;
      sines[column] = Math.sin(kx * column * step + phase) * tall;
    }
    for (let row = 0; row < size; row++) {
      const c = Math.cos(kz * row * step), s = Math.sin(kz * row * step);
      for (let column = 0; column < size; column++) {
        const i = row * size + column, cosine = (cosines[column] ?? 0) * c - (sines[column] ?? 0) * s;
        high[i] = (high[i] ?? 0) + (sines[column] ?? 0) * c + (cosines[column] ?? 0) * s;
        pullX[i] = (pullX[i] ?? 0) + cosine * kx / k;
        pullZ[i] = (pullZ[i] ?? 0) + cosine * kz / k;
      }
    }
  }
  const { share, passes } = WATER.peaked, even = 1 / Math.sqrt(sum), pull = share * even / step, heights = new Float32Array(cells), slopes = new Float32Array(cells * 2);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    let x = column, z = row;
    for (let pass = 0; pass < passes; pass++) [x, z] = [column - pull * wrapped(pullX, size, x, z), row - pull * wrapped(pullZ, size, x, z)];
    heights[row * size + column] = wrapped(high, size, x, z) * even;
  }
  let steep = 0;
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const i = row * size + column, m = size - 1, at = (r: number, c: number): number => heights[(r & m) * size + (c & m)] ?? 0, x = (at(row, column + 1) - at(row, column - 1)) / (2 * step), z = (at(row + 1, column) - at(row - 1, column)) / (2 * step);
    slopes[i * 2] = x;
    slopes[i * 2 + 1] = z;
    steep += x * x + z * z;
  }
  const scale = 1 / Math.sqrt(steep / cells);
  return { slopes: slopes.map((slope) => slope * scale), heights: heights.map((height) => height * scale) };
}

export function wavePixels(size: number): Uint8Array<ArrayBuffer> {
  const { slopes, heights } = waveTile(size), pixels = new Uint8Array(size * size * 4), byte = (value: number, range: number): number => Math.round(clamp(value / range * 0.5 + 0.5, 0, 1) * 255);
  for (let i = 0; i < size * size; i++) pixels.set([byte(slopes[i * 2] ?? 0, WATER.slopeRange), byte(slopes[i * 2 + 1] ?? 0, WATER.slopeRange), byte(heights[i] ?? 0, WATER.heightRange), 255], i * 4);
  return pixels;
}

function waveTexture(): THREE.DataTexture {
  const size = WATER.waveTexture, texture = new THREE.DataTexture(wavePixels(size), size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = WATER.sharp;
  texture.needsUpdate = true;
  return texture;
}

export function bedDepth(at: { readonly station: number; readonly lateral: number }, x: number, z: number): number {
  let ground = groundAt(at, x, z);
  if (at.lateral < 0 && !inHeadland(at.station)) {
    const laterals = WATER.shoreLaterals, rises = WATER.shoreRise;
    ground = LAND.seabed;
    for (let k = 0; k < laterals.length - 1; k++) {
      const near = laterals[k] ?? 0, far = laterals[k + 1] ?? 0;
      if (at.lateral <= near && at.lateral > far) ground = lerp(rises[k] ?? 0, rises[k + 1] ?? 0, (near - at.lateral) / (near - far));
    }
    if (at.lateral > (laterals[0] ?? 0)) ground = 0;
    ground = lerp(ground, LAND.seabed, overWater(at.station));
  }
  return LAND.seaLevel - ground;
}

export function plannedShore(track: Track, real: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = WATER.shoreTexture, pixels = new Uint8Array(size * size), locate = coarseLocator(track);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const x = ((column + 0.5) / size * 2 - 1) * WATER.shoreHalf, z = ((row + 0.5) / size * 2 - 1) * WATER.shoreHalf;
    const at = locate(x, z), depth = Math.round(clamp(bedDepth(at, x, z) / WATER.shoreDepth, 0, 1) * 255);
    pixels[row * size + column] = at.lateral > 0 ? Math.max(depth, real[row * size + column] ?? 0) : depth;
  }
  return pixels;
}

export function depthAt(shore: Uint8Array, x: number, z: number): number {
  const size = WATER.shoreTexture, cell = (value: number): number => clamp(Math.floor((value / (WATER.shoreHalf * 2) + 0.5) * size), 0, size - 1);
  return (shore[cell(z) * size + cell(x)] ?? 0) / 255 * WATER.shoreDepth;
}

export function shoreMaps(planned: Uint8Array, real: Uint8Array): Uint8Array<ArrayBuffer> {
  if (planned.length !== real.length) throw new Error('The two shore maps have different sizes');
  const size = Math.round(Math.sqrt(real.length)), away = offShore(real, size, WATER.shoreHalf * 2 / size), all = new Uint8Array(planned.length * 4);
  planned.forEach((depth, i) => all.set([depth, real[i] ?? 0, away[i] ?? 0, 255], i * 4));
  return all;
}

function shoreTexture(track: Track, real: Uint8Array): THREE.DataTexture {
  const size = WATER.shoreTexture, texture = new THREE.DataTexture(shoreMaps(plannedShore(track, real), real), size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function weatherTexture(): THREE.DataTexture {
  const texture = new THREE.DataTexture(seaWeather(WATER.windAngle), SEA_WEATHER.size, SEA_WEATHER.size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = WATER.sharp;
  texture.needsUpdate = true;
  return texture;
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const tint = (colour: readonly number[]): string => `vec3(${colour.map(glsl).join(', ')})`;

function hullTexture(track: Track, shore: Uint8Array): { readonly texture: THREE.DataTexture; readonly at: THREE.Vector3 } {
  const { pixels, at } = hullMap(planFleet(track, shore)), texture = new THREE.DataTexture(pixels, HULL_MAP.size, HULL_MAP.size, THREE.RedFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, at: new THREE.Vector3(...at) };
}

export function quayBlock(track: Track): { readonly at: readonly [number, number, number, number]; readonly way: readonly [number, number] } {
  const { place } = harbourPlace(track), { lateral: [from, to], quay: { back, deep } } = HARBOUR, [x, z] = place((from + to) / 2 - 1, back), [ax, az] = place(0, 0), [bx, bz] = place(1, 0);
  return { at: [x, z, (to - from) / 2 + 3, deep / 2], way: [bx - ax, bz - az] };
}

const VERTEX = `#include <common>
#include <fog_pars_vertex>
varying vec3 vPlace;
void main(){
  vec4 place = modelMatrix * vec4(position, 1.0);
  vPlace = place.xyz;
  vec4 mvPosition = viewMatrix * place;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

export const FRAGMENT = `#include <common>
#include <fog_pars_fragment>
uniform sampler2D tWaves; uniform sampler2D tShore; uniform sampler2D tMirror; uniform mat4 uMirror; uniform float uMirrorLevel; uniform float uTime;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uSunColour; uniform vec3 uSunWay; uniform float uMirrorOn; uniform vec3 uSkyLow; uniform float uCoastal; uniform float uClear; uniform float uDusk; uniform float uTurn; uniform float uShade; uniform vec3 uDayWay;
uniform sampler2D tWeather; uniform sampler2D tHulls; uniform vec3 uHullsAt; uniform float uHullInset; uniform float uHullReach; uniform vec4 uQuayAt; uniform vec2 uQuayWay;
${PROBE_PARS}
varying vec3 vPlace;
const vec2 WIND = vec2(${glsl(Math.cos(WATER.windAngle))}, ${glsl(Math.sin(WATER.windAngle))});
float hullAway(vec2 p){
  return textureLod(tHulls, (p - uHullsAt.xy) / (2.0 * uHullsAt.z) + 0.5, 0.0).r * (uHullReach + uHullInset) - uHullInset;
}
vec2 onQuay(vec2 p){ return vec2(dot(p, uQuayWay), dot(p, vec2(-uQuayWay.y, uQuayWay.x))); }
float quayAway(vec2 p){ return length(max(abs(onQuay(p - uQuayAt.xy)) - uQuayAt.zw, 0.0)); }
float quayMeets(vec2 p, vec2 way){
  vec2 from = onQuay(p - uQuayAt.xy), go = onQuay(way);
  go = mix(go, vec2(0.0001), step(abs(go), vec2(0.0001)));
  vec2 one = (-uQuayAt.zw - from) / go, two = (uQuayAt.zw - from) / go, near = min(one, two), far = max(one, two);
  float enters = max(near.x, near.y), leaves = min(far.x, far.y);
  return enters > 0.0 && leaves > enters ? enters : ${glsl(WATER.size)};
}
float gustAt(vec2 p, float footprint){
  float mip = max(${glsl(WATER.gust.mip)}, log2(max(footprint, 0.001) * ${glsl(WATER.waveTexture / WATER.gust.metres[1])}));
  vec2 q = vec2(dot(p, WIND), dot(p, vec2(-WIND.y, WIND.x))) / vec2(${WATER.gust.metres.map(glsl).join(', ')}) - uTime * vec2(${glsl(WATER.gust.pace[0])}, 0.0);
  float blown = textureLod(tWaves, q, mip).x * 0.6 + textureLod(tWaves, q.yx * 0.43 + uTime * vec2(0.0, ${glsl(WATER.gust.pace[1])}), mip).y * 0.4;
  return smoothstep(${WATER.gust.level.map(glsl).join(', ')}, blown);
}
${WATER.layers.map(([metres, driftX, driftZ, , turn], i) => `vec2 layer${i}(vec2 p){ return vec2(${glsl(Math.cos(turn))} * p.x - ${glsl(Math.sin(turn))} * p.y, ${glsl(Math.sin(turn))} * p.x + ${glsl(Math.cos(turn))} * p.y) / ${glsl(metres)} + uTime * vec2(${glsl(driftX)}, ${glsl(driftZ)}); }`).join('\n')}
vec3 wavesAt(vec2 p, vec2 bend, float footprint, float close){
  vec3 sum = vec3(0.0);
${WATER.layers.map(([metres, , , weight, turn], i) => `  { vec3 wave = (texture2D(tWaves, layer${i}(${metres > 10 ? 'p + bend' : 'p'})).xyz * 2.0 - 1.0) * vec3(vec2(${glsl(WATER.slopeRange)}), ${glsl(WATER.heightRange * metres / (Math.PI * 2) * (WATER.near.felt[i] ?? 1))}) * mix(1.0, ${glsl(WATER.near.waves[i] ?? 1)}, close) * ${glsl(weight)};
    sum += vec3(wave.x * ${glsl(Math.cos(turn))} + wave.y * ${glsl(Math.sin(turn))}, -wave.x * ${glsl(Math.sin(turn))} + wave.y * ${glsl(Math.cos(turn))}, wave.z) * (1.0 - smoothstep(${glsl(metres * 0.03)}, ${glsl(metres * 0.4)}, footprint)); }`).join('\n')}
  return sum * ${glsl(WATER.chop)};
}
float heaveAt(vec2 p, float footprint){
  return (${WATER.layers.slice(0, 2).map(([metres, , , weight], i) => `(textureLod(tWaves, layer${i}(p), max(log2(max(footprint, 0.0001) * ${glsl(WATER.waveTexture / metres)}), 0.0)).z * 2.0 - 1.0) * ${glsl(WATER.heightRange * metres / (Math.PI * 2) * weight * WATER.chop * (WATER.near.waves[i] ?? 1))}`).join(' + ')});
}
vec2 swellAt(vec2 p, float footprint){
  vec2 slope = vec2(0.0);
${WATER.swell.map(([metres, spin, pace, weight]) => `  { vec2 way = vec2(${glsl(Math.cos(spin))}, ${glsl(Math.sin(spin))}); slope += way * cos(dot(p, way) * ${glsl(Math.PI * 2 / metres)} - uTime * ${glsl(pace)} + sin(dot(p, way.yx) * ${glsl(2.1 / metres)}) * 1.7) * ${glsl(weight)} * (1.0 - smoothstep(${glsl(metres * 0.12)}, ${glsl(metres * 0.6)}, footprint)); }`).join('\n')}
  return slope * ${glsl(WATER.swellSlope)};
}
vec3 mirrored(vec3 way, float reach, float least, float mip){
  vec4 seen = uMirror * vec4(vPlace + vec3(way.x, max(way.y, least), way.z) * reach, 1.0);
  vec2 at = seen.xy / max(seen.w, 0.0001) - vec2(0.0, exp2(mip) * ${glsl(WATER.margin)} / float(textureSize(tMirror, 0).y));
  return min(textureLod(tMirror, clamp(at, vec2(0.004), vec2(0.996)), mip).rgb, vec3(mix(${glsl(WATER.brightest.night)}, ${glsl(WATER.brightest.day)}, uCoastal)));
}
void main(){
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye);
  vec3 view = toEye / away;
  vec2 stepX = dFdx(vPlace.xz), stepY = dFdy(vPlace.xz);
  float footprint = max(length(stepX), length(stepY)), grain = max(min(length(stepX), length(stepY)), footprint / ${glsl(WATER.sharp)});
  float hull = hullAway(vPlace.xz), quay = quayAway(vPlace.xz), open = smoothstep(${WATER.lee.metres.map(glsl).join(', ')}, quay), gust = gustAt(vPlace.xz, footprint), seen = 1.0 - smoothstep(${WATER.shade.gone.map(glsl).join(', ')}, footprint);
  vec4 bed = (texture2D(tWeather, vPlace.xz / ${glsl(SEA_WEATHER.metres)}) - 0.5) * ${glsl(SEA_WEATHER.held)};
  float breeze = clamp(texture2D(tWeather, (vPlace.xz - WIND * uTime * ${glsl(WATER.weather.drift)}) / ${glsl(SEA_WEATHER.metres)}).r + (gust - 0.5) * ${glsl(WATER.weather.stir)}, 0.0, 1.0);
  breeze = mix(${glsl(WATER.weather.mean)}, breeze, mix(1.0, ${glsl(WATER.weather.far)}, smoothstep(${WATER.weather.wide.map(glsl).join(', ')}, footprint)));
  gust = mix(gust, mix(mix(${WATER.weather.lee.map(glsl).join(', ')}, gust), breeze, open), uCoastal);
  vec2 blows = mix(vec2(${WATER.gust.force.night.map(glsl).join(', ')}), vec2(${WATER.gust.force.day.map(glsl).join(', ')}), uCoastal);
  float force = mix(blows.x, blows.y, gust) * mix(mix(${glsl(WATER.lee.force.night)}, ${glsl(WATER.lee.force.day)}, uCoastal), 1.0, open);
  float close = (1.0 - smoothstep(${WATER.near.metres.map(glsl).join(', ')}, away)) * uCoastal;
  force = mix(force, max(force, ${glsl(WATER.near.least)} * mix(${glsl(WATER.lee.force.day)}, 1.0, open)), close);
  vec2 bend = bed.ba * ${glsl(WATER.weather.bend)} * uCoastal, spot = vPlace.xz;
#ifdef LEANS
  if (close > 0.0) spot += clamp(view.xz / max(view.y, ${glsl(WATER.near.lean)}) * heaveAt(spot + bend, grain) * force, -${glsl(WATER.near.reach)}, ${glsl(WATER.near.reach)}) * close;
#endif
  vec3 waves = wavesAt(spot, bend, mix(grain, max(grain, footprint * ${glsl(WATER.calm.coarse)}), uCoastal), close) * force;
  vec2 slope = waves.xy;
  if (uCoastal > 0.0) slope += swellAt(vPlace.xz, footprint) * uCoastal * mix(${glsl(WATER.lee.swell)}, 1.0, open) * mix(${glsl(WATER.weather.swell)}, 1.0, gust);
  float sunSeen = mix(1.0, probeSun(vPlace, uDusk), uProbed);
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  normal = normalize(normal + view * max(${glsl(WATER.near.hidden)} - dot(normal, view), 0.0) * 2.0 * close);
  float unseen = clamp(log2(max(footprint, 0.001) * ${glsl(WATER.calm.unseen.perMetre)}) * ${glsl(WATER.calm.unseen.share)}, 0.0, 1.0), rough = ${glsl(WATER.chop)} * force * mix(1.0, ${glsl(WATER.near.rough)}, close) * mix(1.0, sqrt(unseen), uCoastal);
  float facing = clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - facing, 0.0), 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(max(rough, 0.0), 1.5));
  vec3 way = reflect(-view, normal);
  way.y = abs(way.y) + 0.01 + ${glsl(WATER.near.lift)} * close;
  vec2 goes = normalize(way.xz + vec2(0.0001));
  float meets = quayMeets(vPlace.xz, goes), nearHull = 1.0 - smoothstep(${WATER.reach.hull.map(glsl).join(', ')}, hull);
  float reach = mix(min(meets + ${glsl(WATER.reach.least)}, ${glsl(WATER.reachMetres)}), ${glsl(WATER.reachMetres)}, smoothstep(${WATER.reach.wall.map(glsl).join(', ')}, way.y * meets));
  if (nearHull > 0.0) {
    float beside = max(hull, 0.0) * ${glsl(WATER.reach.slack)} + ${glsl(WATER.reach.least)}, toHull = smoothstep(${WATER.reach.heading.map(glsl).join(', ')}, hull - hullAway(vPlace.xz + goes * ${glsl(WATER.reach.ahead)}));
    reach = mix(reach, min(beside, reach), nearHull * toHull * (1.0 - smoothstep(${WATER.reach.tall.map(glsl).join(', ')}, way.y * beside)));
  }
  float least = max((cameraPosition.y - vPlace.y) * ((away + reach) / max(away, ${glsl(WATER.farShore)}) - 1.0) / reach, 0.0) + ${glsl(WATER.least)};
  float far = smoothstep(20.0, 420.0, away);
  float smear = mix(mix(${WATER.smear.map(glsl).join(', ')}, far), (${glsl(WATER.calm.smear[0])} + ${glsl(WATER.calm.smear[1])} * rough) * mix(1.0, ${glsl(WATER.calm.open)}, open), uCoastal), mip = max(0.0, mix(${WATER.mips.map(glsl).join(', ')}, far) + uMirrorLevel);
  vec3 sky = mirrored(way, reach, least, mip) * 0.34;
  sky += (mirrored(way + vec3(0.0, smear, 0.0), reach, least, mip) + mirrored(way - vec3(0.0, smear, 0.0) * 0.7, reach, least, mip)) * 0.21;
  sky += (mirrored(way + vec3(0.0, smear * 2.6, 0.0), reach, least, mip + 0.8) + mirrored(way + vec3(0.0, smear * 4.6, 0.0), reach, least, mip + 1.2)) * 0.12;
  sky = mix(uSkyLow, sky, uMirrorOn) * mix(1.0, mix(${WATER.gust.sky.map(glsl).join(', ')}, gust), uCoastal) * mix(vec3(1.0), vec3(${WATER.calm.tint.map(glsl).join(', ')}), uCoastal);
  sky /= 1.0 + max(dot(sky, vec3(0.2126, 0.7152, 0.0722)) - ${glsl(WATER.calm.glare.from)}, 0.0) * ${glsl(WATER.calm.glare.press)} * uCoastal * open;
  float glare = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  sky = mix(sky, ${tint(WATER.near.sky.colour)} * glare / (1.0 + glare * ${glsl(WATER.near.sky.press)}), close * ${glsl(WATER.near.sky.share)});
  vec2 sunStep = uSunWay.xz / max(uSunWay.y, ${glsl(WATER.shade.steep)});
  float shaded = seen - seen * (${WATER.shade.heights.map((metres) => `smoothstep(${WATER.shade.soft.map(glsl).join(', ')}, hullAway(vPlace.xz + sunStep * ${glsl(metres)}))`).join(' + ')}) * ${glsl(1 / WATER.shade.heights.length)};
  vec2 shoreAt = vPlace.xz / ${glsl(WATER.shoreHalf * 2)} + 0.5;
  float inside = step(0.0, shoreAt.x) * step(shoreAt.x, 1.0) * step(0.0, shoreAt.y) * step(shoreAt.y, 1.0);
  vec3 shores = texture2D(tShore, shoreAt).rgb;
  float depth = mix(1.0, mix(shores.r, shores.g, uCoastal), inside) * ${glsl(WATER.shoreDepth)};
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-max(depth, 0.0) * uClear));
  body = mix(body, ${`vec3(${WATER.sand.colour.map(glsl).join(', ')})`}, uCoastal * (1.0 - smoothstep(0.0, ${glsl(WATER.sand.deep)}, depth)) * ${glsl(WATER.sand.share)});
  float off = mix(1.0, shores.b, inside) * ${glsl(SEA_WEATHER.shore)} + bed.g * ${glsl(WATER.coast.ragged[2])}, near = 1.0 - smoothstep(${WATER.coast.shelf.map(glsl).join(', ')}, off + bed.b * ${glsl(WATER.coast.ragged[0])}), sand = 1.0 - smoothstep(${WATER.coast.sand.map(glsl).join(', ')}, off + bed.b * ${glsl(WATER.coast.ragged[1])});
  float weed = smoothstep(${WATER.coast.weed.from.map(glsl).join(', ')}, bed.g + bed.b * ${glsl(WATER.coast.weed.broad)}) * near * (1.0 - sand * ${glsl(WATER.coast.weed.bare)}) * ${glsl(WATER.coast.weed.share)};
  vec3 coast = mix(mix(${tint(WATER.coast.colours.sea)}, ${tint(WATER.coast.colours.blue)}, smoothstep(${WATER.coast.blend.map(glsl).join(', ')}, bed.b)), ${tint(WATER.coast.colours.green)}, near);
  body = mix(body, mix(mix(coast, ${tint(WATER.coast.colours.sand)}, sand), ${tint(WATER.coast.colours.weed)}, weed), uCoastal * open);
  body *= (0.86 + 0.95 * clamp(dot(slope, WIND) * 1.5, -0.4, 0.6)) * mix(mix(${WATER.gust.body.night.map(glsl).join(', ')}, gust), mix(${WATER.gust.body.day.map(glsl).join(', ')}, gust), uCoastal);
  body *= (1.0 - ${glsl(WATER.shade.body)} * shaded * sunSeen) * mix(1.0, mix(${glsl(WATER.shade.dark)}, 1.0, smoothstep(${WATER.shade.contact.map(glsl).join(', ')}, min(hull, quay))), seen);
  if (close > 0.0) {
    float high = waves.z / ${glsl(WATER.near.height)}, faces = dot(view.xz, -slope), shows = close * mix(1.0, ${glsl(WATER.near.body.least)}, smoothstep(${WATER.near.body.above.map(glsl).join(', ')}, view.y));
    body *= mix(1.0, mix(${glsl(WATER.near.body.trough)}, ${glsl(WATER.near.body.crest)}, smoothstep(${WATER.near.body.from.map(glsl).join(', ')}, high)) * (1.0 + ${glsl(WATER.near.body.sunny)} * clamp(-dot(slope, uSunWay.xz), -0.4, 0.6) * sunSeen), shows);
    body += ${tint(WATER.near.thin.colour)} * smoothstep(${WATER.near.thin.from.map(glsl).join(', ')}, high) * smoothstep(${WATER.near.thin.faces.map(glsl).join(', ')}, faces) * (${glsl(WATER.near.thin.shade)} + ${glsl(WATER.near.thin.against)} * pow(max(dot(-view, uSunWay), 0.0), ${glsl(WATER.near.thin.sharp)}) * sunSeen) * shows;
  }
  vec3 half3 = normalize(view + uSunWay);
  float glint = pow(max(dot(normal, half3), 0.0), 420.0) * 26.0 + pow(max(dot(normal, half3), 0.0), 70.0) * 0.55;
  float sunPart = min(glint, 9.0) * (0.02 + fresnel);
  if (uCoastal > 0.0) {
    float spread = mix(${glsl(WATER.path.near)}, ${glsl(WATER.path.far)}, smoothstep(${WATER.path.over.map(glsl).join(', ')}, footprint));
    vec2 lean = -half3.xz / max(half3.y, 0.05) - slope;
    float path = exp(-dot(lean, lean) / (2.0 * spread)) / (6.2831853 * spread);
    float sparkle = texture2D(tWaves, vPlace.xz / 2.7 + uTime * vec2(0.11, -0.07)).x + texture2D(tWaves, vPlace.zx / 4.3 - uTime * vec2(0.06, 0.09)).y;
    float streak = texture2D(tWaves, vPlace.xz / ${glsl(WATER.path.streaks.metres[0])} + uTime * 0.006).x * 0.5 + texture2D(tWaves, vPlace.zx / ${glsl(WATER.path.streaks.metres[1])} - uTime * 0.013).y * 0.5;
    path *= mix(smoothstep(${WATER.path.glitter.map(glsl).join(', ')}, sparkle) * 1.7, mix(${glsl(WATER.path.streaks.low)}, ${glsl(WATER.path.streaks.high)}, smoothstep(${WATER.path.streaks.level.map(glsl).join(', ')}, streak)), smoothstep(${WATER.path.calm.map(glsl).join(', ')}, footprint));
    sunPart += min(path * ${glsl(WATER.path.gain)}, ${glsl(WATER.path.most)}) * (0.03 + fresnel) * uCoastal;
  }
  vec3 sunLight = uSunColour * sunSeen * (1.0 - shaded) * sunPart;
  float sunCap = mix(${glsl(WATER.glow.dark)}, ${glsl(WATER.glow.day)}, uCoastal);
  vec3 colour = body * (1.0 - fresnel) + sky * fresnel + sunLight * sunCap / (sunCap + max(sunLight.r, max(sunLight.g, sunLight.b)));
  if (uCoastal < 1.0) {
    vec2 ripple = texture2D(tWaves, vPlace.xz / 7.3 + uTime * 0.03).xy + texture2D(tWaves, vPlace.zx / 3.1 - uTime * 0.05).xy;
    float lap = depth - 0.75 - 0.5 * sin(uTime * 0.8 + (vPlace.x + vPlace.z) * 0.11) + (ripple.x + ripple.y - 2.0) * 1.7;
    float foam = (1.0 - smoothstep(0.0, 1.5, lap)) * smoothstep(0.62, 1.2, ripple.x + ripple.y * 0.4) * (1.0 - smoothstep(0.5, 3.0, footprint) * 0.5);
    colour = mix(colour, uFoam, clamp(foam, 0.0, 1.0) * 0.8 * (1.0 - uCoastal));
  }
  if (uCoastal > 0.0) {
    float froth = texture2D(tWaves, vPlace.xz / ${glsl(WATER.surf.metres[0])} + uTime * 0.02).x * 0.6 + texture2D(tWaves, vPlace.zx / ${glsl(WATER.surf.metres[1])} - uTime * 0.035).y * 0.55;
    float wash = (1.0 - smoothstep(0.05, 0.62, depth / ${glsl(WATER.surf.deep)} + (froth - 0.57) * ${glsl(WATER.surf.ragged)})) * ${glsl(WATER.surf.wash)};
    float surf = wash * mix(smoothstep(0.36, 0.66, froth + wash * 0.3), ${glsl(WATER.surf.mean)}, smoothstep(${WATER.surf.even.map(glsl).join(', ')}, footprint));
    colour = mix(colour, uFoam, surf * ${glsl(WATER.surf.gain)} * uCoastal);
  }
  float edge = max(min(hull, quay), 0.0), lace = texture2D(tWaves, vPlace.xz / ${glsl(WATER.line.lace[0])} + uTime * 0.03).x * 0.55 + texture2D(tWaves, vPlace.zx / ${glsl(WATER.line.lace[1])} - uTime * 0.04).y * 0.45;
  float line = (1.0 - smoothstep(${glsl(WATER.line.from)}, ${glsl(WATER.line.wide)} * (0.6 + lace) + footprint, edge)) * ${glsl(WATER.line.wide)} / (${glsl(WATER.line.wide)} + footprint);
  colour = mix(colour, uFoam * (1.0 - 0.4 * shaded), line * mix(smoothstep(${WATER.line.tears.map(glsl).join(', ')}, lace), 0.5, smoothstep(0.2, 0.9, footprint)) * mix(${glsl(WATER.line.gain.night)}, ${glsl(WATER.line.gain.day)}, uCoastal));
  gl_FragColor = vec4(colour, 1.0);
  #include <fog_fragment>
  #ifdef USE_FOG
  if (uTurn < 1.0) {
    vec3 nightAir = gl_FragColor.rgb;
    gl_FragColor.rgb = colour;
    ${hazeAt('vPlace')}
    gl_FragColor.rgb = mix(gl_FragColor.rgb, nightAir, uTurn);
  }
  #endif
}`;

export interface WaterView {
  readonly mesh: THREE.Mesh;
  update(night: number, dusk: number, sunWay: THREE.Vector3): void;
}

export const waterDefines = (on: Device = ownDevice()): Record<string, string> => (holdsLess(on) ? {} : { LEANS: '' });

export function buildWater(track: Track, mirror: PlanarReflection, shared: MirageUniforms, shore: Uint8Array): WaterView {
  const colour = (): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color() }), hulls = hullTexture(track, shore), block = quayBlock(track);
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    tWaves: { value: waveTexture() }, tShore: { value: shoreTexture(track, shore) }, tMirror: { value: mirror.target.texture }, uMirror: { value: mirror.textureMatrix }, uMirrorLevel: mirror.level, uTime: shared.uTime, uDusk: shared.uDusk, uTurn: shared.uTurn, uShade: shared.uShade, uDayWay: shared.uDayWay, tProbe: shared.tProbe, uProbed: shared.uProbed, uProbeTint: shared.uProbeTint,
    uDeep: colour(), uShallow: colour(), uFoam: colour(), uSunColour: colour(), uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uMirrorOn: { value: 1 }, uSkyLow: colour(), uCoastal: { value: 1 }, uClear: { value: 0 },
    tWeather: { value: weatherTexture() }, tHulls: { value: hulls.texture }, uHullsAt: { value: hulls.at }, uHullInset: { value: HULL_MAP.inset }, uHullReach: { value: HULL_MAP.reach }, uQuayAt: { value: new THREE.Vector4(...block.at) }, uQuayWay: { value: new THREE.Vector2(...block.way) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, defines: waterDefines(), vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true });
  drawnOutside(material);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WATER.size, WATER.size, 24, 24).rotateX(-Math.PI / 2), material);
  mesh.name = 'Mirage bay';
  mesh.renderOrder = DRAW_ORDER.sea;
  mesh.position.y = LAND.seaLevel;
  mesh.layers.set(UNREFLECTED_LAYER);
  const { day, dusk: sunset, night: dark } = WATER_MOODS;
  return {
    mesh,
    update(night, dusk, sunWay) {
      const turned = smoothstep(0.2, 0.8, night);
      const blend = (into: THREE.Color, pick: (mood: WaterMood) => readonly [number, number, number]): void => {
        const a = pick(day), b = pick(sunset), c = pick(dark);
        into.setRGB(lerp(lerp(a[0], b[0], dusk), c[0], turned), lerp(lerp(a[1], b[1], dusk), c[1], turned), lerp(lerp(a[2], b[2], dusk), c[2], turned));
      };
      blend(uniforms.uDeep.value, (mood) => mood.deep);
      blend(uniforms.uShallow.value, (mood) => mood.shallow);
      blend(uniforms.uFoam.value, (mood) => mood.foam);
      blend(uniforms.uSunColour.value, (mood) => mood.sun);
      uniforms.uSunColour.value.multiplyScalar(handOver(night));
      uniforms.uCoastal.value = lerp(lerp(day.coastal, sunset.coastal, dusk), dark.coastal, turned);
      uniforms.uClear.value = lerp(lerp(day.clear, sunset.clear, dusk), dark.clear, turned);
      uniforms.uSkyLow.value.copy(uniforms.uFoam.value);
      uniforms.uSunWay.value.copy(sunWay);
      mirror.enabled = true;
      mirror.height = LAND.seaLevel;
    },
  };
}
