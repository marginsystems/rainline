import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { seaTextures, type SeaTextures } from '../../fx/sea-textures.ts';
import { DROP_FRAGMENT } from '../../fx/spray.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { hazeAt, type MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import type { Triple } from './solid.ts';
import { TURN_GLSL } from './turning.ts';

export const SPLASH = {
  name: 'drawbridge spray',
  seed: 7741,
  runs: 210,
  gravity: 9.81,
  drag: 0.22,
  grid: [4, 16],
  rows: {
    jets: { apart: 4.6, loose: 1, below: [0.5, 1], outside: [0.9, 1.5], up: [13, 19.5], out: [1.4, 3.6], along: [-1.6, 1.6], late: [0, 0.07], sends: [0.38, 0.66], wide: [0.7, 1.2], grows: [2, 3.2], lives: [2.2, 3], drops: 84, film: 1, mist: 0.42 },
    wall: { apart: 3.1, loose: 0.8, below: [0.4, 0.9], outside: [0.7, 1.2], up: [5.5, 10.5], out: [1, 2.8], along: [-1.4, 1.4], late: [0, 0.12], sends: [0.45, 0.85], wide: [1.2, 1.9], grows: [2.1, 3.3], lives: [1.4, 2.1], drops: 30, film: 0.9, mist: 0.38 },
    veil: { apart: 4.6, loose: 2, below: [0.2, 0.6], outside: [1.2, 2.2], up: [8, 14.5], out: [1.8, 3.8], along: [-1.8, 1.8], late: [0.05, 0.18], sends: [0.6, 1], wide: [2, 3], grows: [3.2, 4.8], lives: [2.5, 3.4], drops: 0, film: 0, mist: 0.34 },
  },
  weakens: 0.78,
  spreads: 0.75,
  tip: { narrow: 0.85, until: 0.25 },
  sway: { waves: [23, 41], by: [0.05, 0.03] },
  tile: { across: 1.15, tall: 3, mist: 0.42 },
  second: { scale: [2.7, 2.3], shift: [0.37, 0.61], share: 0.45 },
  rank: { lumps: 0.55, spread: 1.95 },
  wear: { from: -0.25, to: 1.05, curve: 0.6, edge: [0.1, 0.75], head: [0.45, 0.7], soft: [0.38, 0.3] },
  ends: { side: 0.5, head: 0.12, tail: 0.84 },
  body: { from: 1.05, to: 0.24, streaks: [0.55, 1] },
  mist: { opens: 0.12, closes: [0.35, 1] },
  relief: { step: 0.06, high: 2.3, round: 0.95 },
  light: { lamps: [0.56, 0.5, 0.41], fall: 9, least: 0.3, down: 0.3, sky: [0.042, 0.056, 0.084], grain: [0.5, 1.1] },
  near: [1.6, 5.5],
  drops: { pushes: [0.82, 1.26], loose: [2.4, 1.6, 2.4], lives: [1.1, 2.5], wide: [0.008, 0.028], few: 2.4, spark: [0.7, 2], shutter: 0.007, least: 0.6, alpha: 0.85, near: [0.9, 2.6], open: 0.04, close: 0.55 },
  draws: { jets: -4, drops: -3 },
  rush: 90,
} as const;

type Range = readonly [number, number];
type Pair = readonly [Triple, Triple];
type Row = (typeof SPLASH.rows)[keyof typeof SPLASH.rows];

export interface Jet {
  readonly from: Triple;
  readonly born: number;
  readonly way: Triple;
  readonly sends: number;
  readonly wide: number;
  readonly grows: number;
  readonly seed: number;
  readonly lives: number;
  readonly film: number;
  readonly mist: number;
}

export interface Drop {
  readonly from: Triple;
  readonly born: number;
  readonly way: Triple;
  readonly lives: number;
  readonly wide: number;
  readonly spark: number;
}

export interface Splash {
  readonly jets: readonly Jet[];
  readonly drops: readonly Drop[];
}

const { drag, gravity } = SPLASH, pick = (random: Random, [low, high]: Range): number => between(random, low, high);
const blend = ([ax, ay, az]: Triple, [bx, by, bz]: Triple, share: number): Triple => [lerp(ax, bx, share), lerp(ay, by, share), lerp(az, bz, share)];
const apartOf = (a: Triple, b: Triple): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function flownHigh(up: number, age: number): number {
  const gone = (1 - Math.exp(-drag * age)) / drag;
  return up * gone - gravity / drag * (age - gone);
}

