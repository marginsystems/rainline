import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { carHull, type CarHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { between } from '../world/random.ts';
import { puffSheets, type PuffSheets } from './puff-sheets.ts';

type Range = readonly [number, number];

export const TYRE_SMOKE = {
  capacity: 900,
  waitFrames: 60,
  rate: 140,
  push: { from: 0.04, full: 0.42, least: 0.5, slow: 0.2, fast: 62 },
  spread: { fast: 42, size: 0.46, life: 0.72 },
  contact: [0.1, 0.02],
  rush: { over: [18, 54], share: 0.36 },
  cells: { across: 4, down: 4, wisp: 3 },
  cellShare: 0.985,
  drag: 1.6,
  dry: { life: [0.8, 1.7], carry: [0.77, 0.86], aside: 0.9, rise: [0.6, 2.9], lift: [1.2, 3.6], start: [0.3, 0.5], end: [1.2, 3.4], few: 1.8, grow: 3, alpha: [0.28, 0.52], wisps: 0.25, stretch: [2.4, 0.3], loosen: 3, swirl: 0.9, gust: 0.45, thins: 0 },
  wet: { life: [0.42, 0.95], carry: [0.62, 0.88], aside: 1.7, rise: [1, 5.8], lift: [-6.5, -3], start: [0.13, 0.3], end: [0.7, 2], few: 1.4, grow: 4.2, alpha: [0.38, 0.78], wisps: 0.7, stretch: [4.5, 2.1], loosen: 1.7, swirl: 0.25, gust: 0.9, thins: 0.55 },
  soaked: { over: [0.04, 0.4], more: 0.7, vapour: 0.14, thin: 0.6, stays: 0.25 },
  drop: { each: 1, life: [0.12, 0.32], carry: [0.55, 0.95], aside: 1.6, rise: [0.8, 4.4], wide: [0.006, 0.014], alpha: [0.16, 0.4], shutter: 0.01, least: 0.0008, drag: 0.5, falls: -9.8, light: 0.85, glint: 1.6 },
  older: { life: [0.75, 1.25] },
  turning: { over: [0.1, 0.8], pace: 2.6, along: 0.7, loose: 1.2, up: [0.55, 1.3, 1], side: 0.8 },
  gust: { waves: [[19.1, 0], [31.7, 1.3], [11.3, 0.4]], most: 1.15 },
  streams: [6, 30],
  sit: 0.27,
  turn: [-0.8, 0.8],
  appear: 0.045,
  fades: 0.28,
  worn: 0.55,
  wear: [0.4, 0.25],
  flat: 0.2,
  soft: { blur: { dry: 0.5, wet: 0.1 }, rim: 0.8, ground: 0.24, even: { day: 0.35, dark: 0.4 } },
  nearFade: { player: [0.7, 2.2], rival: [2, 5] },
  back: { least: 0.08, most: 0.92, thick: 3 },
  high: { metres: [0, 1.5], share: { dry: 0.36, wet: 0.75 } },
  young: { tint: [0.93, 0.97, 1.03], over: [0.05, 0.5] },
  day: { key: [0.78, 0.745, 0.695], way: [0.55, 0.4, 0.73], air: [0.125, 0.144, 0.172], ahead: 0.4 },
  night: { key: [0.5, 0.47, 0.42], way: [0.2, 0.94, -0.28], air: [0.09, 0.096, 0.11] },
  spray: { key: [0.48, 0.42, 0.32], air: [0.1, 0.097, 0.092], tail: 1.9 },
  tail: { at: [0, 0.74, -2.3], colour: [0.34, 0.08, 0.025], reach: 0.75, day: 0.3, rest: 0.45 },
  spare: {
    cars: 4, behind: 0.3, least: 0.0001, player: [90, 100], rival: [1.3, 2.8], round: [0.92, 1.3],
    boxes: [
      { low: [-0.965, 0.03, -0.849], high: [0.965, 0.69, 0.77] },
      { low: [-0.62, 0.03, 0.77], high: [0.62, 0.6, 0.985] },
      { low: [-0.9, 0.33, -1], high: [0.9, 0.82, -0.849] },
      { low: [-0.72, 0.13, -1], high: [0.72, 0.33, -0.849] },
      { low: [-0.67, 0.69, -0.849], high: [0.67, 0.97, 0.351] },
    ],
  },
  cut: { puff: 0.004, shown: 0.004 },
} as const;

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
}

export type SmokedHull = Pick<CarHull, 'halfWidth' | 'front' | 'rear' | 'tall'>;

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
  puff(from: TyrePuff): void;
  follow(car: number, root: THREE.Matrix4, hull: SmokedHull): void;
  update(dt: number, frame: TyreSmokeFrame): void;
  clear(): void;
}

