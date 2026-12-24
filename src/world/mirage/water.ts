import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_DRAWN, type PlanarReflection } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { DRAW_ORDER } from './draw-order.ts';
import type { MirageUniforms } from './finish.ts';
import { coarseLocator, groundAt, inHeadland, LAND, overWater } from './ground-plan.ts';
import { PROBE_PARS } from './probes.ts';
import { handOver } from './sky.ts';

export const WATER = {
  size: 3000,
  waveTexture: 256,
  waveCount: 54,
  waveReach: 26,
  waveFalloff: 1.35,
  windAngle: 0.7,
  slopeRange: 3.2,
  shoreTexture: 288,
  shoreHalf: 620,
  shoreDepth: 16,
  shoreLaterals: [-12.7, -14.5, -17, -21, -28, -33],
  shoreRise: [0, -3.6, -6.4, -9.5, -20, LAND.seabed],
  layers: [[61, 0.021, 0.009, 0.62], [19.7, -0.034, 0.041, 0.72], [6.1, 0.083, -0.067, 0.5], [1.9, -0.17, 0.12, 0.34]],
  chop: 0.105,
  reachMetres: 170,
  farShore: 260,
  least: 0.004,
  margin: 0.75,
  smear: [0.016, 0.044],
  mips: [1.1, 2.6],
  brightest: { day: 1.6, night: 14 },
  sharp: 8,
  swell: [[47, 0.6, 0.62, 1], [29, 1.25, 0.83, 0.7], [17.5, 0.1, 1.1, 0.46]],
  swellSlope: 0.085,
  path: { near: 0.0016, far: 0.021, over: [0.15, 2.6], gain: 0.3, most: 5, glitter: [0.5, 0.95], streaks: { metres: [83, 23], level: [0.4, 0.62], low: 0.16, high: 1.5 }, calm: [0.5, 4] },
  surf: { deep: 2.6, metres: [7.5, 3.1], pace: 0.42, bands: 1.9, width: 0.3, wash: 0.85, gain: 0.94 },
  sand: { deep: 1.5, colour: [0.21, 0.2, 0.13] },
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
  day: { deep: [0.014, 0.056, 0.078], shallow: [0.045, 0.2, 0.19], foam: [0.78, 0.76, 0.7], sun: [3.1, 2.5, 1.8], coastal: 1, clear: 0.17 },
  dusk: { deep: [0.018, 0.034, 0.046], shallow: [0.06, 0.09, 0.09], foam: [0.42, 0.33, 0.27], sun: [3.4, 1.9, 0.9], coastal: 0, clear: 0.32 },
  night: { deep: [0.0022, 0.005, 0.0095], shallow: [0.004, 0.009, 0.013], foam: [0.035, 0.042, 0.052], sun: [0.05, 0.06, 0.08], coastal: 0, clear: 0.32 },
} as const satisfies Record<string, WaterMood>;

export function waveSlopes(size: number): Float32Array {
  const random = seededRandom(909), slopes = new Float32Array(size * size * 2), step = Math.PI * 2 / size;
  for (let wave = 0; wave < WATER.waveCount; wave++) {
    const spin = WATER.windAngle + (random() + random() + random() - 1.5) * 2.1, reach = 1.5 + WATER.waveReach * random() ** 2;
    const kx = Math.round(Math.cos(spin) * reach), kz = Math.round(Math.sin(spin) * reach), k = Math.hypot(kx, kz);
    if (k < 1) continue;
    const steep = k ** (1 - WATER.waveFalloff) / k, phase = random() * Math.PI * 2;
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      const slope = steep * Math.cos((kx * column + kz * row) * step + phase), i = (row * size + column) * 2;
      slopes[i] = (slopes[i] ?? 0) + slope * kx;
      slopes[i + 1] = (slopes[i + 1] ?? 0) + slope * kz;
    }
  }
  let sum = 0;
  for (const slope of slopes) sum += slope * slope;
  const scale = 1 / Math.sqrt(sum / (size * size));
  return slopes.map((slope) => slope * scale);
}

