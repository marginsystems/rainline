import * as THREE from 'three';
import { clamp, damp, lerp } from '../../sim/math.ts';
import type { BoostFeel } from '../boost-feel.ts';
import { glslNumber, glslVector } from './mirage/glsl.ts';
import type { Backfire } from './overrun.ts';

export const EXHAUST_OUTLET_NAMES = ['ExhaustL', 'ExhaustR'] as const;

export const FIRE = {
  steps: 20,
  shake: [0.3, 0.7],
  box: { side: 0.33, drop: 0.15, lift: 0.43, length: 0.9 },
  mouth: 0.044,
  bore: 0.05,
  faint: 0.02,
  clear: 0.09,
  pixelShare: 0.6,
  renderOrder: 4,
  clockWrap: 60,
  flowWrap: 240,
} as const;

export const FLAME = {
  reach: 0.15,
  climb: 0.17,
  curl: 0.12,
  aside: 0.2,
  splay: 0.11,
  wag: { pace: 0.3, shift: 2.3, aside: 0.05, lick: 0.05 },
  flow: { fine: [20, 1.12], coarse: [15, 0.12] },
  thin: 0.0105,
  frayed: 0.55,
  widen: 0.002,
  cell: 0.12,
  cellFrom: 0.35,
  pinch: 0.16,
  snap: 1.35,
  snapGrain: 5,
  snapCut: [-0.7, 1.5],
  snapEdge: 1.7,
  coreBlue: [74, 88, 118],
  coreHot: [60, 40, 17],
  coreWarm: [22, 8, 1.3],
  blueTo: [0.04, 0.16],
  turn: [0.1, 0.45],
  base: [0.7, 1, 2.4],
  baseTo: [0, 0.07],
  coarse: [44, 5],
  fine: [110, 9],
  fineShare: 0.62,
  warp: 1.5,
  sway: 0.006,
  root: 0.042,
  wide: 0.085,
  open: 0.08,
  taper: 0.25,
  cut: [0.08, 0.72],
  cutEdge: 0.42,
  tear: 6,
  brim: [0.45, 1.6],
  heat: { root: 0.82, along: 0.5, edge: 0.41, grain: 1.05 },
  gain: [2.5, 3.1],
  soak: 1.2,
  soot: 0.5,
  sootColour: [0.05, 0.045, 0.04],
  sheath: { radius: 0.031, width: 0.005, length: 0.045, colour: [1.7, 2.5, 3.7] },
  leave: 0.24,
} as const;

export const JET = {
  length: [0.37, 0.49],
  longest: 0.86,
  kindling: 0.35,
  apart: { pace: 0.17, shift: 5.9, long: [0.84, 1.1], fat: [1.14, 0.9] },
  stretch: { flash: 0.85, swell: 0.16 },
  gain: { flash: 0.7, swell: 0.3 },
  heat: { flash: 0.08, swell: 0.05, dying: -0.25 },
  fat: { flash: 0.3, swell: 0.1 },
  torn: 0.22,
  beats: [[24, 0.6], [39, 0.4]],
  sputter: { rate: 1.3, shift: 4.7, share: [0.55, 1.3] },
} as const;

export const POP = {
  volley: {
    lift: { seconds: 0.105, length: 0.62, power: 1, second: 0.75, lag: 0.04 },
    again: { seconds: 0.08, length: 0.48, power: 0.85, second: 0, lag: 0 },
    shift: { seconds: 0.075, length: 0.42, power: 0.8, second: 0.7, lag: 0.03 },
    last: { seconds: 0.11, length: 0.54, power: 0.8, second: 0.75, lag: 0.05 },
  },
  seedStep: 7.31,
  seedWrap: 89,
  holds: 0.4,
  first: 0.24,
  haste: 1.7,
  drift: 0.1,
  level: [1.5, 0.45],
  heat: [0.16, -0.18],
  chill: -0.16,
  fat: [1.25, 1.4],
  core: 2.6,
  ripe: [-0.07, 0.05],
  torn: 0.2,
  parted: [-0.3, 0.1],
  smokeAt: 0.7,
} as const;