function walkAlong(rests: readonly Triple[], apart: number): readonly Pair[] {
  const pairs = rests.flatMap((left, i): Pair[] => { const right = rests[i + 1]; return i % 2 === 0 && right ? [[left, right]] : []; });
  return pairs.flatMap((from, i): Pair[] => {
    const to = pairs[i + 1];
    if (!to) return [from];
    const parts = Math.max(Math.round(apartOf(from[0], to[0]) / apart), 1);
    return Array.from({ length: parts }, (_, n): Pair => [blend(from[0], to[0], n / parts), blend(from[1], to[1], n / parts)]);
  });
}

export function planSplash(rests: readonly Triple[], hinge: Triple): Splash {
  const random = seededRandom(SPLASH.seed), jets: Jet[] = [], drops: Drop[] = [], { pushes, loose, lives, wide, few, spark } = SPLASH.drops;
  const throwDrops = ({ from, born, way, sends }: Jet, count: number): void => {
    for (let n = 0; n < count; n++) {
      const sent = random() * sends * 0.7, push = (1 - SPLASH.weakens * sent / sends) * pick(random, pushes), off = (most: number): number => (random() * 2 - 1) * most;
      drops.push({ from, born: born + sent, way: [way[0] * push + off(loose[0]), way[1] * push + off(loose[1]), way[2] * push + off(loose[2])], lives: pick(random, lives), wide: lerp(...wide, random() ** few), spark: pick(random, spark) });
    }
  };
  const add = (row: Row, spot: Triple, [outX, outZ]: Range, [onX, onZ]: Range): void => {
    const out = pick(random, row.out), along = pick(random, row.along), aside = pick(random, row.outside), shift = (random() - 0.5) * row.loose;
    const jet: Jet = {
      from: [spot[0] + outX * aside + onX * shift, spot[1] - pick(random, row.below), spot[2] + outZ * aside + onZ * shift], born: apartOf(hinge, spot) / SPLASH.runs + pick(random, row.late),
      way: [outX * out + onX * along, pick(random, row.up), outZ * out + onZ * along], sends: pick(random, row.sends), wide: pick(random, row.wide), grows: pick(random, row.grows), seed: random(), lives: pick(random, row.lives), film: row.film, mist: row.mist,
    };
    jets.push(jet);
    throwDrops(jet, row.drops);
  };
  for (const row of Object.values(SPLASH.rows)) for (const [left, right] of walkAlong(rests, row.apart)) {
    const wideX = left[0] - right[0], wideZ = left[2] - right[2], long = Math.hypot(wideX, wideZ) || 1, out: Range = [wideX / long, wideZ / long], on: Range = [-out[1], out[0]];
    add(row, left, out, on);
    add(row, right, [-out[0], -out[1]], on);
  }
  return { jets, drops };
}

const pair = (values: readonly number[]): string => values.map(number).join(', ');
const { body, ends, light, mist, rank: ranked, relief, second, sway, tile, tip, wear } = SPLASH, DROPS = SPLASH.drops;

const FLOWN = `vec3 flown(vec3 way, float age, out vec3 now){
  float slows = exp(${number(-drag)} * age), gone = (1.0 - slows) * ${number(1 / drag)};
  now = way * slows - vec3(0.0, ${number(gravity / drag)} * (1.0 - slows), 0.0);
  return way * gone - vec3(0.0, ${number(gravity / drag)} * (age - gone), 0.0);
}`;

const LAMP_LIGHT = `vec3 lampLight(float high, float facing){
  return ${vector(light.lamps)} * exp(-max(high, 0.0) * ${number(1 / light.fall)}) * mix(${number(light.least)}, 1.0, facing) + ${vector(light.sky)};
}`;

const GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';
const JET_VARYINGS = 'varying vec4 vJet; varying vec4 vPlace; varying vec4 vBeside; varying vec4 vRoad; varying vec2 vKind;';

