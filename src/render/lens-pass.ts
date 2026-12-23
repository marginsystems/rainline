import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';
import { COASTAL_AIR_FRAGMENT, CoastalAir } from './coastal-air.ts';
import { EXHAUST_HEAT, ExhaustHeat } from './exhaust-heat.ts';

export interface LensShader {
  readonly uniforms: { [name: string]: THREE.IUniform };
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

export const SPEED_LINES = {
  startSpeed: 38,
  fullSpeed: 60,
  brightness: 0.075,
  sideStart: 0.28,
  sideFull: 0.49,
  raysPerSlope: 32,
  rayHalfWidth: 0.035,
  pulsesPerScreen: 4,
  cyclesPerSecond: 2,
} as const;

export function speedLineStrength(forwardSpeed: number, tierScale: number): number {
  return tierScale * SPEED_LINES.brightness * smoothstep(SPEED_LINES.startSpeed, SPEED_LINES.fullSpeed, forwardSpeed);
}

export const LENS_SPEED_LINES = 'uSpeedLines';
const STREET_LENS = { narrowFov: 40, wideFov: 78, mildBarrel: 0.018, wideBarrel: 0.046 } as const;
export const EDGE_BLUR = {
  start: 0.24,
  full: 0.58,
  focusY: 0.45,
  sideWeight: [1.42, 0.74],
  pull: [1.18, 0.72],
  farTapWeight: 0.42,
  samples: 6,
  stretch: 0.45,
  onset: 10,
  peak: 54,
  speedShare: 0.85,
  trail: 0.038,
  nitro: 0.024,
} as const;

export function edgeBlur(rush: number, forwardSpeed: number, boost: boolean | number): number {
  if (forwardSpeed <= 0) return 0;
  const share = smoothstep(EDGE_BLUR.onset, EDGE_BLUR.peak, forwardSpeed) * EDGE_BLUR.speedShare;
  return Math.max(rush, share) * EDGE_BLUR.trail + Number(boost) * EDGE_BLUR.nitro;
}

export function barrelStrength(verticalFov: number): number {
  return STREET_LENS.mildBarrel + (STREET_LENS.wideBarrel - STREET_LENS.mildBarrel) * smoothstep(STREET_LENS.narrowFov, STREET_LENS.wideFov, verticalFov);
}

export const LENS_BLUR = 'uBlur';
export const LENS_ABERRATION = 'uAberration';
export const LENS_VIGNETTE = 'uVignette';
export const LENS_SATURATION = 'uSaturation';
export const LENS_GRAIN = 'uGrain';
export const LENS_TIME = 'uTime';
export const LENS_DROPS = 'uDrops';
export const LENS_DROP_SECONDS = 'uDropSeconds';
export const LENS_ASPECT = 'uAspect';
export const LENS_HEAT_COUNT = 'uHeatCount';
export const LENS_HEAT_STRENGTH = 'uHeatStrength';
export const LENS_DROPLETS = {
  largeCells: 5,
  smallCells: 11,
  refraction: 0.021,
  rimDarkening: 0.09,
  highlight: 0.035,
  centreShare: 0.08,
  presentShare: 0.32,
} as const;
export const GRADE = {
  saturation: 0.94,
  grain: 0.012,
  grainSeedWrapSeconds: 97,
} as const;
export const HDR_CEILING = 16;
export const BLOOM_TEXEL_READ = 'vec4 texel = texture2D( tDiffuse, vUv );';
export const finiteChannel = (channel: string, ceiling: number): string => `( ${channel} >= 0.0 ? min( ${channel}, ${ceiling.toFixed(1)} ) : 0.0 )`;
export const finiteRgb = (name: string, ceiling: number = HDR_CEILING): string => `vec3( ${finiteChannel(`${name}.r`, ceiling)}, ${finiteChannel(`${name}.g`, ceiling)}, ${finiteChannel(`${name}.b`, ceiling)} )`;
export const BLOOM_FINITE_GUARD = `texel = vec4( ${finiteRgb('texel')}, ${finiteChannel('texel.a', 1)} );`;

export const BLOOM_CEILING = 'uBloomCeiling';
export const BLOOM_CEILING_LEAST = 0.01;
export const bloomCeilingOf = (ceiling: number | null): number => Math.max(ceiling ?? HDR_CEILING, BLOOM_CEILING_LEAST);
const BLOOM_LIMIT = `texel.rgb *= ${BLOOM_CEILING} / max( ${BLOOM_CEILING}, max( texel.r, max( texel.g, texel.b ) ) );`;

export function guardedHighPass(fragmentShader: string): string {
  if (fragmentShader.includes(BLOOM_FINITE_GUARD)) return fragmentShader;
  if (!fragmentShader.includes(BLOOM_TEXEL_READ)) throw new Error('the bloom high pass no longer reads tDiffuse into texel');
  return `uniform float ${BLOOM_CEILING};\n${fragmentShader.replace(BLOOM_TEXEL_READ, `${BLOOM_TEXEL_READ}\n${BLOOM_FINITE_GUARD}\n${BLOOM_LIMIT}`)}`;
}

export const BLUR_REACH = 0.5 + 1 / SHUTTER.velocitySamples;

export function createLensShader(heat = new ExhaustHeat(), depth: THREE.DepthTexture | null = null, near = 0.3, far = 1600, shutter = new CameraShutter(), air = new CoastalAir()): LensShader {
  return {
    uniforms: { tDiffuse: { value: null }, [LENS_BLUR]: { value: 0 }, [LENS_SPEED_LINES]: { value: 0 }, [LENS_ABERRATION]: { value: 0 }, [LENS_VIGNETTE]: { value: 0.5 }, [LENS_SATURATION]: { value: GRADE.saturation }, [LENS_GRAIN]: { value: GRADE.grain }, [LENS_TIME]: { value: 0 }, [LENS_DROPS]: { value: 0 }, [LENS_DROP_SECONDS]: { value: 0 }, [LENS_ASPECT]: { value: 1 },
      [LENS_HEAT_COUNT]: { value: 0 }, [LENS_HEAT_STRENGTH]: { value: 0 },
      uBarrel: { value: 0 }, uShutter: { value: 0 }, uPreviousClip: { value: shutter.previousClipFromClip },
      uVehicleFromClip: { value: shutter.vehicleFromClip }, uVehicleBounds: { value: shutter.vehicleBounds }, uScreenSize: { value: shutter.screenSize },
      uMovers: { value: 0 }, uMoverFromClip: { value: shutter.moverFromClip }, uMoverPreviousClip: { value: shutter.moverPreviousClip }, uMoverBounds: { value: shutter.moverBounds }, uMoverSizes: { value: shutter.moverSizes },
      ...air.uniforms,
      uHeatBounds: { value: heat.bounds }, uHeatSegments: { value: heat.segments }, uHeatShapes: { value: heat.shapes },
      uHeatDepth: { value: depth }, uHeatClip: { value: new THREE.Vector2(near, far) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `#include <packing>
uniform sampler2D tDiffuse; uniform float uSpeedLines; uniform float uBlur; uniform float uAberration; uniform float uVignette; uniform float uSaturation; uniform float uGrain; uniform float uTime; uniform float uDrops; uniform float uDropSeconds; uniform float uAspect; varying vec2 vUv;
uniform sampler2D uHeatDepth; uniform vec2 uHeatClip; uniform int uHeatCount; uniform float uHeatStrength;
uniform vec4 uHeatBounds[${EXHAUST_HEAT.plumes}], uHeatSegments[${EXHAUST_HEAT.plumes}], uHeatShapes[${EXHAUST_HEAT.plumes}];
uniform float uBarrel, uShutter;
uniform mat4 uPreviousClip, uVehicleFromClip;
uniform vec4 uVehicleBounds;
uniform vec2 uScreenSize;
uniform int uMovers;
uniform mat4 uMoverFromClip[${SHUTTER.movers}], uMoverPreviousClip[${SHUTTER.movers}];
uniform vec4 uMoverBounds[${SHUTTER.movers}], uMoverSizes[${SHUTTER.movers}];
vec3 vehiclePlace(vec2 uv, float depth){
  vec4 local = uVehicleFromClip * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return depth >= 1.0 || local.w <= 0.0 ? vec3(uHeatClip.y) : local.xyz / max(local.w, 0.000001);
}
bool exhaustFire(vec3 place){
  return place.z < ${-SHUTTER.carHalfExtents[2]} && all(lessThan(abs(place - vec3(${SHUTTER.fireCentre.join(', ')})), vec3(${SHUTTER.fireHalfExtents.join(', ')})));
}
bool insideVehicle(vec2 uv, float depth){
  vec3 place = vehiclePlace(uv, depth);
  return all(lessThan(abs(place - vec3(0.0, ${SHUTTER.carCentreY}, 0.0)), vec3(${SHUTTER.carHalfExtents.join(', ')}))) || exhaustFire(place);
}
float behindFire(vec2 uv, float depth, float across){
  float metres = (vehiclePlace(uv + vec2(0.01, 0.0), depth).x - across) * 100.0;
  metres = metres < 0.0 ? min(metres, -0.5) : max(metres, 0.5);
  for(int i = 0; i < 2; i++){
    vec2 beside = vec2(clamp(uv.x + ((across < 0.0 ? -float(i) : float(i)) * ${SHUTTER.fireBeside} - across) / metres, 0.0, 1.0), uv.y);
    float seen = texture2D(uHeatDepth, beside).x;
    if(exhaustFire(vehiclePlace(beside, seen))) continue;
    if(insideVehicle(beside, seen)) return depth;
    break;
  }
  vec4 from = uVehicleFromClip * vec4(uv * 2.0 - 1.0, -1.0, 1.0), to = uVehicleFromClip * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  float high = from.y / max(from.w, 0.000001), low = to.y / max(to.w, 0.000001);
  return viewZToPerspectiveDepth(-mix(uHeatClip.x, uHeatClip.y, clamp(high / max(high - low, 0.000001), 0.0, 1.0)), uHeatClip.x, uHeatClip.y);
}
bool vehicleOnRay(vec2 uv){
  vec4 nearClip = uVehicleFromClip * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 farClip = uVehicleFromClip * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 halfExtents = vec3(${SHUTTER.carHalfExtents.join(', ')});
  vec3 from = nearClip.xyz / nearClip.w - vec3(0.0, ${SHUTTER.carCentreY}, 0.0);
  vec3 ray = farClip.xyz / farClip.w - nearClip.xyz / nearClip.w;
  ray = mix(ray, vec3(0.000001), lessThan(abs(ray), vec3(0.000001)));
  vec3 first = (-halfExtents - from) / ray, second = (halfExtents - from) / ray;
  vec3 enter = min(first, second), leave = max(first, second);
  return min(min(leave.x, leave.y), leave.z) > max(max(max(enter.x, enter.y), enter.z), 0.0);
}
int moverAt(vec2 uv, float depth){
  if(depth >= 1.0) return -1;
  for(int i = 0; i < ${SHUTTER.movers}; i++){
    if(i >= uMovers) break;
    vec4 bounds = uMoverBounds[i];
    if(uv.x < bounds.x || uv.y < bounds.y || uv.x > bounds.z || uv.y > bounds.w) continue;
    vec4 local = uMoverFromClip[i] * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    if(local.w <= 0.0) continue;
    vec3 body = local.xyz / max(local.w, 0.000001) - vec3(0.0, uMoverSizes[i].w, 0.0);
    if(all(lessThan(abs(body), uMoverSizes[i].xyz))) return i;
  }
  return -1;
}
bool within(vec2 uv, vec2 span, vec4 bounds){ return all(greaterThanEqual(uv + span, bounds.xy)) && all(lessThanEqual(uv - span, bounds.zw)); }
bool moverWithin(vec2 uv, vec2 span){
  for(int i = 0; i < ${SHUTTER.movers}; i++){
    if(i >= uMovers) break;
    if(within(uv, span, uMoverBounds[i])) return true;
  }
  return false;
}
vec2 trailFrom(vec4 previous, vec2 uv){
  if(previous.w <= 0.0) return vec2(0.0);
  vec2 pixels = ((previous.xy / max(previous.w, 0.000001)) * 0.5 + 0.5 - uv) * uScreenSize * uShutter;
  float limit = uScreenSize.y * ${SHUTTER.maxScreenHeights};
  return pixels * min(1.0, limit / max(length(pixels), 0.001)) / uScreenSize;
}
vec2 shutterTrail(vec2 uv, float depth){
  if(depth >= 1.0) return vec2(0.0);
  return trailFrom(uPreviousClip * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0), uv);
}
vec2 trailOf(vec2 uv, float depth, int mover){
  if(mover < 0) return shutterTrail(uv, depth);
  return trailFrom(uMoverPreviousClip[max(mover, 0)] * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0), uv);
}
vec3 lensTap(vec2 uv){
  vec3 tap = texture2D(tDiffuse, uv).rgb;
  return ${finiteRgb('tap')};
}
vec3 lensTexel(vec2 uv){
  ivec2 size = textureSize(tDiffuse, 0);
  vec3 tap = texelFetch(tDiffuse, min(ivec2(uv * vec2(size)), size - 1), 0).rgb;
  return ${finiteRgb('tap')};
}
float sceneDistance(float depth){ return depth < 1.0 ? -perspectiveDepthToViewZ(depth, uHeatClip.x, uHeatClip.y) : uHeatClip.y; }
float reaches(float away, float trailPixels){ return clamp(1.0 - away / max(trailPixels * 0.5, 0.001), 0.0, 1.0); }
float inFront(float nearer, float farther){ return clamp(1.0 + (farther - nearer) / max(min(nearer, farther) * ${SHUTTER.depthTolerance}, 0.001), 0.0, 1.0); }
float shutterDither(vec2 pixel){ return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))); }
vec2 passingTrail(vec2 uv, vec2 own, float fade){
  vec2 longest = own;
  vec2 close = shutterTrail(uv, viewZToPerspectiveDepth(-${SHUTTER.nearMetres.toFixed(1)}, uHeatClip.x, uHeatClip.y)) * fade;
  float most = length(own * uScreenSize);
  bool crowded = moverWithin(uv, abs(close) * 0.5), beside = within(uv, abs(close) * 0.5, uVehicleBounds);
  for(int i = 0; i < ${SHUTTER.nearSearch}; i++){
    vec2 probe = clamp(uv + close * (float(i) / ${(SHUTTER.nearSearch - 1).toFixed(1)} - 0.5), vec2(0.0), vec2(1.0));
    float depth = texture2D(uHeatDepth, probe).x;
    if(beside && insideVehicle(probe, depth)) continue;
    vec2 trail = trailOf(probe, depth, crowded ? moverAt(probe, depth) : -1) * fade;
    float pixels = length(trail * uScreenSize);
    if(pixels > most && length((probe - uv) * uScreenSize) < pixels * 0.5 + 1.0){ most = pixels; longest = trail; }
  }
  return longest;
}
vec3 shutterBlur(vec2 uv, float depth, vec3 sharp, float known, float fade){
  int mover = moverAt(uv, depth);
  vec2 own = trailOf(uv, depth, mover) * fade, trail = mover < 0 ? passingTrail(uv, own, fade) : own;
  if(length(trail * uScreenSize) <= ${SHUTTER.multiSamplePixels}) return sharp;
  float here = sceneDistance(depth), ownPixels = max(length(own * uScreenSize), 0.5), jitter = shutterDither(gl_FragCoord.xy) - 0.5;
  float total = known / ownPixels;
  vec3 sum = sharp * total;
  vec2 span = max(abs(trail), abs(own)) * ${BLUR_REACH.toFixed(3)};
  bool crowded = moverWithin(uv, span), beside = within(uv, span, uVehicleBounds);
  for(int i = 0; i < ${SHUTTER.velocitySamples}; i++){
    vec2 path = mod(float(i), 2.0) < 0.5 ? trail : own;
    vec2 tap = uv + path * ((float(i) + 0.5 + jitter * 2.0) / ${SHUTTER.velocitySamples.toFixed(1)} - 0.5);
    if(any(lessThan(tap, vec2(0.0))) || any(greaterThan(tap, vec2(1.0)))) continue;
    float tapDepth = texture2D(uHeatDepth, tap).x;
    if(beside && insideVehicle(tap, tapDepth)) continue;
    int other = crowded ? moverAt(tap, tapDepth) : -1;
    float there = sceneDistance(tapDepth), away = length((tap - uv) * uScreenSize), tapPixels = max(length(trailOf(tap, tapDepth, other) * uScreenSize) * fade, 0.5);
    float weight = inFront(there, here) * reaches(away, tapPixels) / tapPixels * 2.0 + (other < 0 || other == mover ? inFront(here, there) * reaches(away, ownPixels) / ownPixels * 2.0 : 0.0);
    sum += lensTexel(tap) * weight;
    total += weight;
  }
  return total > 0.0 ? sum / total : sharp;
}
float heatHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 27183.2818); }
vec2 heatEddy(vec2 p){
  vec2 cell = floor(p), part = fract(p), ease = part * part * (3.0 - 2.0 * part);
  float a = heatHash(cell), b = heatHash(cell + vec2(1.0, 0.0)), c = heatHash(cell + vec2(0.0, 1.0)), d = heatHash(cell + vec2(1.0, 1.0));
  return vec2(mix(mix(a, b, ease.x), mix(c, d, ease.x), ease.y), mix(mix(fract(a * 7.31), fract(b * 7.31), ease.x), mix(fract(c * 7.31), fract(d * 7.31), ease.x), ease.y)) - 0.5;
}
vec2 heatDisplacement(vec2 uv){
  vec2 p = vec2(uv.x * uAspect, uv.y);
  vec2 offset = vec2(0.0);
  for(int i = 0; i < ${EXHAUST_HEAT.plumes}; i++){
    if(i >= uHeatCount) break;
    vec4 bounds = uHeatBounds[i];
    if(p.x < bounds.x || p.y < bounds.y || p.x > bounds.z || p.y > bounds.w) continue;
    vec4 segment = uHeatSegments[i], shape = uHeatShapes[i];
    vec2 axis = segment.zw - segment.xy;
    float t = clamp(dot(p - segment.xy, axis) / max(dot(axis, axis), 0.000001), 0.0, 1.0);
    vec2 spread = p - segment.xy - axis * t;
    float radius = mix(shape.x, shape.y, t);
    float haze = 1.0 - smoothstep(radius * 0.21, radius, length(spread));
    if(haze <= 0.0) continue;
    float roadDepth = -perspectiveDepthToViewZ(texture2D(uHeatDepth, uv).r, uHeatClip.x, uHeatClip.y);
    float plumeDepth = 1.0 / mix(1.0 / max(shape.z, 0.01), 1.0 / max(shape.w, 0.01), t);
    float visible = smoothstep(${EXHAUST_HEAT.depthFeather[0]}, ${EXHAUST_HEAT.depthFeather[1]}, roadDepth - plumeDepth);
    float envelope = mix(0.73, 1.0, smoothstep(0.0, 0.29, t)) * (1.0 - smoothstep(0.37, 1.0, t));
    float aside = (axis.x * spread.y - axis.y * spread.x) / max(length(axis) * radius, 0.000001);
    vec2 eddy = vec2(aside * ${EXHAUST_HEAT.eddies[0].toFixed(2)} + float(i) * 17.3, t * ${EXHAUST_HEAT.eddies[1].toFixed(2)} - uTime * ${EXHAUST_HEAT.drift[1].toFixed(2)});
    vec2 curl = heatEddy(eddy) * 2.4 + heatEddy(eddy * vec2(2.3, 2.1) + uTime * vec2(${EXHAUST_HEAT.drift[0].toFixed(2)}, ${(-0.6 * EXHAUST_HEAT.drift[1]).toFixed(2)})) * 1.3;
    offset += curl * vec2(1.0, 0.8) * haze * envelope * visible;
  }
  offset /= max(1.0, length(offset));
  return offset * vec2(1.0 / max(uAspect, 0.01), 1.0) * uHeatStrength;
}
${COASTAL_AIR_FRAGMENT}
float dropHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float speedLine(vec2 uv){
  vec2 offset = uv - 0.5;
  float edge = abs(offset.x);
  float slope = offset.y / (max(edge, ${SPEED_LINES.sideStart}) * max(uAspect, 0.01));
  float ray = slope * ${SPEED_LINES.raysPerSlope.toFixed(1)};
  float footprint = max(fwidth(ray), 0.0001);
  float seed = dropHash(vec2(floor(ray), sign(offset.x)));
  float width = ${SPEED_LINES.rayHalfWidth};
  float crossSection = 1.0 - smoothstep(0.0, max(width, footprint), abs(fract(ray) - 0.5));
  float phase = fract(edge * ${SPEED_LINES.pulsesPerScreen.toFixed(1)} - uTime * ${SPEED_LINES.cyclesPerSecond.toFixed(1)} + seed);
  float pulse = smoothstep(0.1, 0.28, phase) * (1.0 - smoothstep(0.28, 0.58, phase));
  return smoothstep(${SPEED_LINES.sideStart}, ${SPEED_LINES.sideFull}, edge) * crossSection * min(1.0, width / footprint) * pulse * seed;
}
vec3 dropLayer(vec2 uv, float cells, float seed){
  vec2 grid = vec2(uv.x * uAspect, uv.y) * cells;
  vec2 cell = floor(grid);
  float age = uDropSeconds * (0.04 + 0.07 * dropHash(cell + seed)) + dropHash(cell * 1.7 + seed);
  float cycle = floor(age);
  float life = fract(age);
  float present = step(${(1 - LENS_DROPLETS.presentShare).toFixed(2)}, dropHash(cell * 3.3 + cycle + seed + 9.0));
  vec2 centre = 0.28 + 0.44 * vec2(dropHash(cell + cycle * 7.3 + seed), dropHash(cell * 2.1 + cycle * 3.1 + seed + 5.0));
  float radius = mix(0.05, 0.17, dropHash(cell + cycle + seed + 13.0));
  vec2 offset = (fract(grid) - centre) * vec2(1.0, 0.85) / radius;
  float fade = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.75, 1.0, life));
  return vec3(offset, (1.0 - smoothstep(0.7, 1.0, length(offset))) * present * fade);
}
void main(){
  float reach = length(vUv - 0.5);
  vec3 drop = vec3(0.0);
  if(uDrops > 0.0){
    vec3 largeDrop = dropLayer(vUv, ${LENS_DROPLETS.largeCells.toFixed(1)}, 0.0);
    vec3 smallDrop = dropLayer(vUv, ${LENS_DROPLETS.smallCells.toFixed(1)}, 31.0);
    drop = largeDrop.z > smallDrop.z ? largeDrop : smallDrop;
  }
  float wet = drop.z * uDrops * mix(${LENS_DROPLETS.centreShare.toFixed(2)}, 1.0, smoothstep(0.12, 0.6, reach));
  vec2 centre = vUv - 0.5;
  vec2 sensor = 2.0 * centre * vec2(uAspect, 1.0);
  float radius2 = dot(sensor, sensor) / (uAspect * uAspect + 1.0);
  vec2 sceneUv = 0.5 + centre * ((1.0 + uBarrel * radius2) / (1.0 + uBarrel));
  vec2 fromCentre = sceneUv - drop.xy * wet * ${LENS_DROPLETS.refraction.toFixed(3)} - 0.5;
  if(uHeatCount > 0){
    vec2 shimmer = fromCentre + heatDisplacement(sceneUv);
    if(!insideVehicle(0.5 + shimmer, texture2D(uHeatDepth, 0.5 + shimmer).x)) fromCentre = shimmer;
  }
  vec2 source = 0.5 + fromCentre;
  vec3 colour = lensTap(source);
  vec2 side = source - vec2(0.5, ${EDGE_BLUR.focusY});
  float edge = uBlur > 0.0 ? smoothstep(${EDGE_BLUR.start}, ${EDGE_BLUR.full}, length(side * vec2(${EDGE_BLUR.sideWeight.join(', ')}))) * (1.0 - wet) : 0.0;
  float depth = uShutter > 0.0 ? texture2D(uHeatDepth, source).x : 1.0;
  float known = 1.0;
  vec3 fire = vec3(0.0), place = uShutter > 0.0 ? vehiclePlace(source, depth) : vec3(0.0);
  if(exhaustFire(place) && moverAt(source, depth) < 0){
    fire = colour;
    colour = vec3(0.0);
    known = 0.0;
    depth = behindFire(source, depth, place.x);
  }
  if((uShutter > 0.0 || edge > 0.0) && !(uShutter > 0.0 ? insideVehicle(source, depth) : vehicleOnRay(source))){
    if(uShutter > 0.0) colour = shutterBlur(source, depth, colour, known, (1.0 - wet) * smoothstep(${SHUTTER.trailFadeFrom}, ${SHUTTER.trailFadeTo}, reach) * (1.0 + ${EDGE_BLUR.stretch} * edge));
    vec2 trail = -side * vec2(${EDGE_BLUR.pull.join(', ')}) * uBlur * edge;
    if(uShutter <= 0.0 && length(trail * uScreenSize) > ${SHUTTER.multiSamplePixels}){
      float total = known;
      for(int i = 1; i < ${EDGE_BLUR.samples}; i++){
        float share = float(i) / ${(EDGE_BLUR.samples - 1).toFixed(1)};
        vec2 tap = clamp(source + trail * share, vec2(0.0), vec2(1.0));
        float weight = mix(1.0, ${EDGE_BLUR.farTapWeight}, share);
        colour += lensTap(tap) * weight;
        total += weight;
      }
      colour /= total;
    }
  }
  colour = fire + colour * clamp(1.0 - fire.b / max(colour.b, 0.0001), 0.0, 1.0);
  if(uAberration > 0.0){
    vec2 shift = fromCentre * reach * uAberration;
    vec3 straight = lensTap(source);
    colour.r = max(colour.r + (lensTap(source + shift).r - straight.r) * 0.5, 0.0);
    colour.b = max(colour.b + (lensTap(source - shift).b - straight.b) * 0.5, 0.0);
  }
  if(uAirSteps > 0) colour += coastalScatter(source);
  colour *= 1.0 - ${LENS_DROPLETS.rimDarkening.toFixed(2)} * wet * smoothstep(0.45, 1.0, length(drop.xy));
  colour += ${LENS_DROPLETS.highlight.toFixed(2)} * wet * (1.0 - smoothstep(0.0, 0.35, length(drop.xy - vec2(-0.3, 0.35))));
  colour *= mix(1.0, 1.0 - smoothstep(0.3, 0.95, reach), uVignette);
  if(uSpeedLines > 0.0) colour += vec3(uSpeedLines * speedLine(vUv));
  float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = max(mix(vec3(luma), colour, uSaturation), 0.0);
  float grain = fract(sin(dot(gl_FragCoord.xy + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  colour *= 1.0 + grain * uGrain;
  gl_FragColor = vec4(colour, 1.0);
}`,
  };
}