export const PIPE = { warm: 0.8, cool: 1.15, pop: 0.1, dark: 0.015, lip: 0.3, deep: 0.15, tone: 0.56, gain: 0.62, brim: 0.26 } as const;
const SPILL = { behind: 0.3, colour: 0xff8c3c, intensity: 0.9, distance: 4.2, decay: 2, fade: 1.6 } as const;
const GLOW = { flash: 5.2, swell: 0.6, beat: [0.68, 1.2] } as const;
const STAYS = -9;

export type ExhaustBurn = Pick<BoostFeel, 'burn' | 'flash' | 'swell' | 'lit' | 'spent'>;
export interface ExhaustWind {
  readonly speed: number;
  readonly aside: number;
}

interface Burst {
  age: number;
  seconds: number;
  length: number;
  power: number;
  smoked: boolean;
}

const spentBurst = (): Burst => ({ age: 1, seconds: 1, length: 1, power: 0, smoked: true });
const COLD: ExhaustBurn = { burn: 0, flash: 0, swell: 0, lit: false, spent: false };
const STILL: ExhaustWind = { speed: 0, aside: 0 };

const FIRE_VERTEX = `
varying vec3 vPlace;
varying vec3 vEye;
void main() {
  vPlace = position;
  vEye = inverse(modelViewMatrix)[3].xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const span2 = (range: readonly [number, number]): string => range.map(glslNumber).join(', ');

const fireFragment = (pipes: number): string => `
uniform vec3 uTips[${pipes}];
uniform vec4 uShape[${pipes * 2}];
uniform vec4 uWane[${pipes * 2}];
uniform float uSeeds[${pipes * 2}];
uniform vec2 uDraft[${pipes}];
uniform vec2 uFlow;
uniform float uClock;
uniform float uGlow;
varying vec3 vPlace;
varying vec3 vEye;
float fireHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float fireNoise(vec3 p) {
  vec3 cell = floor(p), part = fract(p);
  part = part * part * (3.0 - 2.0 * part);
  vec4 low = vec4(fireHash(cell), fireHash(cell + vec3(1.0, 0.0, 0.0)), fireHash(cell + vec3(0.0, 1.0, 0.0)), fireHash(cell + vec3(1.0, 1.0, 0.0)));
  cell.z += 1.0;
  vec4 high = vec4(fireHash(cell), fireHash(cell + vec3(1.0, 0.0, 0.0)), fireHash(cell + vec3(0.0, 1.0, 0.0)), fireHash(cell + vec3(1.0, 1.0, 0.0)));
  vec4 slice = mix(low, high, part.z);
  vec2 row = mix(slice.xz, slice.yw, part.x);
  return mix(row.x, row.y, part.y);
}
vec3 burn(float heat) {
  float h = clamp(heat, 0.0, 1.2), h2 = h * h;
  return vec3(0.06 + 1.94 * h, h * (0.02 + 0.62 * h + 0.5 * h2 * h), 0.42 * h2 * h2 * h2) * smoothstep(0.03, 0.25, h);
}
bool span(vec3 from, vec3 way, float far, out float start, out float room) {
  float a = max(dot(way.xy, way.xy), 0.00001), b = dot(from.xy, way.xy), gap = b * b - a * (dot(from.xy, from.xy) - ${glslNumber(FLAME.reach * FLAME.reach)});
  start = 0.0;
  room = 0.0;
  if (gap <= 0.0) return false;
  float root = sqrt(gap), slope = abs(way.z) < 0.0001 ? 0.0001 : way.z;
  float nearAt = (${glslNumber(FIRE.bore)} - from.z) / slope, farAt = (far - from.z) / slope, mouthAt = -from.z / slope;
  start = max(max((-b - root) / a, min(nearAt, farAt)), 0.0);
  float stop = min((-b + root) / a, max(nearAt, farAt));
  if (way.z < 0.0) start = max(start, mouthAt);
  else if (length(from.xy + way.xy * mouthAt) > ${glslNumber(FIRE.mouth)}) stop = min(stop, mouthAt);
  room = stop - start;
  return room > 0.0;
}
vec3 heart(vec3 p, float away, float slant, float reach, float seed, float pixel) {
  float z = -p.z, s = clamp(z / reach, 0.0, 1.2), beat = mix(${glslNumber(1 - FLAME.pinch)}, 1.0, 1.0 - abs(2.0 * fract(max(z, 0.0) / ${glslNumber(FLAME.cell)} + ${glslNumber(FLAME.cellFrom)}) - 1.0));
  float held = clamp((fireNoise(vec3(seed * 1.3, 3.1, (z - uFlow.y) * ${glslNumber(FLAME.snapGrain)})) - mix(${span2(FLAME.snapCut)}, s * ${glslNumber(FLAME.snap)})) * ${glslNumber(FLAME.snapEdge)}, 0.0, 1.0);
  float wide = ${glslNumber(FLAME.thin)} * mix(${glslNumber(FLAME.frayed)}, 1.0, held) * beat + ${glslNumber(FLAME.widen)} * s, drawn = max(wide, away * pixel);
  float glow = exp(-dot(p.xy, p.xy) / (drawn * drawn)) * 1.772 * wide * wide / (drawn * sqrt(slant)) * held * beat * smoothstep(${glslNumber(-FIRE.bore)}, ${glslNumber(-FIRE.bore * 0.3)}, z);
  return mix(${glslVector(FLAME.coreBlue)}, mix(${glslVector(FLAME.coreHot)}, ${glslVector(FLAME.coreWarm)}, smoothstep(${span2(FLAME.turn)}, s)), smoothstep(${span2(FLAME.blueTo)}, s)) * glow;
}
void plume(vec3 from, vec3 way, vec2 draft, vec4 shape, vec4 wane, float seed, float jitter, float pixel, inout vec3 light, inout float through) {
  from.xy += draft * from.z;
  way.xy += draft * way.z;
  float reach = max(shape.x, 0.05), start, room;
  if (!span(from, way, -reach, start, room)) return;
  float slant = max(dot(way.xy, way.xy), 0.00001), closest = -dot(from.xy, way.xy) / slant, middle = clamp(closest, start, start + room);
  bool ahead = closest >= start && closest <= start + room;
  vec3 core = ahead ? heart(from + way * closest, closest, slant, reach, seed, pixel) * wane.x : vec3(0.0);
  for (int i = 0; i < ${FIRE.steps}; i++) {
    float u = (float(i) + jitter) * ${glslNumber(2 / FIRE.steps)} - 1.0, side = u < 0.0 ? middle - start : start + room - middle;
    float at = middle + side * u * (0.35 + 0.65 * u * u), stride = side * ${glslNumber(2 / FIRE.steps)} * (0.35 + 1.95 * u * u);
    if (ahead && (at >= closest || i == ${FIRE.steps - 1})) {
      light += through * shape.y * core;
      ahead = false;
    }
    vec3 p = from + way * at;
    float z = -p.z, s = clamp(z / reach, 0.0, 1.0), ring = (length(p.xy) - ${glslNumber(FLAME.sheath.radius)}) / ${glslNumber(FLAME.sheath.width)}, far = max(z, 0.0) / ${glslNumber(FLAME.sheath.length)};
    p.x -= (sin(z * 11.0 - uClock * 151.0 + seed) + 0.6 * sin(z * 21.0 - uClock * 223.0 + seed * 2.7)) * ${glslNumber(FLAME.sway)} * s * s;
    p.y -= ${glslNumber(FLAME.curl)} * z * max(z, 0.0);
    float radius = max(shape.w * mix(${glslNumber(FLAME.root)}, ${glslNumber(FLAME.wide)}, smoothstep(0.0, ${glslNumber(FLAME.open)}, z)) * (1.0 - ${glslNumber(FLAME.taper)} * s), 0.001), edge = dot(p.xy, p.xy) / (radius * radius);
    vec2 fan = p.xy * ${glslNumber(FLAME.root)} / radius;
    float m = fireNoise(vec3(fan.x * ${glslNumber(FLAME.coarse[0])} + seed * 3.0, fan.y * ${glslNumber(FLAME.coarse[0])} + seed, (z - uFlow.y) * ${glslNumber(FLAME.coarse[1])})), bend = (m - 0.5) * ${glslNumber(FLAME.warp)};
    vec3 grain = vec3(fan.x * ${glslNumber(FLAME.fine[0])} + seed + bend, fan.y * ${glslNumber(FLAME.fine[0])} + bend, (z - uFlow.x) * ${glslNumber(FLAME.fine[1])});
    float f = mix(m, fireNoise(grain) * 0.62 + fireNoise(grain * vec3(2.1, 2.1, 2.0) + 11.3) * 0.38, ${glslNumber(FLAME.fineShare)});
    float brim = 1.0 - smoothstep(${span2(FLAME.brim)}, edge), stays = smoothstep(wane.w, wane.w + ${glslNumber(FLAME.leave)}, z);
    float dense = clamp((f - mix(${span2(FLAME.cut)}, s) - ${glslNumber(FLAME.cutEdge)} * edge - wane.z) * ${glslNumber(FLAME.tear)}, 0.0, 1.0) * brim * stays;
    float heat = ${glslNumber(FLAME.heat.root)} - ${glslNumber(FLAME.heat.along)} * s - ${glslNumber(FLAME.heat.edge)} * edge + (f - 0.5) * ${glslNumber(FLAME.heat.grain)} + shape.z;
    float soot = clamp((m - 0.42) * 3.0, 0.0, 1.0) * smoothstep(0.5, 0.95, s) * brim * stays * min(shape.y * 2.0, 1.0) * ${glslNumber(FLAME.soot)};
    vec3 gas = mix(${glslVector(FLAME.base)} * clamp(f * 1.6 - 0.2, 0.0, 1.0), burn(heat) * mix(${span2(FLAME.gain)}, s), smoothstep(${span2(FLAME.baseTo)}, z));
    vec3 fire = gas * dense + ${glslVector(FLAME.sheath.colour)} * wane.y * exp(-ring * ring - far * far) * smoothstep(0.0, 0.018, z);
    light += through * stride * (fire * shape.y + soot * ${glslVector(FLAME.sootColour)});
    through *= exp(-(dense * clamp(heat, 0.0, 1.0) * ${glslNumber(FLAME.soak)} * shape.y + soot) * stride);
  }
}
vec3 pipeGlow(vec3 from, vec3 way) {
  if (way.z < 0.0001) return vec3(0.0);
  vec2 at = from.xy - way.xy * from.z / max(way.z, 0.0001);
  float spare = ${glslNumber(FIRE.mouth * FIRE.mouth)} - dot(at, at);
  if (spare <= 0.0) return vec3(0.0);
  float a = max(dot(way.xy, way.xy), 0.00001), b = dot(at, way.xy), deep = (sqrt(b * b + a * spare) - b) / a * way.z;
  float h = uGlow * mix(${glslNumber(PIPE.lip)}, 1.0, smoothstep(0.0, ${glslNumber(PIPE.deep)}, deep));
  return burn(h * ${glslNumber(PIPE.tone)}) * h * h * ${glslNumber(PIPE.gain)} * smoothstep(0.0, ${glslNumber(FIRE.mouth * FIRE.mouth * PIPE.brim)}, spare);
}
void main() {
  vec3 way = normalize(vPlace - vEye), light = vec3(0.0);
  float through = 1.0, pixel = length(fwidth(way)) * ${glslNumber(FIRE.pixelShare)}, jitter = mix(${FIRE.shake.join(', ')}, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uClock * 37.0));
  for (int i = 0; i < ${pipes * 2}; i++) if (uShape[i].y > 0.0) plume(vEye - uTips[i / 2], way, uDraft[i / 2], uShape[i], uWane[i], uSeeds[i], jitter, pixel, light, through);
  if (uGlow > ${glslNumber(PIPE.dark)}) for (int i = 0; i < ${pipes}; i++) light += through * pipeGlow(vEye - uTips[i], way);
  light.g = max(light.g, light.r > light.b ? light.b + (light.r - light.b) * 0.5 * light.b / max(light.r, 0.001) : light.r + (light.b - light.r) * 0.45);
  float seen = max(max(light.r, light.g), light.b) + (1.0 - through) * 0.3;
  if (seen < ${glslNumber(FIRE.faint)}) discard;
  gl_FragColor = vec4(light, 1.0 - through) * smoothstep(${glslNumber(FIRE.faint)}, ${glslNumber(FIRE.clear)}, seen);
}`;

const scatter = (at: number): number => {
  const wild = Math.sin(at * 127.1 + 3.7) * 43758.5453;
  return wild - Math.floor(wild);
};

export function flicker(clock: number, seed: number): number {
  let sum = 0;
  for (const [rate, share] of JET.beats) {
    const at = clock * rate + seed, whole = Math.floor(at), part = at - whole;
    sum += share * lerp(scatter(whole), scatter(whole + 1), part * part * (3 - 2 * part));
  }
  return sum;
}

function fireBox(tips: readonly THREE.Vector3[]): THREE.BufferGeometry {
  const { side, drop, lift, length } = FIRE.box, room = new THREE.Box3().setFromPoints([...tips]);
  room.min.add(new THREE.Vector3(-side, -drop, -length));
  room.max.add(new THREE.Vector3(side, lift, 0));
  const size = room.getSize(new THREE.Vector3()), middle = room.getCenter(new THREE.Vector3());
  return new THREE.BoxGeometry(size.x, size.y, size.z).translate(middle.x, middle.y, middle.z);
}

function burstInto(shape: THREE.Vector4, wane: THREE.Vector4, burst: Burst): number {
  const life = burst.age / burst.seconds;
  if (life < 0 || life >= 1) {
    shape.y = 0;
    return 0;
  }
  const gone = Math.max(0, (life - POP.holds) / (1 - POP.holds)), thrown = 1 - (1 - Math.min(1, life * POP.haste)) ** 2;
  const reach = burst.length * lerp(POP.first, 1, thrown) + POP.drift * gone, [stays, past] = POP.parted;
  shape.set(reach, burst.power * lerp(...POP.level, life), lerp(...POP.heat, life) + POP.chill * gone, lerp(...POP.fat, life));
  wane.set(Math.max(0, 1 - life * POP.core), 0, lerp(...POP.ripe, life) + POP.torn * gone, stays + gone * (reach + past));
  return burst.power * (1 - life) ** SPILL.fade;
}

export function createExhaustBackfire(outlets: readonly THREE.Object3D[]) {
  const mount = outlets[0], clock = { value: 0 }, glowing = { value: 0 }, flow = new THREE.Vector2();
  const tips = outlets.map((outlet) => outlet.position.clone().sub(mount?.position ?? outlet.position));
  const middle = outlets.reduce((sum, { position }) => sum + position.x, 0) / Math.max(1, outlets.length);
  const pipes = outlets.map(({ position }, index) => ({
    draft: new THREE.Vector2(0, FLAME.climb), side: Math.sign(position.x - middle),
    jet: new THREE.Vector4(), jetWane: new THREE.Vector4(), pop: new THREE.Vector4(), popWane: new THREE.Vector4(), burst: spentBurst(), seed: index * POP.seedStep,
  }));
  const seeds = pipes.flatMap(({ seed }) => [seed, seed + POP.seedStep / 2]), flames: THREE.Mesh[] = [], started: number[] = [];
  if (mount) {
    const flame = new THREE.Mesh(fireBox(tips), new THREE.ShaderMaterial({
      uniforms: {
        uTips: { value: tips }, uShape: { value: pipes.flatMap(({ jet, pop }) => [jet, pop]) }, uWane: { value: pipes.flatMap(({ jetWane, popWane }) => [jetWane, popWane]) },
        uSeeds: { value: seeds }, uDraft: { value: pipes.map(({ draft }) => draft) }, uFlow: { value: flow }, uClock: clock, uGlow: glowing,
      },
      vertexShader: FIRE_VERTEX,
      fragmentShader: fireFragment(tips.length),
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: true,
    }));
    flame.name = 'BackfireFlame';
    flame.renderOrder = FIRE.renderOrder;
    flame.visible = false;
    mount.add(flame);
    flames.push(flame);
  }
  const spill = new THREE.PointLight(SPILL.colour, 0, SPILL.distance, SPILL.decay);
  spill.name = 'BackfireSpill';
  spill.position.z = -SPILL.behind;
  mount?.add(spill);
  let primary = 0, glow = 0, puffs = 0, busy = false;
  const light = ({ seconds, length, power, second, lag }: (typeof POP.volley)[keyof typeof POP.volley]): void => {
    if (pipes.length === 0) return;
    primary = (primary + 1) % pipes.length;
    outlets[primary]?.add(spill);
    for (const [index, seed] of seeds.entries()) seeds[index] = (seed + POP.seedStep) % POP.seedWrap;
    for (const [index, { burst }] of pipes.entries()) {
      const share = index === primary ? 1 : second;
      if (share > 0) Object.assign(burst, { age: index === primary ? 0 : -lag, seconds, length: length * share, power: power * lerp(share, 1, 0.5), smoked: false });
    }
  };
  const show = ({ burn, flash, swell }: ExhaustBurn, dt: number): void => {
    let beats = 0, flare = 0;
    busy = burn > 0;
    started.length = 0;
    for (const [index, { jet, jetWane, pop, popWane, burst, seed }] of pipes.entries()) {
      const beat = flicker(clock.value, seed), sputter = lerp(1, lerp(...JET.sputter.share, flicker(clock.value * JET.sputter.rate, seed + JET.sputter.shift)), swell);
      const { pace, shift, long, fat } = JET.apart, own = flicker(clock.value * pace, seed + shift);
      const reach = lerp(...JET.length, beat) * lerp(...long, own) * lerp(JET.kindling, 1, burn) * (1 + JET.stretch.flash * flash + JET.stretch.swell * swell);
      beats += beat;
      jet.set(Math.min(reach, JET.longest), burn * (1 + JET.gain.flash * flash + JET.gain.swell * swell) * sputter, JET.heat.flash * flash + JET.heat.swell * swell + JET.heat.dying * (1 - burn), lerp(...fat, own) * (1 + JET.fat.flash * flash + JET.fat.swell * swell));
      jetWane.set(burn * burn, burn, JET.torn * (1 - burn), STAYS);
      flare = Math.max(flare, burstInto(pop, popWane, burst));
      if (burst.age < burst.seconds) busy = true;
      if (burst.age >= 0 && burst.age - dt < 0) started.push(index);
      if (!burst.smoked && burst.age >= burst.seconds * POP.smokeAt) {
        burst.smoked = true;
        puffs++;
      }
    }
    spill.intensity = SPILL.intensity * flare;
    glow = burn * lerp(...GLOW.beat, beats / Math.max(1, pipes.length)) * (1 + GLOW.flash * flash + GLOW.swell * swell);
    for (const flame of flames) flame.visible = busy || glowing.value > PIPE.dark;
  };
  return {
    flames,
    get started(): readonly number[] { return started; },
    get glow() { return glow; },
    get heat() { return glowing.value; },
    get puffs() { return puffs; },
    reset() {
      for (const { burst } of pipes) Object.assign(burst, { age: burst.seconds, smoked: true });
      glowing.value = 0;
      show(COLD, 0);
    },
    update(shot: Backfire | null, dt: number, burn: ExhaustBurn = COLD, wind: ExhaustWind = STILL) {
      if (!busy && !shot && burn.burn <= 0 && !burn.spent && glowing.value <= PIPE.dark) {
        started.length = 0;
        clock.value %= FIRE.clockWrap;
        flow.set(flow.x % FIRE.flowWrap, flow.y % FIRE.flowWrap);
        return;
      }
      const { fine, coarse } = FLAME.flow;
      clock.value += dt;
      flow.set(flow.x + (fine[0] + fine[1] * wind.speed) * dt, flow.y + (coarse[0] + coarse[1] * wind.speed) * dt);
      const { aside, splay, climb, wag } = FLAME, sway = (from: number): number => flicker(clock.value * wag.pace, from) * 2 - 1;
      for (const { burst, draft, side, seed } of pipes) {
        burst.age = Math.min(burst.seconds, burst.age + dt);
        draft.set(clamp(wind.aside + side * splay + wag.aside * sway(seed + wag.shift), -aside, aside), climb + wag.lick * sway(seed + wag.shift * 2));
      }
      if (burn.spent) light(POP.volley.last);
      else if (shot && burn.burn <= 0) light(POP.volley[shot]);
      const fired = pipes.filter(({ burst }) => burst.age === 0).length;
      glowing.value = Math.min(1, damp(glowing.value, burn.burn, burn.burn > glowing.value ? PIPE.warm : PIPE.cool, dt) + PIPE.pop * fired);
      show(burn, dt);
    },
  };
}