function waveTexture(): THREE.DataTexture {
  const size = WATER.waveTexture, slopes = waveSlopes(size), pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 2; k++) pixels[i * 4 + k] = Math.round(clamp((slopes[i * 2 + k] ?? 0) / WATER.slopeRange * 0.5 + 0.5, 0, 1) * 255);
  const texture = new THREE.DataTexture(pixels, size, size);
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
  const both = new Uint8Array(planned.length * 2);
  planned.forEach((depth, i) => both.set([depth, real[i] ?? 0], i * 2));
  return both;
}

function shoreTexture(track: Track, real: Uint8Array): THREE.DataTexture {
  const size = WATER.shoreTexture, texture = new THREE.DataTexture(shoreMaps(plannedShore(track, real), real), size, size, THREE.RGFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
export const drawnLevel = (level: number): number => Number((level + Math.log2(WATER_DRAWN)).toFixed(3));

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
uniform sampler2D tWaves; uniform sampler2D tShore; uniform sampler2D tMirror; uniform mat4 uMirror; uniform float uTime;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uSunColour; uniform vec3 uSunWay; uniform float uMirrorOn; uniform vec3 uSkyLow; uniform float uCoastal; uniform float uClear; uniform float uDusk;
${PROBE_PARS}
varying vec3 vPlace;
vec2 slopeAt(vec2 p, float footprint){
  vec2 slope = vec2(0.0);
${WATER.layers.map(([metres, driftX, driftZ, weight], i) => `  { vec2 q = mat2(${glsl(Math.cos(i * 1.9))}, ${glsl(Math.sin(i * 1.9))}, ${glsl(-Math.sin(i * 1.9))}, ${glsl(Math.cos(i * 1.9))}) * p / ${glsl(metres)} + uTime * vec2(${glsl(driftX)}, ${glsl(driftZ)});
    vec2 wave = (texture2D(tWaves, q).xy * 2.0 - 1.0) * ${glsl(WATER.slopeRange * weight)};
    slope += vec2(wave.x * ${glsl(Math.cos(i * 1.9))} + wave.y * ${glsl(Math.sin(i * 1.9))}, -wave.x * ${glsl(Math.sin(i * 1.9))} + wave.y * ${glsl(Math.cos(i * 1.9))}) * (1.0 - smoothstep(${glsl(metres * 0.03)}, ${glsl(metres * 0.4)}, footprint)); }`).join('\n')}
  return slope * ${glsl(WATER.chop)};
}
vec2 swellAt(vec2 p, float footprint){
  vec2 slope = vec2(0.0);
${WATER.swell.map(([metres, spin, pace, weight]) => `  { vec2 way = vec2(${glsl(Math.cos(spin))}, ${glsl(Math.sin(spin))}); slope += way * cos(dot(p, way) * ${glsl(Math.PI * 2 / metres)} - uTime * ${glsl(pace)} + sin(dot(p, way.yx) * ${glsl(2.1 / metres)}) * 1.7) * ${glsl(weight)} * (1.0 - smoothstep(${glsl(metres * 0.12)}, ${glsl(metres * 0.6)}, footprint)); }`).join('\n')}
  return slope * ${glsl(WATER.swellSlope)};
}
vec3 mirrored(vec3 way, float least, float mip){
  vec4 seen = uMirror * vec4(vPlace + vec3(way.x, max(way.y, least), way.z) * ${glsl(WATER.reachMetres)}, 1.0);
  vec2 at = seen.xy / max(seen.w, 0.0001) - vec2(0.0, exp2(mip) * ${glsl(WATER.margin)} / float(textureSize(tMirror, 0).y));
  return min(textureLod(tMirror, clamp(at, vec2(0.004), vec2(0.996)), mip).rgb, vec3(mix(${glsl(WATER.brightest.night)}, ${glsl(WATER.brightest.day)}, uCoastal)));
}
void main(){
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye);
  vec3 view = toEye / away;
  vec2 stepX = dFdx(vPlace.xz), stepY = dFdy(vPlace.xz);
  float footprint = max(length(stepX), length(stepY)), grain = max(min(length(stepX), length(stepY)), footprint / ${glsl(WATER.sharp)});
  vec2 slope = slopeAt(vPlace.xz, grain);
  if (uCoastal > 0.0) slope += swellAt(vPlace.xz, footprint) * uCoastal;
  float sunSeen = mix(1.0, probeSun(vPlace, uDusk), uProbed);
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  float rough = ${glsl(WATER.chop)};
  float facing = clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - facing, 0.0), 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(max(rough, 0.0), 1.5));
  vec3 way = reflect(-view, normal);
  way.y = abs(way.y) + 0.01;
  float least = max((cameraPosition.y - vPlace.y) * ((away + ${glsl(WATER.reachMetres)}) / max(away, ${glsl(WATER.farShore)}) - 1.0) / ${glsl(WATER.reachMetres)}, 0.0) + ${glsl(WATER.least)};
  float far = smoothstep(20.0, 420.0, away);
  float smear = mix(${WATER.smear.map(glsl).join(', ')}, far), mip = mix(${WATER.mips.map(drawnLevel).map(glsl).join(', ')}, far);
  vec3 sky = mirrored(way, least, mip) * 0.34;
  sky += (mirrored(way + vec3(0.0, smear, 0.0), least, mip) + mirrored(way - vec3(0.0, smear, 0.0) * 0.7, least, mip)) * 0.21;
  sky += (mirrored(way + vec3(0.0, smear * 2.6, 0.0), least, mip + 0.8) + mirrored(way + vec3(0.0, smear * 4.6, 0.0), least, mip + 1.2)) * 0.12;
  sky = mix(uSkyLow, sky, uMirrorOn);
  vec2 shoreAt = vPlace.xz / ${glsl(WATER.shoreHalf * 2)} + 0.5;
  float inside = step(0.0, shoreAt.x) * step(shoreAt.x, 1.0) * step(0.0, shoreAt.y) * step(shoreAt.y, 1.0);
  vec2 shores = texture2D(tShore, shoreAt).rg;
  float depth = mix(1.0, mix(shores.r, shores.g, uCoastal), inside) * ${glsl(WATER.shoreDepth)};
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-max(depth, 0.0) * uClear));
  body = mix(body, ${`vec3(${WATER.sand.colour.map(glsl).join(', ')})`}, uCoastal * (1.0 - smoothstep(0.0, ${glsl(WATER.sand.deep)}, depth)) * 0.7);
  body *= 0.86 + 0.5 * clamp(slope.x * 2.0 + slope.y, -0.4, 0.6);
  vec3 half3 = normalize(view + uSunWay);
  float glint = pow(max(dot(normal, half3), 0.0), 420.0) * 26.0 + pow(max(dot(normal, half3), 0.0), 70.0) * 0.55;
  vec3 colour = body * (1.0 - fresnel) + sky * fresnel + uSunColour * sunSeen * min(glint, 9.0) * (0.02 + fresnel);
  if (uCoastal > 0.0) {
    float spread = mix(${glsl(WATER.path.near)}, ${glsl(WATER.path.far)}, smoothstep(${WATER.path.over.map(glsl).join(', ')}, footprint));
    vec2 lean = -half3.xz / max(half3.y, 0.05) - slope;
    float path = exp(-dot(lean, lean) / (2.0 * spread)) / (6.2831853 * spread);
    float sparkle = texture2D(tWaves, vPlace.xz / 2.7 + uTime * vec2(0.11, -0.07)).x + texture2D(tWaves, vPlace.zx / 4.3 - uTime * vec2(0.06, 0.09)).y;
    float streak = texture2D(tWaves, vPlace.xz / ${glsl(WATER.path.streaks.metres[0])} + uTime * 0.006).x * 0.5 + texture2D(tWaves, vPlace.zx / ${glsl(WATER.path.streaks.metres[1])} - uTime * 0.013).y * 0.5;
    path *= mix(smoothstep(${WATER.path.glitter.map(glsl).join(', ')}, sparkle) * 1.7, mix(${glsl(WATER.path.streaks.low)}, ${glsl(WATER.path.streaks.high)}, smoothstep(${WATER.path.streaks.level.map(glsl).join(', ')}, streak)), smoothstep(${WATER.path.calm.map(glsl).join(', ')}, footprint));
    colour += uSunColour * sunSeen * min(path * ${glsl(WATER.path.gain)}, ${glsl(WATER.path.most)}) * (0.03 + fresnel) * uCoastal;
  }
  vec2 ripple = texture2D(tWaves, vPlace.xz / 7.3 + uTime * 0.03).xy + texture2D(tWaves, vPlace.zx / 3.1 - uTime * 0.05).xy;
  float lap = depth - 0.75 - 0.5 * sin(uTime * 0.8 + (vPlace.x + vPlace.z) * 0.11) + (ripple.x + ripple.y - 2.0) * 1.7;
  float foam = (1.0 - smoothstep(0.0, 1.5, lap)) * smoothstep(0.62, 1.2, ripple.x + ripple.y * 0.4) * (1.0 - smoothstep(0.5, 3.0, footprint) * 0.5);
  colour = mix(colour, uFoam, clamp(foam, 0.0, 1.0) * 0.8 * (1.0 - uCoastal));
  if (uCoastal > 0.0) {
    float froth = texture2D(tWaves, vPlace.xz / ${glsl(WATER.surf.metres[0])} + uTime * 0.02).x * 0.6 + texture2D(tWaves, vPlace.zx / ${glsl(WATER.surf.metres[1])} - uTime * 0.035).y * 0.55;
    float reach = depth / ${glsl(WATER.surf.deep)} + (froth - 0.57) * 1.5;
    float band = fract(reach * ${glsl(WATER.surf.bands)} * 0.5 + uTime * ${glsl(WATER.surf.pace)} * 0.25 + texture2D(tWaves, vPlace.xz / 61.0).x * 2.0);
    float crest = smoothstep(1.0 - ${glsl(WATER.surf.width)}, 1.0, band) * (1.0 - smoothstep(0.5, 1.35, reach));
    float wash = (1.0 - smoothstep(0.05, 0.62, reach)) * ${glsl(WATER.surf.wash)};
    float surf = clamp(max(crest, wash), 0.0, 1.0) * smoothstep(0.36, 0.66, froth + wash * 0.3) * step(depth, ${glsl(WATER.surf.deep * 2)});
    colour = mix(colour, uFoam, surf * ${glsl(WATER.surf.gain)} * uCoastal);
  }
  gl_FragColor = vec4(colour, 1.0);
  #include <fog_fragment>
}`;

export interface WaterView {
  readonly mesh: THREE.Mesh;
  update(night: number, dusk: number, sunWay: THREE.Vector3): void;
}

export function buildWater(track: Track, mirror: PlanarReflection, shared: MirageUniforms, shore: Uint8Array): WaterView {
  const colour = (): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color() });
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    tWaves: { value: waveTexture() }, tShore: { value: shoreTexture(track, shore) }, tMirror: { value: mirror.target.texture }, uMirror: { value: mirror.textureMatrix }, uTime: shared.uTime, uDusk: shared.uDusk, tProbe: shared.tProbe, uProbed: shared.uProbed, uProbeTint: shared.uProbeTint,
    uDeep: colour(), uShallow: colour(), uFoam: colour(), uSunColour: colour(), uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uMirrorOn: { value: 1 }, uSkyLow: colour(), uCoastal: { value: 1 }, uClear: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true });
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
