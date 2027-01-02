import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { canHideEmpty } from '../render/stage.ts';
import { CLOUD_SHADE_GLSL, cloudSunAt } from '../world/mirage/cloud-shade.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { DUSK } from '../world/mirage/sky.ts';
import { between } from '../world/random.ts';
import { bodyBox, type SmokedHull } from './car-box.ts';
import { FULL_OUTLINE, outlineCorners, PUFF_OUTLINES } from './puff-outlines.ts';
import { puffSheets, type PuffSheets } from './puff-sheets.ts';
import { smokeWisps } from './smoke-wisps.ts';

type Range = readonly [number, number];

export const TYRE_SMOKE = {
  capacity: 900,
  shadows: 240,
  order: 2,
  waitFrames: 60,
  rate: 130,
  push: { from: 0.04, full: 0.42, least: 0.5, still: 23, metre: 2.6 },
  spread: { fast: 42, size: 0.46, life: 0.7, start: 1.35, grow: 1.4, rise: 0.62 },
  contact: [0.1, 0.02],
  cells: { across: 4, down: 4, thin: [15, 11, 3, 7], full: [1, 12, 2, 8, 6, 9, 10, 14, 5, 0, 4, 13] },
  cellShare: 0.985,
  drag: 1.6,
  dry: { life: [0.85, 1.75], carry: [0.92, 0.99], aside: 0.9, out: 1.4, rise: [0.1, 3.4], lift: [0.3, 1.4], start: [0.24, 0.46], end: [1.05, 2.35], few: 1.8, grow: 3.5, alpha: [0.46, 0.66], wisps: 0.35, stretch: [2.1, 1.5], loosen: 1.2, swirl: 1.2, gust: 0.35, thins: 0.8, calms: 4.4 },
  dust: { life: [0.38, 0.85], carry: [0.6, 0.92], aside: 1.6, out: 1.6, rise: [0.3, 2.4], lift: [-3, -0.5], start: [0.14, 0.3], end: [0.6, 1.4], few: 1.6, grow: 5, alpha: [0.65, 0.92], wisps: 0.6, stretch: [2.3, 1.2], loosen: 3, swirl: 0.4, gust: 0.8, thins: 0.4, calms: 3 },
  soil: { life: [0.7, 1.6], carry: [0.55, 0.92], aside: 1.5, out: 3.2, rise: [0.2, 1.7], lift: [-0.8, 0.6], start: [0.42, 0.8], end: [1.9, 3.6], few: 1.3, grow: 3.6, alpha: [0.5, 0.8], wisps: 0.25, stretch: [1.7, 1.2], loosen: 1.4, swirl: 0.6, gust: 0.7, thins: 0.35, calms: 1.6, stones: 0.8 },
  dusty: { more: 0.7, over: [10, 30], tint: [0.64, 0.6, 0.555], earth: [1.22, 0.86, 0.5] },
  wet: { life: [0.42, 0.95], carry: [0.62, 0.88], aside: 1.7, out: 0, rise: [1, 5.8], lift: [-6.5, -3], start: [0.13, 0.3], end: [0.7, 1.75], few: 1.4, grow: 4.2, alpha: [0.26, 0.52], wisps: 0.5, stretch: [3, 1.4], loosen: 2, swirl: 0.25, gust: 0.9, thins: 0.55, calms: 1.6 },
  mist: { life: [0.5, 1.1], carry: [0.72, 0.92], aside: 1, out: 0.5, rise: [0.2, 1.4], lift: [-0.7, 0.2], start: [0.3, 0.5], end: [1.3, 2.4], few: 1.3, grow: 3.6, alpha: [0.05, 0.14], wisps: 0.4, stretch: [2.6, 1], loosen: 2.2, swirl: 0.5, gust: 0.6, thins: 0.35, calms: 3 },
  soaked: { over: [0.04, 0.4], more: 0.7, vapour: [1, 0.14], sheets: [7, 21], stays: 0.1, fewer: [0.4, 0.1], fast: [20, 64] },
  rival: { rise: 0.6, alpha: 0.55 },
  drop: { each: 3, life: [0.12, 0.32], carry: [0.55, 0.95], aside: 1.6, rise: [0.8, 4.4], wide: [0.006, 0.014], alpha: [0.16, 0.4], shutter: 0.01, least: 0.0008, drag: 0.5, falls: -9.8, light: 0.85, glint: 1.6 },
  crumb: { each: 0.4, life: [0.14, 0.4], carry: [0.5, 0.94], aside: 2.4, rise: [0.6, 3.8], wide: [0.008, 0.02], alpha: [0.55, 0.95], dark: 0.05 },
  older: { life: [0.75, 1.25] },
  lean: [-0.06, 0.3],
  wraps: { beside: [-0.08, 0.26], ahead: [-0.12, 0.26] },
  mixed: { up: 0.6180339887, big: 0.4142135624, face: 0.3090169944, loose: 0.1 },
  turning: { over: [0.1, 0.8], pace: 2.6, along: 0.7, loose: 1.2, up: [0.55, 1.3, 1], side: 0.8 },
  gust: { waves: [[43, 0], [67, 1.3], [23, 0.4]], most: 1.15, apart: 0.37 },
  streams: [6, 30],
  sit: 0.27,
  steepest: 0.2,
  turn: [-0.8, 0.8],
  appear: 0.055,
  fades: 0.28,
  worn: 0.52,
  ragged: 0.06,
  wear: [0.1, 0.4],
  trim: 0.06,
  soft: { blur: { dry: 0.1, wet: 2.2 }, rim: 0.75, feather: { born: 0.7, old: 0.36 }, ground: 0.24, even: { day: 0.02, dark: 0.4 } },
  nearFade: { player: [0.5, 1.5], haze: [0.7, 2.2], rival: [2, 5], puff: [0.6, 2.2], widest: 0.52, veil: 1 },
  back: { least: 0.08, most: 0.92, thick: { day: 5.5, dark: 3 }, sides: 1.24 },
  billow: { along: 0.12, aside: 0.05, across: 0.4, axis: 0.3, slant: 0.25, boils: 0.09, loose: 0.012, piled: 0.45, keeps: 0.96, wheel: 0.31, warp: 0.05, full: 0.92, tear: 0.66, tears: { born: 0.7, opens: 2.2 }, soft: 0.2, thin: { born: 0.92, wet: 0.65, opens: 1.5, least: 0.4, most: 1.3 }, swells: 0.4, small: { times: 2.7, apart: 0.37, born: 0.55, old: 0.32 }, fold: [0.42, 0.9], relief: 1.28, round: 0.12, least: 0.4, crease: [0.74, 1.14], skyward: [0.92, 0.14], under: [0.52, 0.48, 0.44], sky: [0.76, 1.16], calms: { old: 0.9, dark: 0.05, wet: 0.65 }, smooth: { at: 1, wet: 0.75 }, held: 0.38 },
  thinning: { per: 1.9, least: 0.2 },
  shadow: { every: 5, alpha: 0.5, wide: 1.25, lift: 0.045, blur: 3.4, low: [0.1, 1.9], colour: [0.023, 0.026, 0.031], furthest: 3.2 },
  high: { metres: [0, 0.9], share: { dry: 0.5, wet: 0.75 } },
  side: { level: 0.06, up: 0.62, sun: 0.22, loose: 0.22, plain: 0.6, own: 0.4, tall: 0.66, near: 0.36, shaded: 0.14, sunlit: 1.8, dim: 0.8, open: 1.16 },
  day: { key: [1.3, 1.12, 0.9], way: DUSK.sun, air: [0.155, 0.173, 0.194], sky: 0.7, ahead: 1 },
  through: { ahead: 5, strength: 1.5, dims: 2.6 },
  shade: { low: [-0.95, 0.05, -1], high: [0.95, 0.8, 0.95], soft: 0.4, left: 0.36 },
  night: { key: [0.28, 0.26, 0.228], way: [0.2, 0.94, -0.28], air: [0.044, 0.048, 0.056] },
  spray: { key: [0.27, 0.262, 0.243], air: [0.07, 0.072, 0.074], tail: 0.55, threads: { along: 0.8, across: 3.1, from: 0.34, to: 0.8, least: 0.12, most: 1.3 }, worn: 0.35, margin: 0.1 },
  tail: { at: [0, 0.74, -2.3], colour: [0.34, 0.08, 0.025], reach: 0.75, smoke: 0.6, day: 0.3, rest: 0.45 },
  spare: {
    cars: 4, soft: 0.25, least: 0.0001, player: [2.4, 6], rival: [1.3, 2.8], round: [0.92, 1.3],
    boxes: [
      { low: [-1.2, 0.22, -1.76], high: [1.2, 0.98, 1.95] },
      { low: [-0.78, 0.22, 1.8], high: [0.78, 0.8, 2.42] },
      { low: [-1.03, 0.17, -2.22], high: [1.03, 1.05, -1.2] },
      { low: [-0.82, 0.6, -1.9], high: [0.82, 1.27, 1] },
      { low: [-1.27, 0.14, -1.72], high: [1.27, 0.65, 1.72] },
    ],
  },
  cut: { puff: 0.004, shown: 0.004, faint: 0.016 },
} as const;