const { soft, back, high, day, night, spray, tail, cut, spare, young, drop, flat } = TYRE_SMOKE;
const unit = (way: readonly [number, number, number]): string => vector(new THREE.Vector3(...way).normalize().toArray());
const VARYINGS = 'varying vec4 vAt; varying vec3 vRay; varying vec4 vPuff; varying vec3 vKey; varying vec4 vTail; varying vec3 vPlayer; varying vec3 vPlayerRay; varying vec4 vOwn; varying vec3 vOwnRay; varying vec3 vKind;';

const VERTEX = `attribute vec4 aPlace; attribute vec4 aLook; attribute vec4 aFrom; attribute vec4 aFlow;
uniform mat4 uCars[${spare.cars}]; uniform vec3 uTail; uniform float uDark;
${VARYINGS}
vec3 turnedInto(vec3 way, float c, float s){ return vec3(c * way.x + s * way.y, c * way.y - s * way.x, way.z); }
void main(){
  if (aLook.z <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAt = vPuff = vTail = vOwn = vec4(0.0); vRay = vKey = vPlayer = vPlayerRay = vOwnRay = vKind = vec3(0.0);
    return;
  }
  float c = cos(aLook.y), s = sin(aLook.y), away = -(viewMatrix * vec4(aPlace.xyz, 1.0)).z, size = mix(aPlace.w, max(aPlace.w, away * ${number(drop.least * 2)}), aFrom.w);
  vec2 corner = position.xy, turned = vec2(c * corner.x + s * corner.y, c * corner.y - s * corner.x);
  mat3 seen = mat3(viewMatrix);
  vec3 flow = aFlow.xyz * aPlace.w / size;
  vec2 lies = (seen * flow).xy / max(length(flow), ${number(spare.least)});
  lies /= max(length(lies), ${number(flat)});
  vec3 place = aPlace.xyz + (vec3(seen[0].x, seen[1].x, seen[2].x) * corner.x + vec3(seen[0].y, seen[1].y, seen[2].y) * corner.y + flow * (dot(corner, lies) - 1.0)) * size * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  mat4 own = uCars[int(aFrom.y + 0.5)];
  vRay = place - cameraPosition;
  vPlayer = (uCars[0] * vec4(place, 1.0)).xyz;
  vPlayerRay = mat3(uCars[0]) * vRay;
  vOwn = vec4((own * vec4(place, 1.0)).xyz, min(aFrom.y, 1.0));
  vOwnRay = mat3(own) * vRay;
  vAt = vec4((vec2(mod(aLook.x, 4.0), floor(aLook.x * 0.25)) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * TYRE_SMOKE.cellShare)}) * 0.25, turned);
  float above = place.y - aFrom.x;
  vPuff = vec4(aLook.z * aPlace.w / size, aLook.w, above / (size * ${number(soft.ground)}), mix(mix(${number(high.share.dry)}, ${number(high.share.wet)}, aFrom.z), 1.0, smoothstep(${high.metres.map(number).join(', ')}, above)));
  vKind = vec3(aFrom.z, aFrom.w, aFlow.w);
  vec3 sun = seen * normalize(mix(${unit(day.way)}, ${unit(night.way)}, uDark));
  vKey = turnedInto(normalize(vec3(sun.xy, sun.z * mix(${number(day.ahead)}, 1.0, uDark))), c, s);
  vec3 way = uTail - place;
  float metres = length(way);
  vTail = vec4(turnedInto(seen * (way / max(metres, 0.01)), c, s), 1.0 / (1.0 + metres * metres / ${number(Number((tail.reach ** 2).toFixed(4)))}));
}`;

const FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tShade; uniform float uDark; uniform float uGlow;
${VARYINGS}
float sixWay(vec3 way, vec3 near, vec3 far){
  vec3 up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
float insideBox(vec3 from, vec3 ray, vec2 near, vec3 low, vec3 high){
  vec3 one = (low - from) / ray, two = (high - from) / ray, first = min(one, two), last = max(one, two);
  float enter = max(max(max(first.x, first.y), first.z), 0.0);
  return max(min(min(last.x, last.y), last.z) - enter, 0.0) * (1.0 - smoothstep(near.x, near.y, enter));
}
float besideCar(vec3 from, vec3 ray, vec2 near){
  ray = mix(ray, vec3(${number(spare.least)}), lessThan(abs(ray), vec3(${number(spare.least)})));
  return 1.0 - smoothstep(0.0, ${number(spare.behind)}, ${spare.boxes.map(({ low, high: top }) => `insideBox(from, ray, near, ${vector(low)}, ${vector(top)})`).join(' + ')});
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
  vec4 near = texture2D(tLight, vAt.xy, blur);
  vec2 shade = texture2D(tShade, vAt.xy, blur).rg;
  near.a *= 1.0 - smoothstep(${number(soft.rim)}, 1.0, outward);
  near = mix(near, vec4(vec3(${number(drop.light)}), bead * sqrt(bead)), vKind.y);
  shade = mix(shade, vec2(${number(drop.light)}), vKind.y);
  if (near.a < ${number(cut.puff)}) discard;
  float metres = length(vRay);
  float alpha = near.a * smoothstep(vPuff.y - ${number(TYRE_SMOKE.wear[0])}, vPuff.y + ${number(TYRE_SMOKE.wear[1])}, near.a) * vPuff.x * smoothstep(0.0, 1.0, vPuff.z) * mix(smoothstep(${TYRE_SMOKE.nearFade.player.map(number).join(', ')}, metres), smoothstep(${TYRE_SMOKE.nearFade.rival.map(number).join(', ')}, metres), vOwn.w);
  if (alpha < ${number(cut.shown)}) discard;
  vec3 far = vec3(shade, ${number(back.least)} + ${number(back.most)} * exp(-near.a * ${number(back.thick)}));
  float even = (near.r + near.g + near.b + shade.r + shade.g) * 0.2;
  vec3 key = mix(${vector(day.key)}, mix(${vector(night.key)}, ${vector(spray.key)}, vKind.x), uDark), air = mix(${vector(day.air)}, mix(${vector(night.air)}, ${vector(spray.air)}, vKind.x), uDark);
  vec3 light = (key * mix(sixWay(vKey, near.rgb, far), even, mix(${number(soft.even.day)}, ${number(soft.even.dark)}, uDark)) * vPuff.w + air * even) * mix(vec3(1.0), ${vector(young.tint)}, vKind.z);
  light += ${vector(tail.colour)} * uGlow * vTail.w * mix(1.0, ${number(spray.tail)}, vKind.x) * (0.3 * even + 0.7 * sixWay(vTail.xyz, near.rgb, far));
  light *= mix(1.0, ${number(drop.glint)}, vKind.y);
  alpha *= besideCar(vPlayer, vPlayerRay / metres, vec2(${spare.player.map(number).join(', ')}));
  if (vOwn.w > 0.5) alpha *= besideRival(vOwn.xyz, vOwnRay / metres, vec2(${spare.rival.map(number).join(', ')}));
  gl_FragColor = vec4(light, alpha);
}`;

const CUT = Math.SQRT2 - 1;
const OCTAGON = [[-CUT, -1], [CUT, -1], [1, -CUT], [1, CUT], [CUT, 1], [-CUT, 1], [-1, CUT], [-1, -CUT]] as const;
const pick = ([low, highest]: Range): number => between(Math.random, low, highest);
const around = (most: number): number => between(Math.random, -most, most);
const blend = (dry: Range, wet: Range, share: number): number => between(Math.random, lerp(dry[0], wet[0], share), lerp(dry[1], wet[1], share));

interface Living {
  readonly drop: boolean;
  readonly wet: number;
  readonly car: number;
  readonly ground: number;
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
  readonly stretch: Range;
  readonly loosen: number;
  readonly thins: number;
  fresh: boolean;
  age: number;
  size: number;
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
  const { from, full, least, slow, fast } = TYRE_SMOKE.push, share = smoothstep(from, full, demand);
  return share > 0 ? { rate: TYRE_SMOKE.rate * lerp(least, 1, share) * lerp(slow, 1, smoothstep(0, fast, speed)), thick: Math.sqrt(share) } : { rate: 0, thick: 0 };
}

export const rushShare = (speed: number, wet: number): number => lerp(1, lerp(TYRE_SMOKE.rush.share, 1, wet), smoothstep(...TYRE_SMOKE.rush.over, speed));
export const puffSize = (start: number, end: number, age: number, grow: number = TYRE_SMOKE.dry.grow): number => end + (start - end) * Math.exp(-grow * age);
export const puffAlpha = (alpha: number, age: number, life: number): number => alpha * clamp(age / TYRE_SMOKE.appear, 0, 1) * (1 - smoothstep(TYRE_SMOKE.fades, 1, age / life));
export const stretchAt = ([born, later]: Range, loosen: number, age: number): number => later + (born - later) * Math.exp(-loosen * age);

export function gustAt(seconds: number, share: number = TYRE_SMOKE.dry.gust): number {
  const { waves } = TYRE_SMOKE.gust;
  return 1 + share * waves.reduce((sum, [pace, turn]) => sum + Math.sin(seconds * pace + turn), 0) / waves.length;
}

function sheetOf({ x, y, z, vx, vz, ground, thick, late, car }: TyrePuff, wet: number, thin: number, seconds: number): Living {
  const { dry, wet: sheet, spread, older, gust, cells, turning, streams } = TYRE_SMOKE, share = (from: 'aside' | 'few' | 'grow' | 'wisps' | 'loosen' | 'swirl' | 'gust' | 'thins'): number => lerp(dry[from], sheet[from], wet);
  const speed = Math.hypot(vx, vz), moving = smoothstep(0, spread.fast, speed), drawn = smoothstep(...streams, speed), dense = gustAt(seconds, share('gust')), big = clamp(Math.random() ** share('few') * Math.min(gust.most, dense), 0, 1), carry = blend(dry.carry, sheet.carry, wet), aside = share('aside');
  const ways = { vx: vx * carry + around(aside), vy: blend(dry.rise, sheet.rise, wet), vz: vz * carry + around(aside) }, start = blend(dry.start, sheet.start, wet), column = Math.random() < share('wisps') ? cells.wisp : Math.floor(Math.random() * cells.wisp);
  return {
    ...ways, x: x + ways.vx * late, y: y + ways.vy * late, z: z + ways.vz * late, drop: false, wet, car, ground, fresh: true, age: late, size: start, start,
    end: lerp(lerp(dry.end[0], sheet.end[0], wet), lerp(dry.end[1], sheet.end[1], wet), big) * lerp(spread.size, 1, moving), grow: share('grow'),
    life: blend(dry.life, sheet.life, wet) * lerp(...older.life, big) * lerp(spread.life, 1, moving), alpha: clamp(blend(dry.alpha, sheet.alpha, wet) * dense * thick * thin * rushShare(speed, wet), 0, 1),
    cell: Math.floor(Math.random() * cells.down) * cells.across + column, angle: Math.random() * Math.PI * 2, turn: pick(TYRE_SMOKE.turn), lift: blend(dry.lift, sheet.lift, wet), swirl: share('swirl'), phase: (x + z) * turning.along + Math.random() * turning.loose,
    way: [vx / Math.max(speed, 1), vz / Math.max(speed, 1)], stretch: [lerp(dry.stretch[0], sheet.stretch[0], wet) * drawn, lerp(dry.stretch[1], sheet.stretch[1], wet) * drawn], loosen: share('loosen'), thins: share('thins'),
  };
}

function dropOf({ x, y, z, vx, vz, ground, thick, late, car }: TyrePuff, wet: number): Living {
  const carry = pick(drop.carry), wide = pick(drop.wide), ways = { vx: vx * carry + around(drop.aside), vy: pick(drop.rise), vz: vz * carry + around(drop.aside) };
  return {
    ...ways, x: x + ways.vx * late, y: y + ways.vy * late, z: z + ways.vz * late, drop: true, wet, car, ground, fresh: true, age: late, size: wide, start: wide, end: wide, grow: 0, life: Math.min(pick(drop.life), -2 * ways.vy / drop.falls),
    alpha: pick(drop.alpha) * thick, cell: 0, angle: 0, turn: 0, lift: drop.falls, swirl: 0, phase: 0, way: [0, 0], stretch: [0, 0], loosen: 0, thins: 0,
  };
}

const boxOf = ({ halfWidth, front, rear, tall }: SmokedHull): THREE.Matrix4 => new THREE.Matrix4().makeScale(halfWidth, tall, (front - rear) / 2).setPosition(0, 0, (front + rear) / 2);

export function createTyreSmoke(sheets: PuffSheets = puffSheets()): TyreSmoke {
  const { capacity, soaked, turning } = TYRE_SMOKE, puffs: Living[] = [], geometry = new THREE.InstancedBufferGeometry(), own = new THREE.Vector3(...tail.at);
  const each = (name: string): THREE.InstancedBufferAttribute => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const places = each('aPlace'), looks = each('aLook'), froms = each('aFrom'), flows = each('aFlow');
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(OCTAGON.flatMap(([x, y]) => [x, y, 0])), 3));
  geometry.setIndex(OCTAGON.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
  geometry.instanceCount = 0;
  const uniforms = { tLight: { value: sheets.softLight }, tShade: { value: sheets.softShade }, uCars: { value: Array.from({ length: spare.cars }, () => new THREE.Matrix4()) }, uTail: { value: new THREE.Vector3() }, uDark: { value: 1 }, uGlow: { value: 0 } };
  const object = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'tyre smoke', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite: false, side: THREE.DoubleSide, ...HOLDS_SHAPE }));
  object.name = 'tyre smoke';
  object.frustumCulled = false;
  object.layers.set(UNREFLECTED_LAYER);
  let frames = 0, seconds = 0, wetness = 0, ready = false;
  const follow = (car: number, root: THREE.Matrix4, hull: SmokedHull): void => {
    uniforms.uCars.value[car]?.multiplyMatrices(root, boxOf(hull)).invert();
  };
  const add = (living: Living): void => { if (puffs.length < capacity) puffs.push(living); };

  const step = (puff: Living, dt: number, keeps: number): void => {
    const wide = puff.swirl * smoothstep(...turning.over, puff.age), turn = puff.phase + puff.age * turning.pace, [up, faster, ahead] = turning.up;
    puff.vx *= keeps;
    puff.vy = puff.vy * keeps + puff.lift * dt;
    puff.vz *= keeps;
    puff.x += (puff.vx + wide * Math.sin(turn)) * dt;
    puff.y += (puff.vy + wide * up * Math.cos(turn * faster + ahead)) * dt;
    puff.z += (puff.vz + wide * Math.cos(turn * turning.side)) * dt;
  };

  return {
    object,
    get ready() { return ready; },
    get count() { return puffs.length; },
    follow,
    puff(from) {
      const vapour = Math.random() < wetness * soaked.vapour;
      add(sheetOf(from, vapour ? wetness * soaked.stays : wetness, vapour ? lerp(1, soaked.thin, wetness) : 1, seconds));
      if (Math.random() < wetness * soaked.more) add(sheetOf(from, wetness, 1, seconds));
      for (let left = drop.each; left > 0; left--) if (Math.random() < wetness) add(dropOf(from, wetness));
    },
    update(dt, { car, vx, vz, daylight, braking, wet }) {
      if (++frames === TYRE_SMOKE.waitFrames) void sheets.load().then(() => { ready = true; }, (error: unknown) => console.warn('The tyre smoke keeps its plain look.', error));
      const dark = 1 - clamp(daylight, 0, 1), dryKeeps = Math.exp(-TYRE_SMOKE.drag * dt), dropKeeps = Math.exp(-drop.drag * dt);
      seconds += dt;
      wetness = wet === undefined ? dark : smoothstep(...soaked.over, wet);
      if (puffs.length === 0) return;
      let kept = 0;
      for (const puff of puffs) {
        if (puff.fresh) puff.fresh = false;
        else {
          puff.age += dt;
          if (puff.age >= puff.life) continue;
          step(puff, dt, puff.drop ? dropKeeps : dryKeeps);
        }
        puff.size = puffSize(puff.start, puff.end, puff.age, puff.grow);
        puff.y = Math.max(puff.y, puff.ground + puff.size * TYRE_SMOKE.sit);
        puffs[kept++] = puff;
      }
      puffs.length = kept;
      puffs.forEach((puff, i) => {
        const into = kept - 1 - i, { age, life, size } = puff;
        places.setXYZW(into, puff.x, puff.y, puff.z, size);
        looks.setXYZW(into, puff.cell, puff.angle + puff.turn * age, puffAlpha(puff.alpha, age, life) * (puff.start / size) ** puff.thins, puff.drop ? 0 : age / life * TYRE_SMOKE.worn);
        froms.setXYZW(into, puff.ground, puff.car, puff.wet, puff.drop ? 1 : 0);
        const long = puff.drop ? drop.shutter / size : stretchAt(puff.stretch, puff.loosen, age);
        if (puff.drop) flows.setXYZW(into, (puff.vx - vx) * long, puff.vy * long, (puff.vz - vz) * long, 0);
        else flows.setXYZW(into, puff.way[0] * long, 0, puff.way[1] * long, 1 - smoothstep(...young.over, age));
      });
      geometry.instanceCount = kept;
      for (const attribute of [places, looks, froms, flows]) attribute.needsUpdate = true;
      follow(0, car, carHull('player'));
      uniforms.uTail.value.copy(own).applyMatrix4(car);
      uniforms.uDark.value = dark;
      uniforms.uGlow.value = lerp(tail.day, 1, dark) * lerp(tail.rest, 1, clamp(braking, 0, 1));
    },
    clear() {
      puffs.length = 0;
      geometry.instanceCount = 0;
    },
  };
}