const JET_VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec4 aLook; attribute vec2 aKind;
uniform float uClock;
${JET_VARYINGS}
${FLOWN}
void main(){
  float clock = uClock - aFrom.w, sends = max(aWay.w, 0.01);
  if (clock <= 0.0 || clock - sends >= aLook.w) {
    ${GONE}
    vJet = vPlace = vBeside = vRoad = vec4(0.0);
    vKind = vec2(0.0);
    return;
  }
  float sent = position.y * min(clock, sends), spent = sent / sends, age = clock - sent;
  vec3 speed, place = aFrom.xyz + flown(vec3(aWay.x, aWay.y * (1.0 - ${number(SPLASH.weakens)} * spent), aWay.z), age, speed), beside = normalize(cross(normalize(aWay.xyz), cameraPosition - place) + vec3(0.00001));
  float wide = (aLook.x + aLook.y * pow(max(age, 0.0), ${number(SPLASH.spreads)})) * mix(${number(tip.narrow)}, 1.0, smoothstep(0.0, ${number(tip.until)}, spent));
  place += beside * ((sin(sent * ${number(sway.waves[0])} + aLook.z * 19.0) * ${number(sway.by[0])} + sin(sent * ${number(sway.waves[1])} + aLook.z * 47.0) * ${number(sway.by[1])}) * age + position.x * wide * 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  vJet = vec4(position.x, sent * aWay.y * (1.0 - ${number(SPLASH.weakens * 0.5)} * spent), clamp(age / aLook.w, 0.0, 1.0), spent);
  vPlace = vec4(place, place.y - aFrom.y);
  vBeside = vec4(beside, aLook.z);
  vKind = aKind;
  vRoad = vec4(normalize(vec3(-aWay.x, ${number(-light.down)} * length(aWay.xz), -aWay.z) + vec3(0.00001)), 0.0);
}`;

const JET_FRAGMENT = `uniform sampler2D tSpray; uniform vec3 fogColor; uniform float fogDensity; uniform float uShade; uniform vec3 uDayWay;
${TURN_GLSL}
${JET_VARYINGS}
${LAMP_LIGHT}
void main(){
  vec3 toEye = cameraPosition - vPlace.xyz;
  float away = length(toEye), across = abs(vJet.x), share = vJet.z, middle = sqrt(max(1.0 - across * across, 0.0)), shown = smoothstep(${pair(SPLASH.near)}, away) * (1.0 - smoothstep(${number(ends.side)}, 1.0, across)) * smoothstep(0.0, ${number(ends.head)}, vJet.w) * (1.0 - smoothstep(${number(ends.tail)}, 1.0, vJet.w)) * (1.0 - smoothstep(0.7, 1.0, share));
  if (shown < 0.004) discard;
  vec2 cloth = vec2(vJet.x * ${number(tile.across)}, vJet.y * ${number(1 / tile.tall)}) * mix(${number(tile.mist)}, 1.0, vKind.x) + vBeside.w * vec2(7.3, 3.7);
  vec3 one = texture2D(tSpray, cloth).rgb, two = texture2D(tSpray, cloth * ${vector(second.scale)} + ${vector(second.shift)}).rgb;
  float streaks = mix(one.g, two.g, 0.45), rank = clamp((mix(mix(one.r, two.r, ${number(second.share)}), mix(one.b, two.b, 0.35), ${number(ranked.lumps)}) - 0.5) * ${number(ranked.spread)} + 0.5, 0.0, 1.0);
  float cut = mix(${number(wear.from)}, ${number(wear.to)}, pow(max(share, 0.0), ${number(wear.curve)})) + smoothstep(${number(wear.edge[0])}, 1.0, across) * ${number(wear.edge[1])} + (1.0 - smoothstep(0.0, ${number(wear.head[0])}, vJet.w)) * ${number(wear.head[1])}, soft = mix(${pair(wear.soft)}, share);
  float film = smoothstep(cut - soft, cut + soft, rank) * clamp(middle * mix(${number(body.from)}, ${number(body.to)}, share) * mix(${pair(body.streaks)}, streaks), 0.0, 1.0) * vKind.x;
  float haze = vKind.y * smoothstep(0.1, 1.0, one.b) * middle * middle * smoothstep(0.0, ${number(mist.opens)}, share) * (1.0 - smoothstep(${pair(mist.closes)}, share)), alpha = max(film, haze) * shown;
  if (alpha < 0.004) discard;
  float fold = (one.b - texture2D(tSpray, cloth + vec2(${number(relief.step)}, 0.0)).b) * ${number(relief.high)};
  vec3 normal = normalize(vBeside.xyz * (vJet.x * ${number(relief.round)} + fold) + toEye / max(away, 0.001) * max(middle, 0.15));
  gl_FragColor = vec4(lampLight(vPlace.w, 0.5 + 0.5 * dot(normal, vRoad.xyz)) * mix(1.0, mix(${pair(light.grain)}, streaks), vKind.x), alpha);
  ${hazeAt('vPlace.xyz')}
  gl_FragColor.rgb *= alpha;
}`;

const DROP_VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec2 aLook;
uniform float uClock; uniform float uTall; uniform vec3 uEyeSpeed;
varying vec2 vAt; varying vec4 vTone;
${FLOWN}
${LAMP_LIGHT}
void main(){
  float age = uClock - aFrom.w;
  vAt = position.xy;
  vTone = vec4(0.0);
  if (age <= 0.0 || age >= aWay.w) {
    ${GONE}
    return;
  }
  vec3 now, place = aFrom.xyz + flown(aWay.xyz, age, now), streak = (now - uEyeSpeed) * ${number(DROPS.shutter * 0.5)};
  vec4 a = projectionMatrix * viewMatrix * vec4(place - streak, 1.0), b = projectionMatrix * viewMatrix * vec4(place + streak, 1.0);
  if (min(a.w, b.w) < ${number(DROPS.near[0])}) {
    ${GONE}
    return;
  }
  vec2 grid = vec2(uTall * projectionMatrix[1][1] / projectionMatrix[0][0], uTall) * 0.5, from = a.xy / a.w * grid, to = b.xy / b.w * grid, line = to - from;
  float longer = length(line), depth = 0.5 * (a.w + b.w), radius = aLook.x * 0.25 * projectionMatrix[1][1] / depth * uTall, drawn = max(radius, ${number(DROPS.least)});
  vec2 way = longer > 0.01 ? line / longer : vec2(1.0, 0.0), corner = (position.x < 0.0 ? from - way * drawn : to + way * drawn) + vec2(-way.y, way.x) * position.y * drawn;
  vec4 end = position.x < 0.0 ? a : b;
  gl_Position = vec4(corner / grid * end.w, end.z, end.w);
  float share = age / aWay.w;
  vTone = vec4(lampLight(place.y - aFrom.y, 0.7) * aLook.y, ${number(DROPS.alpha)} * min(radius / drawn, 1.0) * smoothstep(0.0, ${number(DROPS.open)}, age) * (1.0 - smoothstep(${number(DROPS.close)}, 1.0, share)) * smoothstep(${pair(DROPS.near)}, depth));
}`;

export const SPLASH_SHADERS = { jet: { vertex: JET_VERTEX, fragment: JET_FRAGMENT }, drop: { vertex: DROP_VERTEX, fragment: DROP_FRAGMENT } } as const;

function strip([columns, rows]: Range): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry(), places: number[] = [], faces: number[] = [];
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const corner = row * (columns + 1) + column, over = corner + columns + 1;
    places.push(column / columns * 2 - 1, row / rows, 0);
    if (row < rows && column < columns) faces.push(corner, corner + 1, over, corner + 1, over + 1, over);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setIndex(faces);
  return geometry;
}