export type RoadBend = (x: number, z: number, near: number, into: THREE.Matrix4) => number;

export interface BentRoad {
  readonly under: RoadBend;
  readonly station: number;
  readonly soaks: number;
}

export interface TyrePuff {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly ground: number;
  readonly thick: number;
  readonly late: number;
  readonly car: number;
  readonly haze?: boolean;
  readonly soil?: boolean;
  readonly bent?: BentRoad | undefined;
}

export interface TyreSmokeFrame {
  readonly car: THREE.Matrix4;
  readonly vx: number;
  readonly vz: number;
  readonly daylight: number;
  readonly braking: number;
  readonly wet?: number;
}

export interface TyreSmoke {
  readonly object: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly ready: boolean;
  readonly count: number;
  readonly shaded: number;
  puff(from: TyrePuff): void;
  follow(car: number, root: THREE.Matrix4, hull: SmokedHull): void;
  update(dt: number, frame: TyreSmokeFrame): void;
  clear(): void;
}

const { soft, back, billow, high, day, night, spray, tail, cut, spare, side, drop, crumb, shade, dusty, nearFade, shadow, thinning, through } = TYRE_SMOKE;
const span = (range: Range): string => `vec2(${range.map(number).join(', ')})`;
const unit = (way: readonly [number, number, number]): string => vector(new THREE.Vector3(...way).normalize().toArray());
const { halfWidth, tall, front, rear } = carHull('player'), boxed = ([x, y, z]: readonly [number, number, number]): string => vector([x, y, z - (front + rear) / 2]);
const FITTED = { from: Number((PUFF_OUTLINES.shown + TYRE_SMOKE.wear[0] + (1 - billow.full) * billow.tear - TYRE_SMOKE.trim).toFixed(4)), per: Number((1 / (PUFF_OUTLINES.left - PUFF_OUTLINES.shown)).toFixed(4)) } as const;
const PER_ACROSS = Number((1 / billow.across).toFixed(4));
const SUN = { x: day.way[0], y: day.way[1], z: day.way[2] } as const, SUNWARD = [day.way[0], day.way[2]].map((part) => Number((part / Math.hypot(day.way[0], day.way[2])).toFixed(4)));
const VARYINGS = 'varying vec4 vAt; varying vec3 vRay; varying vec4 vPuff; varying vec3 vKey; varying vec4 vTail; varying vec3 vPlayer; varying vec3 vPlayerRay; varying vec4 vOwn; varying vec3 vOwnRay; varying vec4 vKind; varying vec4 vSky; varying vec3 vSunWay; varying vec4 vLump;';

