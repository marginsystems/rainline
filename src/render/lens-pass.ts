import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { NEAR_FOCUS_GLSL, SHUTTER } from './camera-shutter.ts';
import { COASTAL_AIR_FRAGMENT, CoastalAir } from './coastal-air.ts';
import { CRAFT_BOXES, CRAFT_RAY_GLSL } from './craft-boxes.ts';
import { EXHAUST_HEAT, ExhaustHeat } from './exhaust-heat.ts';
import { MOTION_GLSL, PixelMotionPass } from './pixel-motion.ts';
import { RIM_GLSL } from './soft-rim.ts';
import { markStreak, STREAK_MARK, streakShare } from './streak-weave.ts';

export interface LensShader {
  readonly uniforms: { [name: string]: THREE.IUniform };
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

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
export const LENS_NEAR_FOCUS = 'uNearFocus';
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
  blown: [12, 34],
} as const;
export const dropsLeft = (speed: number): number => 1 - smoothstep(...LENS_DROPLETS.blown, Math.abs(speed));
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

export const BLOOM_LUMA_READ = 'float v = luminance( texel.xyz );';
export const BLOOM_HUE_SHARE = 0.62;
const BLOOM_HUE = `float v = max( luminance( texel.xyz ), ${BLOOM_HUE_SHARE} * ( max( texel.r, max( texel.g, texel.b ) ) - min( texel.r, min( texel.g, texel.b ) ) ) );`;
export const BLOOM_EDGE = [0.12, 0.18] as const;
export const BLOOM_EDGE_FADE = `vec2 inset = smoothstep( vec2( 0.0 ), vec2( ${BLOOM_EDGE.join(', ')} ), min( vUv, 1.0 - vUv ) ); texel.rgb *= inset.x * inset.y;`;

export const BLOOM_CEILING = 'uBloomCeiling';
export const BLOOM_CEILING_LEAST = 0.01;
export const bloomCeilingOf = (ceiling: number | null): number => Math.max(ceiling ?? HDR_CEILING, BLOOM_CEILING_LEAST);
const BLOOM_LIMIT = `texel.rgb *= ${BLOOM_CEILING} / max( ${BLOOM_CEILING}, max( texel.r, max( texel.g, texel.b ) ) );`;

export function guardedHighPass(fragmentShader: string): string {
  if (fragmentShader.includes(BLOOM_FINITE_GUARD)) return fragmentShader;
  if (!fragmentShader.includes(BLOOM_TEXEL_READ)) throw new Error('the bloom high pass no longer reads tDiffuse into texel');
  if (!fragmentShader.includes(BLOOM_LUMA_READ)) throw new Error('the bloom high pass no longer weighs texel by its luminance');
  return `uniform float ${BLOOM_CEILING};\n${fragmentShader.replace(BLOOM_TEXEL_READ, `${BLOOM_TEXEL_READ}\n${BLOOM_FINITE_GUARD}\n${BLOOM_LIMIT}`).replace(BLOOM_LUMA_READ, `${BLOOM_HUE}\n${BLOOM_EDGE_FADE}`)}`;
}

