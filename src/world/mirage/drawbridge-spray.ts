import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { DROP_FRAGMENT } from '../../fx/spray.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { SPRAY_FRAGMENT_GLSL, SPRAY_SHEET, SPRAY_SIZE_GLSL, SPRAY_VERTEX_GLSL, spraySheet } from './drawbridge-spray-sheet.ts';
import { hazeAt, type MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import type { Triple } from './solid.ts';
import { TURN_GLSL } from './turning.ts';

export const SPLASH = {
  name: 'drawbridge spray',
  seed: 7741,
  runs: 210,
  rows: {
    plumes: { bursts: [0, 1], apart: 3.7, loose: 2.6, below: [0.5, 1], outside: [1.3, 4.2], scale: [0.62, 1.24], wide: [0.85, 1.4], slow: [1, 1.1], lean: [-0.2, 0.36], drift: [0.8, 2.4], late: [0, 0.1], thick: [0.92, 1], bright: [0.6, 1.15], soft: 0, drops: 20 },
    foot: { bursts: [2], apart: 2.9, loose: 1.1, below: [0.4, 0.9], outside: [0.8, 2], scale: [0.72, 1.14], wide: [1, 1.35], slow: [1.1, 1.35], lean: [-0.1, 0.18], drift: [0.8, 2], late: [0, 0.12], thick: [0.96, 1], bright: [0.6, 1.15], soft: 0, drops: 0 },
    mist: { bursts: [1, 2], apart: 7.4, loose: 3.4, below: [0.2, 0.7], outside: [0.8, 4.6], scale: [0.9, 1.2], wide: [1.1, 1.5], slow: [1.1, 1.25], lean: [-0.2, 0.3], drift: [0.4, 1.4], late: [0.05, 0.22], thick: [0.14, 0.26], bright: [0.7, 1], soft: 12, drops: 0 },
  },
  nearer: 0.35,
  shutter: 0.004,
  softest: 0.7,
  thins: { from: 1.2, by: 2.6 },
  opens: 0.07,
  closes: 0.8,
  under: { deep: 4.6, folds: 0.62, tears: 1.15, dims: 0.62 },
  over: { leans: 0.24, fades: [-1.9, 0.1] },
  near: [2.4, 6],
  light: { lamps: [1.02, 0.84, 0.62], fall: 6.6, behind: 8, least: 0.03, curve: 1.9, sky: [0.032, 0.054, 0.102], shade: 0.48 },
  drops: { pushes: [0.72, 1.06], fans: 3.4, loose: [1.6, 1.2, 1.6], late: 0.22, lives: [1.1, 2.6], wide: [0.006, 0.02], few: 2.6, spark: [0.6, 1.5], shutter: 0.005, least: 0.7, alpha: 0.4, near: [8, 16], open: 0.06, close: 0.5 },
  draws: { water: 0.05, drops: 0.06, lamps: 0.07 },
  rush: 90,
} as const;

type Range = readonly [number, number];
type Pair = readonly [Triple, Triple];
type Row = (typeof SPLASH.rows)[keyof typeof SPLASH.rows];

export interface Card {
  readonly from: Triple;
  readonly born: number;
  readonly out: Range;
  readonly drift: number;
  readonly lean: number;
  readonly scale: number;
  readonly slow: number;
  readonly wide: number;
  readonly thick: number;
  readonly burst: number;
  readonly flip: 1 | -1;
  readonly leftward: 0 | 1;
  readonly soft: number;
  readonly bright: number;
  readonly outside: number;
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
  readonly cards: readonly Card[];
  readonly drops: readonly Drop[];
}

const { drag, gravity } = SPRAY_SHEET, pick = (random: Random, [low, high]: Range): number => between(random, low, high);
const blend = ([ax, ay, az]: Triple, [bx, by, bz]: Triple, share: number): Triple => [lerp(ax, bx, share), lerp(ay, by, share), lerp(az, bz, share)];
const apartOf = (a: Triple, b: Triple): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const burstOf = (index: number): (typeof SPRAY_SHEET.bursts)[number] => SPRAY_SHEET.bursts[index] ?? SPRAY_SHEET.bursts[0];

export const cardOver = ({ born, burst, scale, slow }: Pick<Card, 'born' | 'burst' | 'scale' | 'slow'>): number => born + burstOf(burst).lasts * Math.sqrt(scale) * slow;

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
  const random = seededRandom(SPLASH.seed), cards: Card[] = [], drops: Drop[] = [], { pushes, fans, loose, late, lives, wide, few, spark } = SPLASH.drops;
  const add = (row: Row, spot: Triple, [outX, outZ]: Range, [onX, onZ]: Range): void => {
    const aside = pick(random, row.outside), shift = (random() - 0.5) * row.loose, awayX = spot[0] - hinge[0], awayZ = spot[2] - hinge[2], ahead = Math.sign(onX * awayX + onZ * awayZ) || 1;
    const flip = random() < 0.5 ? 1 : -1, lampsRight = (outX * onZ - outZ * onX) * ahead > 0, burst = row.bursts[Math.floor(random() * row.bursts.length)] ?? row.bursts[0], scale = pick(random, row.scale);
    const card: Card = {
      from: [spot[0] + outX * aside + onX * shift, spot[1] - pick(random, row.below), spot[2] + outZ * aside + onZ * shift], born: apartOf(hinge, spot) / SPLASH.runs + pick(random, row.late), out: [outX, outZ], drift: pick(random, row.drift),
      lean: pick(random, row.lean) * (lampsRight ? -1 : 1), scale, slow: pick(random, row.slow), wide: pick(random, row.wide), thick: pick(random, row.thick), burst, flip, leftward: lampsRight === flip > 0 ? 0 : 1, soft: row.soft, bright: pick(random, row.bright), outside: aside,
    };
    cards.push(card);
    const fast = burstOf(burst).fast * Math.sqrt(scale), off = (most: number): number => (random() * 2 - 1) * most;
    for (let n = 0; n < row.drops; n++) {
      const push = pick(random, pushes), fan = off(fans);
      drops.push({ from: card.from, born: card.born + random() * late, way: [outX * card.drift + onX * fan + off(loose[0]), fast * push + off(loose[1]), outZ * card.drift + onZ * fan + off(loose[2])], lives: pick(random, lives), wide: lerp(...wide, random() ** few), spark: pick(random, spark) });
    }
  };
  for (const row of Object.values(SPLASH.rows)) for (const [left, right] of walkAlong(rests, row.apart)) {
    const wideX = left[0] - right[0], wideZ = left[2] - right[2], long = Math.hypot(wideX, wideZ) || 1, out: Range = [wideX / long, wideZ / long], on: Range = [-out[1], out[0]];
    add(row, left, out, on);
    add(row, right, [-out[0], -out[1]], on);
  }
  const far = ({ from, outside }: Card): number => apartOf(hinge, from) + outside * SPLASH.nearer;
  return { cards: cards.sort((a, b) => far(b) - far(a)), drops };
}