const VERTEX = `attribute vec4 aPlace; attribute vec4 aLook; attribute vec4 aFrom; attribute vec4 aFlow; attribute vec4 aTrail; attribute vec3 aUp;
uniform mat4 uCars[${spare.cars}]; uniform vec4 uOutline[${PUFF_OUTLINES.edges.length * FULL_OUTLINE.length}]; uniform vec3 uTail; uniform float uDark;
${VARYINGS}
${CLOUD_SHADE_GLSL}
vec3 turnedInto(vec3 way, float c, float s){ return vec3(c * way.x + s * way.y, c * way.y - s * way.x, way.z); }
void main(){
  vec3 ahead = normalize(aFlow.xyz - aUp * dot(aFlow.xyz, aUp) + vec3(${number(spare.least)}, 0.0, 0.0)), beside = cross(aUp, ahead);
  if (aFrom.w > 1.5) {
    float turn = cos(aLook.y), lean = sin(aLook.y);
    vec2 laid = vec2(turn * position.x - lean * position.y, lean * position.x + turn * position.y);
    vec3 spot = aPlace.xyz + (beside * laid.x + vec3(ahead.x, aFlow.y, ahead.z) * laid.y * (1.0 + aFlow.w)) * aPlace.w * 0.5;
    gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
    vAt = vec4((vec2(mod(aLook.x, 4.0), floor(aLook.x * 0.25)) + 0.5 + vec2(position.x, -position.y) * ${number(0.5 * TYRE_SMOKE.cellShare)}) * 0.25, position.xy);
    vPuff = vec4(aLook.z, 0.0, 1.0, 1.0); vKind = vec4(0.0, 2.0, 0.0, 1.0);
    vTail = vOwn = vLump = vSky = vec4(0.0); vRay = vKey = vPlayer = vPlayerRay = vOwnRay = vSunWay = vec3(0.0);
    return;
  }
  float away = -(viewMatrix * vec4(aPlace.xyz, 1.0)).z, veil = min(max(1.0 - abs(2.0 * abs(aFrom.w) - 1.0), 0.0) + aFrom.z * ${number(1 / TYRE_SMOKE.soaked.stays)}, 1.0), shown = aLook.z * mix(clamp((away - veil * aPlace.w * ${number(nearFade.veil)} - ${number(nearFade.puff[0])}) * ${number(1 / (nearFade.puff[1] - nearFade.puff[0]))}, 0.0, 1.0), 1.0, aFrom.z) - ${number(cut.faint)};
  if (shown <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAt = vPuff = vTail = vOwn = vLump = vKind = vSky = vec4(0.0); vRay = vKey = vPlayer = vPlayerRay = vOwnRay = vSunWay = vec3(0.0);
    return;
  }
  float wide = mix(min(aPlace.w, max(away, ${number(nearFade.puff[0])}) * ${number(nearFade.widest)}), aPlace.w, aFrom.z), c = cos(aLook.y), s = sin(aLook.y), size = mix(wide, max(wide, away * ${number(drop.least * 2)}), max(aFrom.w, 0.0));
  vec3 middle = aPlace.xyz - aUp * ((dot(aPlace.xyz, aUp) - aFrom.x) * (1.0 - wide / aPlace.w));
  vec4 edge = uOutline[int(aLook.x + 0.5) * ${FULL_OUTLINE.length} + int(position.z + 0.5)];
  vec2 turned = aFrom.w > 0.5 ? position.xy : clamp(mix(edge.xy, edge.zw, clamp((aLook.w - ${number(FITTED.from)}) * ${number(FITTED.per)}, 0.0, 1.0)) * (1.0 + aFrom.z * ${number(spray.margin)}), -1.0, 1.0), corner = vec2(c * turned.x - s * turned.y, s * turned.x + c * turned.y);
  vec3 flow = aFlow.xyz * wide / size, centre = middle - flow * size * 0.5, sight = centre - cameraPosition;
  sight /= max(length(sight), ${number(spare.least)});
  vec3 right = normalize(cross(sight, aUp) + vec3(${number(spare.least)}, 0.0, 0.0)), over = cross(right, sight);
  mat3 seen = mat3(right.x, over.x, -sight.x, right.y, over.y, -sight.y, right.z, over.z, -sight.z);
  vec2 drawn = (seen * flow).xy;
  corner += drawn * dot(corner, drawn) / max(length(drawn), ${number(spare.least)});
  vec3 place = centre + (right * corner.x + over * corner.y) * size * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  mat4 own = uCars[int(aFrom.y + 0.5)];
  vRay = place - cameraPosition;
  vPlayer = (uCars[0] * vec4(place, 1.0)).xyz;
  vPlayerRay = mat3(uCars[0]) * vRay;
  vOwn = vec4((own * vec4(place, 1.0)).xyz, min(aFrom.y, 1.0));
  vOwnRay = mat3(own) * vRay;
  vAt = vec4((vec2(mod(aLook.x, 4.0), floor(aLook.x * 0.25)) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * TYRE_SMOKE.cellShare)}) * 0.25, turned);
  float above = dot(place, aUp) - aFrom.x;
  vPuff = vec4(shown * wide / size * mix(mix(${number(thinning.least)}, 1.0, exp(-max(above, 0.0) * ${number(thinning.per)})), 1.0, max(aFrom.z, max(aFrom.w, 0.0))), aLook.w, above / (size * ${number(soft.ground)}), mix(mix(${number(high.share.dry)}, ${number(high.share.wet)}, aFrom.z), 1.0, smoothstep(${high.metres.map(number).join(', ')}, above)) * mix(cloudSun(place, ${unit(day.way)}), 1.0, uDark));
  vSunWay = mat3(own) * ${unit(day.way)};
  vec3 sun = seen * normalize(mix(${unit(day.way)}, ${unit(night.way)}, uDark));
  vKey = turnedInto(normalize(vec3(sun.xy, sun.z * mix(${number(day.ahead)}, 1.0, uDark))), c, s);
  vec3 off = place - middle, seat = middle - cameraPosition, face = seat - ahead * dot(seat, ahead);
  float sheet = dot(vRay, face) / max(dot(face, face), ${number(spare.least)});
  vec2 axis = vec2(dot(seat, beside) - aTrail.z, aFrom.x + ${number(billow.axis)} - dot(cameraPosition, aUp));
  axis /= max(length(axis), ${number(spare.least)});
  vSky = vec4(turnedInto(seen[1], c, s), -axis.x);
  vKind = vec4(aFrom.z, aFrom.w, aFlow.w * ${number(side.own)} + (above * ${number(side.tall)} + dot(off.xz, ${vector(SUNWARD)}) * ${number(side.near)}) / size, sheet);
  vec3 light = normalize(mix(${unit(day.way)}, ${unit(night.way)}, uDark));
  vec3 runs = ahead * aTrail.y + beside * ${number(billow.aside)}, rises = (aUp * axis.x - beside * axis.y) * ${number(billow.across)};
  vLump = vec4(sheet * (aTrail.x + aTrail.z * ${number(billow.aside)} - dot(seat, runs)) + dot(vRay, runs), sheet * (aTrail.w + ((dot(middle, aUp) - aFrom.x) * axis.x - aTrail.z * axis.y) * ${number(billow.across)} - dot(seat, rises)) + dot(vRay, rises), (dot(light, ahead) * ${number(billow.along)} + dot(light, beside) * ${number(billow.aside)}) * ${number(PER_ACROSS)}, -dot(light, rises) * ${number(PER_ACROSS)});
  vec3 way = uTail - place;
  float metres = length(way);
  vTail = vec4(turnedInto(seen * (way / max(metres, 0.01)), c, s), 1.0 / (1.0 + metres * metres / ${number(Number((tail.reach ** 2).toFixed(4)))}));
}`;

const FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tLumps; uniform float uDark; uniform float uGlow;
${VARYINGS}
float sixWay(vec3 way, vec3 near, vec3 far){
  vec3 up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
float sunLeft(vec3 from, vec3 ray){
  ray = mix(ray, vec3(${number(spare.least)}), lessThan(abs(ray), vec3(${number(spare.least)})));
  vec3 one = (${vector(shade.low)} - from) / ray, two = (${vector(shade.high)} - from) / ray, first = min(one, two), last = max(one, two);
  return mix(1.0, ${number(shade.left)}, smoothstep(0.0, ${number(shade.soft)}, min(min(last.x, last.y), last.z) - max(max(max(first.x, first.y), first.z), 0.0)));
}
float insideBox(vec3 from, vec3 turn, vec3 way, vec3 pair, vec2 near, vec3 low, vec3 high){
  vec3 one = (low - from) * turn, two = (high - from) * turn, first = min(one, two), last = max(one, two);
  vec3 deep = min(min((last.yzx - first) * pair, (last - first.yzx) * pair), last * way);
  return smoothstep(0.0, ${number(spare.soft)}, min(min(deep.x, deep.y), deep.z)) * (1.0 - smoothstep(near.x, near.y, max(max(max(first.x, first.y), first.z), 0.0)));
}
float besideCar(vec3 from, vec3 ray, vec2 near){
  from *= ${vector([halfWidth, tall, (front - rear) / 2])};
  ray *= ${vector([halfWidth, tall, (front - rear) / 2])};
  ray = mix(ray, vec3(${number(spare.least)}), lessThan(abs(ray), vec3(${number(spare.least)})));
  vec3 turn = 1.0 / ray, way = abs(ray), pair = way * way.yzx / (way + way.yzx);
  float cut = 0.0;
  ${spare.boxes.map(({ low, high: top }) => `cut = max(cut, insideBox(from, turn, way, pair, near, ${boxed(low)}, ${boxed(top)}));`).join('\n  ')}
  return 1.0 - cut;
}
float besideRival(vec3 from, vec3 ray, vec2 near){
  from.y = from.y * 2.0 - 1.0;
  ray.y *= 2.0;
  float along = max(-dot(from, ray) / max(dot(ray, ray), ${number(spare.least)}), 0.0);
  vec3 past = from + ray * along;
  past *= past;
  return mix(1.0, smoothstep(${spare.round.map(number).join(', ')}, sqrt(length(past))), 1.0 - smoothstep(near.x, near.y, along));
}
void main(){
  float outward = length(vAt.zw), bead = max(1.0 - outward * outward, 0.0), blur = mix(${number(soft.blur.dry)}, ${number(soft.blur.wet)}, vKind.x);
  vec4 near = texture2D(tLight, vAt.xy, vKind.y > 1.5 ? ${number(shadow.blur)} : blur);
  vec2 lies = vLump.xy / max(vKind.w, ${number(billow.slant)});
  lies = mix(lies + (near.rg - 0.5) * ${number(billow.warp)}, lies * ${span([spray.threads.along, spray.threads.across])}, smoothstep(${number(TYRE_SMOKE.soaked.stays)}, 1.0, vKind.x));
  vec4 lump = mix(texture2D(tLumps, lies, ${number(billow.soft)}), texture2D(tLumps, lies * ${number(billow.small.times)} + ${number(billow.small.apart)}, ${number(billow.soft)}), mix(${number(billow.small.born)}, ${number(billow.small.old)}, min(vPuff.y * ${number(billow.thin.opens)}, 1.0)));
  if (vKind.y > 1.5) {
    float dim = near.a * bead * vPuff.x;
    if (dim < ${number(cut.shown)}) discard;
    gl_FragColor = vec4(${vector(shadow.colour)}, dim);
    return;
  }
  near.a *= (1.0 - smoothstep(${number(soft.rim)}, 1.0, outward)) * smoothstep(0.0, mix(mix(${number(soft.feather.born)}, ${number(soft.feather.old)}, min(vPuff.y * ${number(billow.thin.opens)}, 1.0)), 1.0, vKind.x), bead);
  float drop = max(vKind.y, 0.0);
  near = mix(near, vec4(vec3(${number(drop.light)}), bead * sqrt(bead)), drop);
  vec2 shade = mix(clamp(${number(back.sides)} - near.rg, 0.0, 1.0), vec2(${number(drop.light)}), drop);
  float shape = (1.0 - vPuff.y * ${number(billow.calms.old)}) * (1.0 - uDark * ${number(billow.calms.dark)}) * (1.0 - vKind.x * ${number(billow.calms.wet)});
  vec2 bump = (lump.gb * 2.0 - 1.0) * shape;
  float fold = mix(mix(0.5, smoothstep(${billow.fold.map(number).join(', ')}, lump.r), shape), 1.0, drop), rough = mix(mix(lump.r, lump.a, ${number(billow.swells)}), ${number(billow.smooth.at)}, vKind.x * ${number(billow.smooth.wet)}), torn = vPuff.y + (${number(billow.full)} - rough) * ${number(billow.tear)} * mix(${number(billow.tears.born)}, 1.0, min(vPuff.y * ${number(billow.tears.opens)}, 1.0)) * (1.0 - drop);
  if (near.a < ${number(cut.puff)}) discard;
  float metres = length(vRay);
  vec2 lens = mix(${span(nearFade.player)}, ${span(nearFade.haze)}, max(vKind.x, 1.0 - abs(2.0 * abs(vKind.y) - 1.0)));
  float alpha = min(near.a * mix(mix(max(mix(${number(billow.thin.born)}, ${number(billow.thin.wet)}, vKind.x) - vPuff.y * ${number(billow.thin.opens)}, ${number(billow.thin.least)}), ${number(billow.thin.most)}, rough), 1.0, max(drop, vKind.x * ${number(billow.smooth.wet)})), 1.0) * smoothstep(torn - ${number(TYRE_SMOKE.wear[0])}, torn + ${number(TYRE_SMOKE.wear[1])}, near.a) * vPuff.x * smoothstep(0.0, 1.0, vPuff.z) * mix(smoothstep(lens.x, lens.y, metres), smoothstep(${nearFade.rival.map(number).join(', ')}, metres), vOwn.w);
  alpha *= mix(1.0, mix(${number(spray.threads.least)}, ${number(spray.threads.most)}, smoothstep(${number(spray.threads.from)}, ${number(spray.threads.to)}, lump.r)), vKind.x * (1.0 - drop));
  if (alpha < ${number(cut.shown)}) discard;
  vec3 far = vec3(shade, ${number(back.least)} + ${number(back.most)} * exp(-near.a * mix(${number(back.thick.day)}, ${number(back.thick.dark)}, uDark)));
  float even = (near.r + near.g + near.b + shade.r + shade.g) * 0.2;
  vec3 key = mix(${vector(day.key)}, mix(${vector(night.key)}, ${vector(spray.key)}, vKind.x), uDark), air = mix(${vector(day.air)}, mix(${vector(night.air)}, ${vector(spray.air)}, vKind.x), uDark);
  float facing = mix(clamp(vKind.z, 0.0, 1.0), 0.5, vKind.x);
  float relief = mix(max(1.0 + dot(bump, vLump.zw) * ${number(billow.relief)} + dot(vAt.zw, vKey.xy) * ${number(billow.round)}, ${number(billow.least)}) * mix(${span(billow.crease).slice(5, -1)}, fold), 1.0, drop), skyward = clamp(0.5 + bump.y * vSky.w * ${number(billow.skyward[0])} + dot(vAt.zw, vSky.xy) * ${number(billow.skyward[1])}, 0.0, 1.0);
  vec3 open = mix(mix(${vector(billow.under)}, vec3(1.0), skyward) * mix(${span(billow.sky).slice(5, -1)}, fold), vec3(1.0), drop);
  vec3 light = key * mix(mix(${number(side.shaded)}, ${number(side.sunlit)}, facing), 1.0, uDark) * relief * mix(sixWay(vKey, near.rgb, far), even, mix(${number(soft.even.day)}, ${number(soft.even.dark)}, uDark)) * vPuff.w * (uDark < 1.0 ? mix(sunLeft(vOwn.xyz, vSunWay), 1.0, uDark) : 1.0) + air * mix(mix(${number(side.dim)}, ${number(side.open)}, facing), 1.0, uDark) * open * mix(even, sixWay(vSky.xyz, near.rgb, far), ${number(day.sky)} * (1.0 - uDark));
  light += key * ${number(through.strength)} * pow(max(dot(vRay, ${unit(day.way)}) / metres, 0.0), ${number(through.ahead)}) * exp(-near.a * rough * ${number(through.dims)}) * vPuff.w * (1.0 - uDark) * (1.0 - drop);
  light += ${vector(tail.colour)} * uGlow * vTail.w * mix(vTail.w * ${number(tail.smoke)}, ${number(spray.tail)}, vKind.x) * (0.3 * even + 0.7 * sixWay(vTail.xyz, near.rgb, far));
  light *= mix(mix(vec3(1.0), mix(${vector(dusty.tint)}, ${vector(dusty.earth)}, clamp(-2.0 * vKind.y - 2.0, 0.0, 1.0)), clamp(-vKind.y, 0.0, 1.0)), vec3(vKind.x > 0.0 ? ${number(drop.glint)} : ${number(crumb.dark)}), drop);
  light /= 1.0 + light.r * ${number(billow.held)} * (1.0 - uDark) * (1.0 - drop);
  alpha *= besideCar(vPlayer, vPlayerRay / metres, ${span(spare.player)});
  if (vOwn.w > 0.5) alpha *= besideRival(vOwn.xyz, vOwnRay / metres, ${span(spare.rival)});
  gl_FragColor = vec4(light, alpha);
}`;

export const CLEARS_SHADE = { blendEquationAlpha: THREE.ReverseSubtractEquation, blendSrcAlpha: THREE.OneFactor } as const;

const pick = ([low, highest]: Range): number => between(Math.random, low, highest);
const around = (most: number): number => between(Math.random, -most, most);
const mixedIn = (nth: number, step: number): number => clamp((nth * step) % 1 + around(TYRE_SMOKE.mixed.loose), 0, 1);
export function pictureAt(face: number, wisps: number): number {
  const { thin, full } = TYRE_SMOKE.cells, [from, share] = face < wisps ? [thin, face / wisps] : [full, (face - wisps) / (1 - wisps)];
  return from[Math.min(Math.floor(share * from.length), from.length - 1)] ?? 0;
}
const blend = (dry: Range, wet: Range, share: number): number => between(Math.random, lerp(dry[0], wet[0], share), lerp(dry[1], wet[1], share));

const KIND = { shadow: 2, drop: 1, smoke: 0, haze: -0.5, dust: -1, soil: -1.5 } as const;
type PuffKind = (typeof KIND)[Exclude<keyof typeof KIND, 'shadow'>];
type DrySheet = typeof TYRE_SMOKE.dry | typeof TYRE_SMOKE.dust | typeof TYRE_SMOKE.soil | typeof TYRE_SMOKE.mist;

interface Living {
  readonly kind: PuffKind;
  readonly wet: number;
  readonly car: number;
  readonly life: number;
  readonly start: number;
  readonly end: number;
  readonly grow: number;
  readonly alpha: number;
  readonly cell: number;
  readonly angle: number;
  readonly turn: number;
  readonly lift: number;
  readonly swirl: number;
  readonly phase: number;
  readonly way: Range;
  readonly lean: number;
  readonly stretch: Range;
  readonly loosen: number;
  readonly thins: number;
  readonly calms: number;
  readonly lit: number;
  readonly torn: number;
  readonly run: number;
  readonly across: number;
  readonly bornX: number;
  readonly bornZ: number;
  readonly casts: boolean;
  readonly under: RoadBend | null;
  station: number;
  fresh: boolean;
  age: number;
  size: number;
  ground: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface SmokePush {
  readonly rate: number;
  readonly thick: number;
}

export function rearSmoke(demand: number, speed: number): SmokePush {
  const { from, full, least, still, metre } = TYRE_SMOKE.push, share = smoothstep(from, full, demand);
  return share > 0 ? { rate: Math.min(TYRE_SMOKE.rate, still + metre * speed) * lerp(least, 1, share), thick: Math.sqrt(share) } : { rate: 0, thick: 0 };
}

export const wetShare = (speed: number, wet: number): number => 1 - wet * lerp(...TYRE_SMOKE.soaked.fewer, smoothstep(...TYRE_SMOKE.soaked.fast, speed));
export const dustShare = (speed: number, wet: number): number => TYRE_SMOKE.dusty.more * (1 - wet) * smoothstep(...TYRE_SMOKE.dusty.over, speed);
export const puffSize = (start: number, end: number, age: number, grow: number = TYRE_SMOKE.dry.grow): number => end + (start - end) * Math.exp(-grow * age);
export const wornShare = (worn: number): number => clamp((worn - FITTED.from) * FITTED.per, 0, 1);
export const puffAlpha = (alpha: number, age: number, life: number): number => alpha * clamp(age / TYRE_SMOKE.appear, 0, 1) * (1 - smoothstep(TYRE_SMOKE.fades, 1, age / life));
export const stretchAt = ([born, later]: Range, loosen: number, age: number): number => later + (born - later) * Math.exp(-loosen * age);

export function gustAt(seconds: number, share: number = TYRE_SMOKE.dry.gust): number {
  const { waves } = TYRE_SMOKE.gust;
  return 1 + share * waves.reduce((sum, [pace, turn]) => sum + Math.sin(seconds * pace + turn), 0) / waves.length;
}

interface Moment {
  readonly seconds: number;
  readonly run: number;
}

function sheetOf({ x, y, z, vx, vz, ground, thick, late, car, bent }: TyrePuff, wet: number, { seconds, run }: Moment, nth: number, [outX, outZ]: Range, kind: PuffKind = KIND.smoke, dry: DrySheet = kind === KIND.smoke ? TYRE_SMOKE.dry : TYRE_SMOKE.dust): Living {
  const { wet: sheet, spread, older, gust, turning, streams, rival, mixed } = TYRE_SMOKE, calm = car > 0 ? wet : 0, share = (from: 'aside' | 'out' | 'few' | 'grow' | 'wisps' | 'loosen' | 'swirl' | 'gust' | 'thins' | 'calms'): number => lerp(dry[from], sheet[from], wet);
  const speed = Math.hypot(vx, vz), moving = smoothstep(0, spread.fast, speed), drawn = smoothstep(...streams, speed), dense = gustAt(seconds, share('gust')), big = clamp(mixedIn(nth, mixed.big) ** share('few') * Math.min(gust.most, dense), 0, 1), carry = blend(dry.carry, sheet.carry, wet), aside = share('aside'), out = share('out'), [offX, up, offZ] = [around(1), mixedIn(nth, mixed.up), around(1)];
  const ways = { vx: vx * carry + offX * aside + outX * out, vy: lerp(lerp(dry.rise[0], sheet.rise[0], wet), lerp(dry.rise[1], sheet.rise[1], wet), up) * lerp(1, rival.rise, calm) * lerp(1, spread.rise, moving * (1 - wet)), vz: vz * carry + offZ * aside + outZ * out }, start = blend(dry.start, sheet.start, wet) * lerp(1, spread.start, moving * (1 - wet)), face = (nth * mixed.face) % 1, wisps = share('wisps');
  const wraps = kind === KIND.haze ? 0 : 1, beside = pick(TYRE_SMOKE.wraps.beside) * wraps, before = pick(TYRE_SMOKE.wraps.ahead) * wraps / Math.max(speed, 1);
  return {
    ...ways, x: x + outX * beside + vx * before + ways.vx * late, y: y + ways.vy * late, z: z + outZ * beside + vz * before + ways.vz * late, kind, wet, car, ground, fresh: true, age: late, size: start, start,
    end: lerp(lerp(dry.end[0], sheet.end[0], wet), lerp(dry.end[1], sheet.end[1], wet), big) * lerp(spread.size, 1, moving), grow: share('grow') * lerp(1, spread.grow, moving * (1 - wet)),
    life: blend(dry.life, sheet.life, wet) * lerp(...older.life, big) * lerp(spread.life, 1, moving), alpha: clamp(blend(dry.alpha, sheet.alpha, wet) * dense * thick * lerp(1, rival.alpha, calm), 0, 1),
    cell: pictureAt(face, wisps), angle: Math.random() * Math.PI * 2, turn: pick(TYRE_SMOKE.turn), lift: blend(dry.lift, sheet.lift, wet), swirl: share('swirl'), phase: (x + z) * turning.along + Math.random() * turning.loose,
    way: [vx / Math.max(speed, 1), vz / Math.max(speed, 1)], lean: pick(TYRE_SMOKE.lean) * (1 - wet), stretch: [lerp(dry.stretch[0], sheet.stretch[0], wet) * drawn, lerp(dry.stretch[1], sheet.stretch[1], wet) * drawn], loosen: share('loosen'), thins: share('thins'), calms: share('calms'),
    lit: clamp(side.level + (up * 2 - 1) * side.up + (offX * day.way[0] + offZ * day.way[2]) * side.sun + around(side.loose), 0, 1), torn: kind === KIND.haze || face < wisps ? 0 : TYRE_SMOKE.ragged * Math.max(1 - wet / TYRE_SMOKE.soaked.stays, 0),
    run: ((run - speed * late + before * speed / billow.piled) * billow.along + around(billow.loose)) % 1, across: speed > 0 ? Math.sign(outX * vz - outZ * vx) * billow.wheel : 0, bornX: x, bornZ: z, casts: kind === KIND.smoke && !bent && nth % shadow.every === 0 && wet < TYRE_SMOKE.soaked.stays, under: bent?.under ?? null, station: bent?.station ?? 0,
  };
}

function flungOf({ x, y, z, vx, vz, ground, thick, late, car, bent }: TyrePuff, wet: number, bit: typeof drop | typeof crumb): Living {
  const carry = pick(bit.carry), wide = pick(bit.wide), ways = { vx: vx * carry + around(bit.aside), vy: pick(bit.rise), vz: vz * carry + around(bit.aside) };
  return {
    ...ways, x: x + ways.vx * late, y: y + ways.vy * late, z: z + ways.vz * late, kind: KIND.drop, wet, car, ground, fresh: true, age: late, size: wide, start: wide, end: wide, grow: 0, life: Math.min(pick(bit.life), -2 * ways.vy / drop.falls),
    alpha: pick(bit.alpha) * thick, cell: 0, angle: 0, turn: 0, lift: drop.falls, swirl: 0, phase: 0, way: [0, 0], lean: 0, stretch: [0, 0], loosen: 0, thins: 0, calms: drop.drag, lit: side.plain, torn: 0, run: 0, across: 0, bornX: x, bornZ: z, casts: false, under: bent?.under ?? null, station: bent?.station ?? 0,
  };
}

const FLAT: Range = [0, 0];

function roadUnder({ elements: [, x = 0, , , , up = 1, , , , z = 0] }: THREE.Matrix4): Range {
  return up > 0 && Math.hypot(x, z) < up * TYRE_SMOKE.steepest ? [-x / up, -z / up] : FLAT;
}

export function createTyreSmoke(sheets: PuffSheets = puffSheets()): TyreSmoke {
  const { capacity, shadows, soaked, turning, gust } = TYRE_SMOKE, puffs: Living[] = [], geometry = new THREE.InstancedBufferGeometry(), own = new THREE.Vector3(...tail.at);
  const lies = new THREE.Matrix4(), seen = new THREE.Matrix4(), turned = new THREE.Matrix3(), spot = new THREE.Vector3(), flow = new THREE.Vector3(), up = new THREE.Vector3(), ups = new THREE.InstancedBufferAttribute(new Float32Array((capacity + shadows) * 3), 3);
  const each = (name: string): THREE.InstancedBufferAttribute => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array((capacity + shadows) * 4), 4);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const places = each('aPlace'), looks = each('aLook'), froms = each('aFrom'), flows = each('aFlow'), trails = each('aTrail');
  geometry.setAttribute('aUp', ups.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(outlineCorners(FULL_OUTLINE).flatMap(([x, y], i) => [x, y, i])), 3));
  geometry.setIndex(FULL_OUTLINE.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
  geometry.instanceCount = 0;
  const uniforms = { tLight: { value: sheets.softLight }, tLumps: { value: smokeWisps() }, uCars: { value: Array.from({ length: spare.cars }, () => new THREE.Matrix4()) }, uOutline: { value: new Float32Array(PUFF_OUTLINES.edges.flatMap((edges, cell) => {
    const worn = outlineCorners(PUFF_OUTLINES.worn[cell] ?? edges);
    return outlineCorners(edges).flatMap((corner, i) => [...corner, ...worn[i] ?? corner]);
  })) }, uTail: { value: new THREE.Vector3() }, uDark: { value: 1 }, uGlow: { value: 0 } };
  const object = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'tyre smoke', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, ...HOLDS_SHAPE, ...CLEARS_SHADE }));
  object.name = 'tyre smoke';
  object.frustumCulled = false;
  object.renderOrder = TYRE_SMOKE.order;
  object.layers.set(UNREFLECTED_LAYER);
  let frames = 0, seconds = 0, run = 0, wetness = 0, ready = false, smoked = 0, torn = 0, laid = 0, leaning = false;
  const stand = (): void => {
    for (let i = 0; i < ups.count; i++) ups.setXYZ(i, 0, 1, 0);
    ups.clearUpdateRanges();
    ups.needsUpdate = true;
  };
  stand();
  const follow = (car: number, root: THREE.Matrix4, hull: SmokedHull): void => {
    uniforms.uCars.value[car]?.multiplyMatrices(root, bodyBox(hull)).invert();
  };
  const add = (living: Living): void => { if (puffs.length < capacity) puffs.push(living); };
  const outwards = ({ x, y, z, car, bent }: TyrePuff): Range => {
    const box = uniforms.uCars.value[car];
    bent?.under(x, z, bent.station, lies);
    const [rightX = 0, , , , rightY = 0, , , , rightZ = 0, , , , middle = 0] = (box && bent ? seen.multiplyMatrices(box, lies) : box)?.elements ?? [], hand = Math.sign(rightX * x + rightY * y + rightZ * z + middle) / Math.max(Math.hypot(rightX, rightZ), spare.least);
    return [rightX * hand, rightZ * hand];
  };

  const step = (puff: Living, dt: number, keeps: number, [climbX, climbZ]: Range): void => {
    const wide = puff.swirl * smoothstep(...turning.over, puff.age), turn = puff.phase + puff.age * turning.pace, [up, faster, ahead] = turning.up;
    puff.vx *= keeps;
    puff.vy = puff.vy * Math.exp(-puff.calms * dt) + puff.lift * dt;
    puff.vz *= keeps;
    const climbed = (puff.vx * climbX + puff.vz * climbZ) * dt;
    puff.x += (puff.vx + wide * Math.sin(turn)) * dt;
    puff.y += (puff.vy + wide * up * Math.cos(turn * faster + ahead)) * dt + climbed;
    puff.z += (puff.vz + wide * Math.cos(turn * turning.side)) * dt;
    puff.ground += climbed;
  };

  return {
    object,
    get ready() { return ready; },
    get count() { return puffs.length; },
    get shaded() { return laid; },
    follow,
    puff(from) {
      const out = outwards(from), soaking = wetness * (from.bent?.soaks ?? 1), gusts = { seconds: seconds + Math.sign(out[0]) * gust.apart, run };
      if (from.haze) {
        add(sheetOf(from, 0, gusts, torn++, out, KIND.haze));
        return;
      }
      if (from.soil) {
        add(sheetOf(from, 0, gusts, torn++, out, KIND.soil, TYRE_SMOKE.soil));
        if (Math.random() < TYRE_SMOKE.soil.stones) add(flungOf(from, 0, crumb));
        return;
      }
      const speed = Math.hypot(from.vx, from.vz);
      for (let left = drop.each; left > 0; left--) if (Math.random() < soaking) add(flungOf(from, soaking, drop));
      if (Math.random() < crumb.each * (1 - soaking)) add(flungOf(from, 0, crumb));
      if (Math.random() > wetShare(speed, soaking)) return;
      const sheets = smoothstep(...soaked.sheets, speed), misty = Math.random() < soaking * lerp(...soaked.vapour, sheets);
      for (let left = dustShare(speed, soaking); left > Math.random(); left--) add(sheetOf(from, 0, gusts, torn++, out, KIND.dust));
      add(misty ? sheetOf(from, soaking * soaked.stays, gusts, smoked++, out, KIND.smoke, TYRE_SMOKE.mist) : sheetOf(from, soaking, gusts, smoked++, out));
      if (Math.random() < soaking * soaked.more * sheets) add(sheetOf(from, soaking, gusts, smoked++, out));
    },
    update(dt, { car, vx, vz, daylight, braking, wet }) {
      if (++frames === TYRE_SMOKE.waitFrames) void sheets.load().then(() => { ready = true; }, (error: unknown) => console.warn('The tyre smoke keeps its plain look.', error));
      const dark = 1 - clamp(daylight, 0, 1), dryKeeps = Math.exp(-TYRE_SMOKE.drag * dt), dropKeeps = Math.exp(-drop.drag * dt);
      seconds += dt;
      run = (run + Math.hypot(vx, vz) * dt) % (1 / billow.along);
      wetness = wet === undefined ? dark : smoothstep(...soaked.over, wet);
      follow(0, car, carHull('player'));
      if (puffs.length === 0) {
        if (object.visible && canHideEmpty(object)) object.visible = false;
        return;
      }
      const climbs = uniforms.uCars.value.map(roadUnder);
      let kept = 0;
      for (const puff of puffs) {
        if (puff.fresh) puff.fresh = false;
        else {
          puff.age += dt;
          if (puff.age >= puff.life) continue;
          step(puff, dt, puff.kind === KIND.drop ? dropKeeps : dryKeeps, (puff.under ? null : climbs[puff.car]) ?? FLAT);
        }
        puff.size = puffSize(puff.start, puff.end, puff.age, puff.grow);
        puff.y = Math.max(puff.y, puff.ground + puff.size * TYRE_SMOKE.sit);
        puffs[kept++] = puff;
      }
      puffs.length = kept;
      const sunny = shadow.alpha * (1 - dark), [low, tallest] = shadow.low;
      laid = 0;
      const bends = puffs.some(({ under }) => under !== null);
      if (leaning && !bends) stand();
      leaning = bends;
      if (sunny > cut.faint) for (let i = kept - 1; i >= 0 && laid < shadows; i--) {
        const puff = puffs[i];
        if (!puff?.casts) continue;
        const above = Math.max(puff.y - puff.ground, 0), cast = Math.min(above / SUN.y, shadow.furthest), strength = sunny * cloudSunAt(puff.x, puff.ground, puff.z, SUN) * puffAlpha(puff.alpha, puff.age, puff.life) * (1 - smoothstep(low, tallest, above) / 2), [climbX, climbZ] = climbs[puff.car] ?? [0, 0];
        places.setXYZW(laid, puff.x - SUN.x * cast, puff.ground + shadow.lift - (SUN.x * climbX + SUN.z * climbZ) * cast, puff.z - SUN.z * cast, puff.size * shadow.wide);
        looks.setXYZW(laid, puff.cell, puff.angle, strength, 0);
        if (bends) ups.setXYZ(laid, 0, 1, 0);
        froms.setXYZW(laid, puff.ground, puff.car, 0, KIND.shadow);
        flows.setXYZW(laid, puff.way[0], puff.way[0] * climbX + puff.way[1] * climbZ, puff.way[1], stretchAt(puff.stretch, puff.loosen, puff.age));
        trails.setXYZW(laid++, 0, 0, 0, 0);
      }
      puffs.forEach((puff, i) => {
        const into = laid + kept - 1 - i, { age, life, size } = puff;
        const falls = puff.kind === KIND.drop, long = falls ? drop.shutter / size : stretchAt(puff.stretch, puff.loosen, age);
        spot.set(puff.x, puff.y, puff.z);
        if (falls) flow.set(puff.vx - vx, puff.vy, puff.vz - vz).multiplyScalar(long);
        else flow.set(puff.way[0] * long * Math.cos(puff.lean), -long * Math.sin(puff.lean), puff.way[1] * long * Math.cos(puff.lean));
        up.set(0, 1, 0);
        if (puff.under) {
          puff.station = puff.under(puff.x, puff.z, puff.station, lies);
          turned.setFromMatrix4(lies);
          spot.applyMatrix4(lies);
          flow.applyMatrix3(turned);
          up.applyMatrix3(turned);
        }
        if (bends) ups.setXYZ(into, up.x, up.y, up.z);
        places.setXYZW(into, spot.x, spot.y, spot.z, size);
        looks.setXYZW(into, puff.cell, puff.angle + puff.turn * age, puffAlpha(puff.alpha, age, life) * (puff.start / size) ** puff.thins, puff.kind === KIND.drop ? 0 : puff.torn + Math.sqrt(age / life) * TYRE_SMOKE.worn * lerp(1, spray.worn, puff.wet));
        froms.setXYZW(into, puff.under ? up.dot(spot) + puff.ground - puff.y : puff.ground, puff.car, puff.wet, puff.kind);
        flows.setXYZW(into, flow.x, flow.y, flow.z, puff.lit);
        trails.setXYZW(into, puff.run, billow.along / Math.max(1 - billow.keeps * Math.exp(-TYRE_SMOKE.drag * age), billow.piled), (puff.x - puff.bornX) * puff.way[1] - (puff.z - puff.bornZ) * puff.way[0], puff.across + age * billow.boils);
      });
      geometry.instanceCount = laid + kept;
      if (laid + kept > 0) object.visible = true;
      else if (object.visible && canHideEmpty(object)) object.visible = false;
      for (const attribute of bends ? [places, looks, froms, flows, trails, ups] : [places, looks, froms, flows, trails]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, (laid + kept) * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      uniforms.uTail.value.copy(own).applyMatrix4(car);
      uniforms.uDark.value = dark;
      uniforms.uGlow.value = lerp(tail.day, 1, dark) * lerp(tail.rest, 1, clamp(braking, 0, 1));
    },
    clear() {
      puffs.length = laid = 0;
      geometry.instanceCount = 0;
      if (object.visible && canHideEmpty(object)) object.visible = false;
    },
  };
}