function quad(): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function rows<Item>(geometry: THREE.InstancedBufferGeometry, items: readonly Item[], made: Readonly<Record<string, (item: Item) => readonly number[]>>): THREE.InstancedBufferGeometry {
  for (const [name, row] of Object.entries(made)) {
    const numbers = items.map(row);
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(numbers.flat()), numbers[0]?.length ?? 4));
  }
  geometry.instanceCount = items.length;
  return geometry;
}

export interface SplashShow {
  readonly group: THREE.Group;
  update(now: number | null, eye: THREE.Vector3, dt: number): void;
}

export function buildSplash({ jets, drops }: Splash, shared: Pick<MirageUniforms, 'uTurn' | 'uShade' | 'uDayWay' | 'uTall'>, { spray }: Pick<SeaTextures, 'spray'> = seaTextures()): SplashShow {
  const group = new THREE.Group(), uClock = { value: 0 }, uEyeSpeed = { value: new THREE.Vector3() }, last = new THREE.Vector3(), until = Math.max(0, ...jets.map(({ born, sends, lives }) => born + sends + lives), ...drops.map(({ born, lives }) => born + lives));
  const cloud = { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } as const;
  const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial, renderOrder: number): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
  };
  add('drawbridge jets', rows(strip(SPLASH.grid), jets, { aFrom: ({ from, born }) => [...from, born], aWay: ({ way, sends }) => [...way, sends], aLook: ({ wide, grows, seed, lives }) => [wide, grows, seed, lives], aKind: ({ film, mist: soft }) => [film, soft] }), new THREE.ShaderMaterial({
    name: 'drawbridge jets', vertexShader: JET_VERTEX, fragmentShader: JET_FRAGMENT, fog: true, ...cloud,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTurn: shared.uTurn, uShade: shared.uShade, uDayWay: shared.uDayWay, uClock, tSpray: { value: spray } },
  }), SPLASH.draws.jets);
  add('drawbridge drops', rows(quad(), drops, { aFrom: ({ from, born }) => [...from, born], aWay: ({ way, lives }) => [...way, lives], aLook: ({ wide, spark }) => [wide, spark] }), new THREE.ShaderMaterial({
    name: 'drawbridge drops', vertexShader: DROP_VERTEX, fragmentShader: DROP_FRAGMENT, ...cloud, uniforms: { uClock, uTall: shared.uTall, uEyeSpeed },
  }), SPLASH.draws.drops);
  group.name = SPLASH.name;
  return {
    group,
    update(now, eye, dt) {
      const shown = now !== null && now < until;
      if (dt > 0) uEyeSpeed.value.copy(eye).sub(last).divideScalar(dt).clampLength(0, SPLASH.rush);
      last.copy(eye);
      uClock.value = now ?? 0;
      for (const mesh of group.children) mesh.visible = shown;
    },
  };
}