export function createLensShader(heat = new ExhaustHeat(), motion = new PixelMotionPass(), air = new CoastalAir()): LensShader {
  return {
    uniforms: { tDiffuse: { value: null }, [LENS_BLUR]: { value: 0 }, [LENS_ABERRATION]: { value: 0 }, [LENS_VIGNETTE]: { value: 0.5 }, [LENS_SATURATION]: { value: GRADE.saturation }, [LENS_GRAIN]: { value: GRADE.grain }, [LENS_TIME]: { value: 0 }, [LENS_DROPS]: { value: 0 }, [LENS_DROP_SECONDS]: { value: 0 }, [LENS_ASPECT]: { value: 1 },
      [LENS_HEAT_COUNT]: { value: 0 }, [LENS_HEAT_STRENGTH]: { value: 0 },
      uBarrel: { value: 0 }, uMotion: { value: motion.texture }, [LENS_NEAR_FOCUS]: { value: 0 },
      ...motion.uniforms,
      ...air.uniforms,
      uHeatBounds: { value: heat.bounds }, uHeatSegments: { value: heat.segments }, uHeatShapes: { value: heat.shapes },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `#include <packing>
uniform sampler2D tDiffuse; uniform float uBlur; uniform float uAberration; uniform float uVignette; uniform float uSaturation; uniform float uGrain; uniform float uTime; uniform float uDrops; uniform float uDropSeconds; uniform float uAspect; varying vec2 vUv;
uniform sampler2D uMotion; uniform int uHeatCount; uniform float uHeatStrength;
uniform vec4 uHeatBounds[${EXHAUST_HEAT.plumes}], uHeatSegments[${EXHAUST_HEAT.plumes}], uHeatShapes[${EXHAUST_HEAT.plumes}];
uniform float uBarrel;
${MOTION_GLSL}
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
float flameShare(vec3 seen, vec3 behind){
  const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float redder = (seen.r - seen.b) / max(seen.r, 0.0001) - (behind.r - behind.b) / max(behind.r, 0.0001);
  float brighter = dot(seen, weights) / max(dot(behind, weights), 0.0001) - 1.0;
  return max(smoothstep(${SHUTTER.fireRedder.map((at) => at.toFixed(2)).join(', ')}, redder), smoothstep(${SHUTTER.fireBrighter.map((at) => at.toFixed(2)).join(', ')}, brighter));
}
${CRAFT_RAY_GLSL}
bool vehicleOnRay(vec2 uv){
  vec4 nearClip = uVehicleFromClip * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 farClip = uVehicleFromClip * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 halfExtents = vec3(${SHUTTER.carHalfExtents.join(', ')});
  vec3 from = nearClip.xyz / nearClip.w - vec3(0.0, ${SHUTTER.carCentreY}, 0.0);
  vec3 ray = farClip.xyz / farClip.w - nearClip.xyz / nearClip.w;
  ray = mix(ray, vec3(0.000001), lessThan(abs(ray), vec3(0.000001)));
  if(uCraft.x > 0.0 && craftOnRay(from + vec3(0.0, ${SHUTTER.carCentreY}, 0.0), ray)) return true;
  vec3 first = (-halfExtents - from) / ray, second = (halfExtents - from) / ray;
  vec3 enter = min(first, second), leave = max(first, second);
  return min(min(leave.x, leave.y), leave.z) > max(max(max(enter.x, enter.y), enter.z), 0.0);
}
vec3 lensTap(vec2 uv){
  vec3 tap = texture2D(tDiffuse, uv).rgb;
  return ${finiteRgb('tap')};
}
ivec2 texelAt(vec2 uv){ return ivec2(min(uv * uScreenSize, uScreenSize - 1.0)); }
vec3 lensTexel(ivec2 at){
  vec3 tap = texelFetch(tDiffuse, at, 0).rgb;
  return ${finiteRgb('tap')};
}
${RIM_GLSL}
${NEAR_FOCUS_GLSL}
float shutterDither(vec2 pixel){ return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))); }
vec2 passingTrail(vec2 uv, vec2 own, float fade){
  vec2 longest = own;
  vec2 close = shutterTrail(uv, viewZToPerspectiveDepth(-${SHUTTER.nearMetres.toFixed(1)}, uHeatClip.x, uHeatClip.y)) * fade;
  float most = length(own * uScreenSize);
  for(int i = 0; i < ${SHUTTER.nearSearch}; i++){
    float share = (0.5 - mod(float(i), 2.0)) * exp2(-floor(float(i) * 0.5));
    vec2 probe = clamp(uv + close * share, vec2(0.0), vec2(1.0));
    vec4 seen = texelFetch(uMotion, texelAt(probe), 0);
    float pixels = length(seen.yz) * fade;
    bool longer = seen.x >= 0.0 && pixels > most * ${SHUTTER.longerTrail} && length((probe - uv) * uScreenSize) < pixels * 0.5 + 1.0;
    most = longer ? pixels : most;
    longest = longer ? seen.yz * fade / uScreenSize : longest;
  }
  return longest;
}
vec4 blurTap(vec2 tap, float away, float here, float mover, float ownRate, float fade, inout vec4 front){
  vec2 spot = tap * uScreenSize;
  ivec2 at = ivec2(clamp(spot, vec2(0.0), uScreenSize - 1.0));
  vec4 seen = texelFetch(uMotion, at, 0);
  vec3 colour = lensTexel(at);
  float rate = 2.0 / max(length(seen.yz) * fade, 0.5), gap = (here - seen.x) / max(min(here, seen.x) * ${SHUTTER.depthTolerance}, 0.001);
  float over = clamp(1.0 + gap, 0.0, 1.0) * clamp(1.0 - away * rate, 0.0, 1.0) * rate;
  float under = clamp(1.0 - gap, 0.0, 2.0) * clamp(1.0 - away * ownRate, 0.0, 1.0) * ownRate;
  bool counts = seen.x >= 0.0 && all(greaterThanEqual(spot, vec2(0.0))) && all(lessThan(spot, uScreenSize));
  float ahead = counts ? over * clamp(gap, 0.0, 1.0) : 0.0;
  float weight = counts ? over - ahead + (seen.w < 0.0 || seen.w == mover ? under : 0.0) : 0.0;
  front += vec4(colour, 1.0) * ahead;
  return vec4(colour * weight, weight);
}
${STREAK_MARK}
vec3 shutterBlur(vec2 uv, float depth, vec3 sharp, float known, float fade){
  int mover = moverAt(uv, depth);
  float solid = solidShare(texelAt(uv));
  vec2 own = trailOf(uv, depth, mover) * fade * heldShare(solid), trail = mover < 0 ? mix(own, passingTrail(uv, own, fade), solid) : own;
  float passing = length(trail * uScreenSize), owned = length(own * uScreenSize);
  if(passing <= ${SHUTTER.multiSamplePixels}) return sharp;
  ${markStreak('max(passing, owned)')}
  float here = sceneDistance(depth), ownRate = 2.0 / max(owned, 0.5), id = float(mover), jitter = shutterDither(gl_FragCoord.xy) * 2.0 - 0.5;
  vec4 sum = vec4(sharp, 1.0) * (known * ownRate * 0.5), front = vec4(0.0), again = vec4(0.0);
  for(int i = 0; i < ${SHUTTER.velocitySamples}; i += 2){
    float first = (float(i) + jitter) / ${SHUTTER.velocitySamples.toFixed(1)} - 0.5, second = (float(i + 1) + jitter) / ${SHUTTER.velocitySamples.toFixed(1)} - 0.5;
    sum += blurTap(uv + trail * first, passing * abs(first), here, id, ownRate, fade, front);
    sum += blurTap(uv + own * second, owned * abs(second), here, id, ownRate, fade, again);
  }
  vec3 behind = sum.a > 0.0 ? sum.rgb / sum.a : front.a > 0.0 ? front.rgb / front.a : sharp;
  float cover = min(front.a * passing * ${(2 / SHUTTER.velocitySamples).toFixed(3)}, 1.0);
  return front.a > 0.0 ? mix(behind, front.rgb / front.a, cover) : behind;
}
float swingJitter(float pixels){ return mix(0.5, shutterDither(gl_FragCoord.xy), ${streakShare('pixels')}); }
ivec2 swingSpot(vec2 uv, vec2 trail, int i, float jitter){ return texelAt(clamp(uv + trail * ((float(i) + jitter) / ${SHUTTER.swing.samples.toFixed(1)} - 0.5), vec2(0.0), vec2(1.0))); }
bool swingsOpen(vec2 uv, float depth, inout float beyond){
  vec2 trail = swingTrail(uv, depth);
  float pixels = length(trail * uScreenSize), jitter = swingJitter(pixels);
  if(pixels <= ${SHUTTER.multiSamplePixels}) return false;
  for(int i = 0; i < ${SHUTTER.swing.samples}; i++){
    ivec2 spot = swingSpot(uv, trail, i, jitter);
    if(texelFetch(uMotion, spot, 0).x < 0.0) continue;
    beyond = texelFetch(uHeatDepth, spot, 0).x;
    return true;
  }
  return false;
}
vec2 wingTrail(vec2 uv){
  vec4 from = uVehicleFromClip * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  float room = uVehicleFromClip[2].y - ${CRAFT_BOXES.level} * uVehicleFromClip[2].w, depth = (${CRAFT_BOXES.level} * from.w - from.y) * 0.5 / (abs(room) > 0.000001 ? room : 0.000001);
  return swingTrail(uv, clamp(depth, uCraft.z, uCraft.w)) * 0.5;
}
vec3 swungCar(vec2 uv, float depth, vec3 colour, vec3 behind, bool inside){
  float at = depth;
  if(!inside){
    vec2 way = ((uSwingBounds.xy + uSwingBounds.zw) * 0.5 - uv) * uScreenSize;
    vec2 reach = way / max(length(way), 1.0) * min(length(way), ${(SHUTTER.swing.most * 0.5).toFixed(4)} * uScreenSize.y) / uScreenSize;
    bool winged = uCraft.x > 0.0;
    float nearer = winged ? shutterDither(gl_FragCoord.xy) * 0.5 : 0.0;
    if(winged) reach = wingTrail(uv);
    at = 1.0;
    for(int i = 1; i <= ${SHUTTER.swing.search}; i++){
      float share = winged ? (i % 2 == 0 ? -1.0 : 1.0) * ((i > 2 ? 0.5 : 1.0) - nearer) : float(i) / ${SHUTTER.swing.search.toFixed(1)};
      ivec2 probe = texelAt(clamp(uv + reach * share, vec2(0.0), vec2(1.0)));
      at = at >= 1.0 && texelFetch(uMotion, probe, 0).x < 0.0 ? texelFetch(uHeatDepth, probe, 0).x : at;
    }
    if(at >= 1.0) return colour;
  }
  vec2 trail = swingTrail(uv, at);
  float pixels = length(trail * uScreenSize);
  if(pixels <= ${SHUTTER.multiSamplePixels}) return colour;
  float jitter = swingJitter(pixels);
  vec4 car = vec4(0.0);
  for(int i = 0; i < ${SHUTTER.swing.samples}; i++){
    ivec2 spot = swingSpot(uv, trail, i, jitter);
    car += vec4(lensTexel(spot), 1.0) * step(texelFetch(uMotion, spot, 0).x, -0.5);
  }
  streaked = max(streaked, ${streakShare('pixels')});
  return mix(colour, (car.rgb + behind * (${SHUTTER.swing.samples.toFixed(1)} - car.a)) / ${SHUTTER.swing.samples.toFixed(1)}, smoothstep(${SHUTTER.multiSamplePixels}, ${SHUTTER.swing.whole.toFixed(1)}, pixels));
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
  bool inside = uShutter > 0.0 ? insideVehicle(source, depth) : vehicleOnRay(source);
  Rim rim = Rim(inside ? 1.0 : 0.0, depth, colour);
  if(uShutter > 0.0 && known > 0.5 && vehicleOnRay(source)) rim = rimAt(source, colour, inside, depth);
  bool swings = uSwing > 0.0 && uShutter > 0.0 && all(greaterThan(source, uSwingBounds.xy)) && all(lessThan(source, uSwingBounds.zw));
  bool open = swings && inside && swingsOpen(source, depth, rim.depth);
  vec3 behind = colour;
  if((uShutter > 0.0 || edge > 0.0) && (rim.share < 1.0 || open)){
    if(uShutter > 0.0){
      if(inside) place = vehiclePlace(source, rim.depth);
      behind = shutterBlur(source, rim.depth, colour, inside ? 0.0 : known, (1.0 - wet) * smoothstep(${SHUTTER.trailFadeFrom}, ${SHUTTER.trailFadeTo}, reach) * (1.0 + ${EDGE_BLUR.stretch} * edge) * calmRoad(source, rim.depth, place));
      colour = overRim(rim, colour, behind, inside, streaked);
      streaked *= 1.0 - rim.share;
    }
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
  if(known < 0.5) colour = mix(colour, fire + colour * clamp(1.0 - fire.b / max(colour.b, 0.0001), 0.0, 1.0), flameShare(fire, colour));
  if(swings) colour = swungCar(source, depth, colour, known < 0.5 ? colour : behind, inside);
  if(uAberration > 0.0){
    vec2 shift = fromCentre * reach * uAberration;
    vec3 straight = lensTap(source);
    colour.r = max(colour.r + (lensTap(source + shift).r - straight.r) * 0.5, 0.0);
    colour.b = max(colour.b + (lensTap(source - shift).b - straight.b) * 0.5, 0.0);
  }
  if(uAirSteps > 0) colour += coastalScatter(source);
  if(${LENS_NEAR_FOCUS} > 0.0) colour = nearFocus(source, colour);
  colour *= 1.0 - ${LENS_DROPLETS.rimDarkening.toFixed(2)} * wet * smoothstep(0.45, 1.0, length(drop.xy));
  colour += ${LENS_DROPLETS.highlight.toFixed(2)} * wet * (1.0 - smoothstep(0.0, 0.35, length(drop.xy - vec2(-0.3, 0.35))));
  colour *= mix(1.0, 1.0 - smoothstep(0.3, 0.95, reach), uVignette);
  float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = max(mix(vec3(luma), colour, uSaturation), 0.0);
  float grain = fract(sin(dot(gl_FragCoord.xy + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  colour *= 1.0 + grain * uGrain;
  gl_FragColor = vec4(colour, streaked * known);
}`,
  };
}