const pair = (values: readonly number[]): string => values.map(number).join(', ');
const { light, over, thins, under } = SPLASH, DROPS = SPLASH.drops;

const LAMP_LIGHT = `vec3 lampLight(float high, float facing){
  return ${vector(light.lamps)} * exp(-max(high, 0.0) * ${number(1 / light.fall)}) * mix(${number(light.least)}, 1.0, pow(max(facing, 0.0), ${number(light.curve)})) + ${vector(light.sky)} * mix(${number(light.shade)}, 1.0, facing);
}`;

const GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';
const WATER_VARYINGS = 'varying vec4 vPlace; varying vec4 vStrip; varying vec4 vTone; varying vec4 vCard; varying vec3 vHow; varying vec2 vCell;';

const WATER_VERTEX = `attribute vec4 aFrom; attribute vec4 aOut; attribute vec4 aLook; attribute vec4 aKind; attribute float aGlow;
uniform float uClock;
${WATER_VARYINGS}
${SPRAY_VERTEX_GLSL}
void main(){
  vec4 burst = SPRAY_BURSTS[int(aKind.x + 0.5)];
  float scale = aLook.x, since = uClock - aFrom.w, age = since / (sqrt(max(scale, 0.01)) * aLook.y);
  vPlace = vStrip = vTone = vCard = vec4(0.0);
  vHow = vec3(0.0);
  vCell = vec2(0.5);
  if (age <= 0.0 || age >= burst.w) {
    ${GONE}
    return;
  }
  vec4 window = sprayWindow(burst, age);
  vec2 metres = sprayMetres(window) * scale * vec2(aLook.z, 1.0), frame = sprayFrame(age, burst.w);
  float ground = window.z / window.y, sunk = max(-position.y, 0.0), share = mix(ground, sprayShare(window, 1.0), max(position.y, 0.0)) + sunk * ${number(under.deep * under.folds)} / window.y;
  float high = position.y < 0.0 ? position.y * ${number(under.deep)} * scale : (share * window.y - window.z) * scale, drifted = aOut.z * sprayGone(since), lies = (position.x - 0.5) * metres.x + aOut.w * high;
  vec3 place = aFrom.xyz + vec3(aOut.x * drifted, high, aOut.y * drifted);
  vec2 ahead = place.xz - cameraPosition.xz;
  ahead /= max(length(ahead), 0.001);
  vec2 beside = vec2(-ahead.y, ahead.x);
  place.xz += beside * lies;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  float across = aKind.y > 0.0 ? position.x : 1.0 - position.x;
  vPlace = vec4(place, high);
  vStrip = vec4(sprayAt(aKind.x, burst, frame.x, across, share), sprayAt(aKind.x, burst, frame.x + 1.0, across, share));
  vTone = vec4(frame.y, aKind.z, aLook.w * smoothstep(0.0, ${number(SPLASH.opens)}, age) * (1.0 - smoothstep(${number(SPLASH.closes)}, 1.0, age / burst.w)), aKind.w + max(age - ${number(thins.from)}, 0.0) * ${number(thins.by)});
  vCard = vec4(beside * aKind.y, 1.0 / max(metres, vec2(0.01)));
  vHow = vec3(dot(place.xz - aFrom.xz, aOut.xy), aGlow, sunk);
  vCell = vec2(position.x, sprayHigh(window, share));
}`;

const WATER_FRAGMENT = `uniform vec3 fogColor; uniform float fogDensity; uniform float uShade; uniform vec3 uDayWay; uniform vec3 uEyeSpeed;
${TURN_GLSL}
${SPRAY_FRAGMENT_GLSL}
${WATER_VARYINGS}
${LAMP_LIGHT}
void main(){
  vec3 toEye = cameraPosition - vPlace.xyz;
  float away = length(toEye);
  vec3 ray = toEye / max(away, 0.001), slid = uEyeSpeed * ${number(SPLASH.shutter)};
  slid -= ray * dot(slid, ray);
  vec2 smear = vec2(dot(slid.xz, vCard.xy) * vCard.z, -slid.y * vCard.w) / ${SPRAY_SIZE_GLSL};
  vec2 water = sprayUnpack(sprayRead(vStrip, vTone.x, smear, vTone.w * vTone.w + ${number(SPLASH.softest)}), vTone.y);
  float alpha = max(water.x - vHow.z * ${number(under.tears)}, 0.0) * sprayInside(vCell) * vTone.z * smoothstep(${pair(SPLASH.near)}, away) * smoothstep(${pair(over.fades)}, vHow.x + max(vPlace.w, 0.0) * ${number(over.leans)});
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(lampLight(vPlace.w, water.y) * vHow.y * (1.0 - vHow.z * ${number(under.dims)}), alpha);
  ${hazeAt('vPlace.xyz')}
  gl_FragColor.rgb *= alpha;
}`;

const DROP_VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec2 aLook;
uniform float uClock; uniform float uTall; uniform vec3 uEyeSpeed;
varying vec2 vAt; varying vec4 vTone;
vec3 flown(vec3 way, float age, out vec3 now){
  float slows = exp(${number(-drag)} * age), gone = (1.0 - slows) * ${number(1 / drag)};
  now = way * slows - vec3(0.0, ${number(gravity / drag)} * (1.0 - slows), 0.0);
  return way * gone - vec3(0.0, ${number(gravity / drag)} * (age - gone), 0.0);
}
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

export const SPLASH_SHADERS = { water: { vertex: WATER_VERTEX, fragment: WATER_FRAGMENT }, drop: { vertex: DROP_VERTEX, fragment: DROP_FRAGMENT } } as const;

function sheets(left: number, levels: readonly number[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(levels.flatMap((level) => [left, level, 0, 1, level, 0]), 3));
  geometry.setIndex(levels.slice(1).flatMap((_, row) => [0, 1, 3, 0, 3, 2].map((corner) => row * 2 + corner)));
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

export function buildSplash({ cards, drops }: Splash, shared: Pick<MirageUniforms, 'uTurn' | 'uShade' | 'uDayWay' | 'uTall'>, sheet: THREE.Texture = spraySheet()): SplashShow {
  const group = new THREE.Group(), uClock = { value: 0 }, uEyeSpeed = { value: new THREE.Vector3() }, last = new THREE.Vector3(), until = Math.max(0, ...cards.map(cardOver), ...drops.map(({ born, lives }) => born + lives));
  const cloud = { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } as const;
  const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial, renderOrder: number): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
  };
  add('drawbridge water', rows(sheets(0, [-1, 0, 1]), cards, {
    aFrom: ({ from, born }) => [...from, born], aOut: ({ out, drift, lean }) => [...out, drift, lean], aLook: ({ scale, slow, wide, thick }) => [scale, slow, wide, thick],
    aKind: ({ burst, flip, leftward, soft }) => [burst, flip, leftward, soft], aGlow: ({ bright, outside }) => [bright * Math.exp(-outside / light.behind)],
  }), new THREE.ShaderMaterial({
    name: 'drawbridge water', vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT, fog: true, ...cloud,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTurn: shared.uTurn, uShade: shared.uShade, uDayWay: shared.uDayWay, uClock, uEyeSpeed, tSpray: { value: sheet } },
  }), SPLASH.draws.water);
  add('drawbridge drops', rows(sheets(-1, [-1, 1]), drops, { aFrom: ({ from, born }) => [...from, born], aWay: ({ way, lives }) => [...way, lives], aLook: ({ wide, spark }) => [wide, spark] }), new THREE.ShaderMaterial({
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
