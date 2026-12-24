import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { carHull, type CarHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { between } from '../world/random.ts';
import { puffSheets, type PuffSheets } from './puff-sheets.ts';

export const TYRE_SMOKE = {
  capacity: 420,
  waitFrames: 60,
  rate: 150,
  push: { from: 0.04, full: 0.42, least: 0.5, slow: 0.2, fast: 62 },
  spread: { fast: 42, size: 0.46, life: 0.72 },
  contact: [0.1, 0.02],
  cells: 16,
  cellShare: 0.985,
  life: [0.7, 1.25],
  carry: [0.79, 0.85],
  drag: 1.6,
  aside: 1,
  rise: [0.5, 1.6],
  start: [0.42, 0.6],
  end: [1.7, 2.6],
  grow: 3.5,
  stretch: 0.8,
  streams: [6, 30],
  sit: 0.27,
  turn: [-1.1, 1.1],
  alpha: [0.82, 0.97],
  appear: 0.045,
  fades: 0.36,
  worn: 0.6,
  wear: [0.38, 0.16],
  inside: 0.8,
  soft: { blur: 2.1, rim: 0.42, ground: 0.24, even: { day: 0.08, night: 0.36 } },
  nearFade: { player: [1.35, 2.5], rival: [2.4, 5.5] },
  back: { least: 0.08, most: 0.92, thick: 3 },
  high: { metres: [0, 1.4], share: [0.55, 1] },
  day: { key: [0.72, 0.7, 0.66], way: [0.55, 0.4, 0.73], air: [0.12, 0.142, 0.176], ahead: 0.4 },
  night: { key: [0.75, 0.7, 0.61], way: [0.2, 0.94, -0.28], air: [0.15, 0.152, 0.155] },
  tail: { at: [0, 0.74, -2.3], colour: [0.34, 0.08, 0.025], reach: 0.8, day: 0.3, rest: 0.45 },
  spare: {
    cars: 4, behind: 0.2, least: 0.0001, player: [90, 100], rival: [0.35, 1.5],
    boxes: [
      { low: [-0.965, 0.03, -0.849], high: [0.965, 0.69, 0.985] },
      { low: [-0.9, 0.33, -1], high: [0.9, 0.82, -0.849] },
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

const { soft, back, high, day, night, tail, cut, spare } = TYRE_SMOKE;
const unit = (way: readonly [number, number, number]): string => vector(new THREE.Vector3(...way).normalize().toArray());

const VERTEX = `attribute vec4 aPlace; attribute vec4 aLook; attribute vec2 aFrom;
uniform mat4 uCars[${spare.cars}]; uniform vec3 uTail; uniform vec3 uStream; uniform float uDark;
varying vec4 vAt; varying vec3 vRay; varying vec4 vPuff; varying vec3 vKey; varying vec4 vTail; varying vec3 vPlayer; varying vec3 vPlayerRay; varying vec4 vOwn; varying vec3 vOwnRay;
vec3 turnedInto(vec3 way, float c, float s){ return vec3(c * way.x + s * way.y, c * way.y - s * way.x, way.z); }
void main(){
  float size = aPlace.w, c = cos(aLook.y), s = sin(aLook.y), away = -(viewMatrix * vec4(aPlace.xyz, 1.0)).z;
  float shown = aLook.z * (aFrom.y > 0.5 ? smoothstep(${TYRE_SMOKE.nearFade.rival.map(number).join(', ')}, away) : smoothstep(${TYRE_SMOKE.nearFade.player.map(number).join(', ')}, away));
  if (shown <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAt = vPuff = vTail = vOwn = vec4(0.0); vRay = vKey = vPlayer = vPlayerRay = vOwnRay = vec3(0.0);
    return;
  }
  vec2 corner = position.xy, turned = vec2(c * corner.x + s * corner.y, c * corner.y - s * corner.x);
  mat3 seen = mat3(viewMatrix);
  vec2 stream = (seen * uStream).xy, wide = corner + stream * dot(corner, stream) * ${number(TYRE_SMOKE.stretch)};
  vec3 place = aPlace.xyz + (vec3(seen[0].x, seen[1].x, seen[2].x) * wide.x + vec3(seen[0].y, seen[1].y, seen[2].y) * wide.y) * size * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  mat4 own = uCars[int(aFrom.y + 0.5)];
  vRay = place - cameraPosition;
  vPlayer = (uCars[0] * vec4(place, 1.0)).xyz;
  vPlayerRay = mat3(uCars[0]) * vRay;
  vOwn = vec4((own * vec4(place, 1.0)).xyz, min(aFrom.y, 1.0));
  vOwnRay = mat3(own) * vRay;
  vAt = vec4((vec2(mod(aLook.x, 4.0), floor(aLook.x * 0.25)) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * TYRE_SMOKE.cellShare)}) * 0.25, turned);
  float above = place.y - aFrom.x;
  vPuff = vec4(shown, aLook.w, above / (size * ${number(soft.ground)}), mix(${high.share.map(number).join(', ')}, smoothstep(${high.metres.map(number).join(', ')}, above)));
  vec3 sun = seen * normalize(mix(${unit(day.way)}, ${unit(night.way)}, uDark));
  vKey = turnedInto(normalize(vec3(sun.xy, sun.z * mix(${number(day.ahead)}, 1.0, uDark))), c, s);
  vec3 way = uTail - place;
  float metres = length(way);
  vTail = vec4(turnedInto(seen * (way / max(metres, 0.01)), c, s), 1.0 / (1.0 + metres * metres / ${number(Number((tail.reach ** 2).toFixed(4)))}));
}`;

const FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tShade; uniform float uDark; uniform float uGlow;
varying vec4 vAt; varying vec3 vRay; varying vec4 vPuff; varying vec3 vKey; varying vec4 vTail; varying vec3 vPlayer; varying vec3 vPlayerRay; varying vec4 vOwn; varying vec3 vOwnRay;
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
void main(){
  vec4 near = texture2D(tLight, vAt.xy, ${number(soft.blur)});
  near.a *= 1.0 - smoothstep(${number(soft.rim)}, 1.0, length(vAt.zw));
  if (near.a < ${number(cut.puff)}) discard;
  float alpha = near.a * smoothstep(vPuff.y - ${number(TYRE_SMOKE.wear[0])}, vPuff.y + ${number(TYRE_SMOKE.wear[1])}, near.b * ${number(TYRE_SMOKE.inside)} + near.a * ${number(Number((1 - TYRE_SMOKE.inside).toFixed(3)))}) * vPuff.x * smoothstep(0.0, 1.0, vPuff.z);
  if (alpha < ${number(cut.shown)}) discard;
  vec2 shade = texture2D(tShade, vAt.xy, ${number(soft.blur)}).rg;
  vec3 far = vec3(shade, ${number(back.least)} + ${number(back.most)} * exp(-near.a * ${number(back.thick)}));
  float even = (near.r + near.g + near.b + shade.r + shade.g) * 0.2;
  vec3 light = mix(${vector(day.key)}, ${vector(night.key)}, uDark) * mix(sixWay(vKey, near.rgb, far), even, mix(${number(soft.even.day)}, ${number(soft.even.night)}, uDark)) * vPuff.w + mix(${vector(day.air)}, ${vector(night.air)}, uDark) * even;
  light += ${vector(tail.colour)} * uGlow * vTail.w * (0.3 * even + 0.7 * sixWay(vTail.xyz, near.rgb, far));
  float metres = length(vRay);
  alpha *= besideCar(vPlayer, vPlayerRay / metres, vec2(${spare.player.map(number).join(', ')}));
  if (vOwn.w > 0.5) alpha *= besideCar(vOwn.xyz, vOwnRay / metres, vec2(${spare.rival.map(number).join(', ')}));
  gl_FragColor = vec4(light, alpha);
}`;

const STRIDE = 16, CUT = Math.SQRT2 - 1;
const OCTAGON = [[-CUT, -1], [CUT, -1], [1, -CUT], [1, CUT], [CUT, 1], [-CUT, 1], [-1, CUT], [-1, -CUT]] as const;
const pick = ([low, highest]: readonly [number, number]): number => between(Math.random, low, highest);

export interface SmokePush {
  readonly rate: number;
  readonly thick: number;
}

export function rearSmoke(demand: number, speed: number): SmokePush {
  const { from, full, least, slow, fast } = TYRE_SMOKE.push, share = smoothstep(from, full, demand);
  return share > 0 ? { rate: TYRE_SMOKE.rate * lerp(least, 1, share) * lerp(slow, 1, smoothstep(0, fast, speed)), thick: Math.sqrt(share) } : { rate: 0, thick: 0 };
}

export const puffSize = (start: number, end: number, age: number): number => end + (start - end) * Math.exp(-TYRE_SMOKE.grow * age);
export const puffAlpha = (alpha: number, age: number, life: number): number => alpha * clamp(age / TYRE_SMOKE.appear, 0, 1) * (1 - smoothstep(TYRE_SMOKE.fades, 1, age / life));

const boxOf = ({ halfWidth, front, rear, tall }: SmokedHull): THREE.Matrix4 => new THREE.Matrix4().makeScale(halfWidth, tall, (front - rear) / 2).setPosition(0, 0, (front + rear) / 2);

export function createTyreSmoke(sheets: PuffSheets = puffSheets()): TyreSmoke {
  const { capacity } = TYRE_SMOKE, state = new Float32Array(capacity * STRIDE), geometry = new THREE.InstancedBufferGeometry(), own = new THREE.Vector3(...tail.at);
  const places = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4), looks = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4), froms = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(OCTAGON.flatMap(([x, y]) => [x, y, 0])), 3));
  geometry.setIndex(OCTAGON.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
  for (const [name, attribute] of [['aPlace', places], ['aLook', looks], ['aFrom', froms]] as const) geometry.setAttribute(name, attribute.setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = 0;
  const uniforms = { tLight: { value: sheets.light }, tShade: { value: sheets.shade }, uCars: { value: Array.from({ length: spare.cars }, () => new THREE.Matrix4()) }, uTail: { value: new THREE.Vector3() }, uStream: { value: new THREE.Vector3() }, uDark: { value: 1 }, uGlow: { value: 0 } };
  const object = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'tyre smoke', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite: false, ...HOLDS_SHAPE }));
  object.name = 'tyre smoke';
  object.frustumCulled = false;
  object.layers.set(UNREFLECTED_LAYER);
  let alive = 0, fresh = 0, frames = 0, ready = false, next = 0;
  const at = (index: number): number => state[index] ?? 0;
  const follow = (car: number, root: THREE.Matrix4, hull: SmokedHull): void => {
    uniforms.uCars.value[car]?.multiplyMatrices(root, boxOf(hull)).invert();
  };
  return {
    object,
    get ready() { return ready; },
    get count() { return alive; },
    follow,
    puff({ x, y, z, vx, vz, ground, thick, late, car }) {
      if (alive >= capacity) return;
      const carry = pick(TYRE_SMOKE.carry), { aside, spread } = TYRE_SMOKE, moving = smoothstep(0, spread.fast, Math.hypot(vx, vz));
      const ways = [vx * carry + between(Math.random, -aside, aside), pick(TYRE_SMOKE.rise), vz * carry + between(Math.random, -aside, aside)] as const;
      state.set([
        x + ways[0] * late, y + ways[1] * late, z + ways[2] * late, ...ways,
        late, pick(TYRE_SMOKE.life) * lerp(spread.life, 1, moving), pick(TYRE_SMOKE.start), pick(TYRE_SMOKE.end) * lerp(spread.size, 1, moving), next, Math.random() * Math.PI * 2, pick(TYRE_SMOKE.turn), pick(TYRE_SMOKE.alpha) * thick, ground, car,
      ], alive++ * STRIDE);
      fresh += 1;
      next = (next + 7) % TYRE_SMOKE.cells;
    },
    update(dt, { car, vx, vz, daylight, braking }) {
      if (++frames === TYRE_SMOKE.waitFrames) void sheets.load().then(() => { ready = true; }, (error: unknown) => console.warn('The tyre smoke keeps its plain look.', error));
      if (alive === 0) return;
      const settled = alive - fresh;
      let kept = 0;
      fresh = 0;
      for (let read = 0; read < alive; read++) {
        const r = read * STRIDE, moved = read < settled ? dt : 0, drag = Math.exp(-TYRE_SMOKE.drag * moved), age = at(r + 6) + moved;
        if (age >= at(r + 7)) continue;
        const w = kept++ * STRIDE;
        if (w !== r) state.copyWithin(w, r, r + STRIDE);
        const size = puffSize(at(w + 8), at(w + 9), age);
        for (const axis of [0, 1, 2]) {
          state[w + 3 + axis] = at(w + 3 + axis) * drag;
          state[w + axis] = at(w + axis) + at(w + 3 + axis) * moved;
        }
        state[w + 1] = Math.max(at(w + 1), at(w + 14) + size * TYRE_SMOKE.sit);
        state[w + 6] = age;
      }
      alive = kept;
      for (let i = 0; i < alive; i++) {
        const s = i * STRIDE, into = alive - 1 - i, age = at(s + 6), life = at(s + 7);
        places.setXYZW(into, at(s), at(s + 1), at(s + 2), puffSize(at(s + 8), at(s + 9), age));
        looks.setXYZW(into, at(s + 10), at(s + 11) + at(s + 12) * age, puffAlpha(at(s + 13), age, life), age / life * TYRE_SMOKE.worn);
        froms.setXY(into, at(s + 14), at(s + 15));
      }
      geometry.instanceCount = alive;
      for (const attribute of [places, looks, froms]) attribute.needsUpdate = true;
      const dark = 1 - clamp(daylight, 0, 1), speed = Math.hypot(vx, vz);
      follow(0, car, carHull('player'));
      uniforms.uTail.value.copy(own).applyMatrix4(car);
      uniforms.uStream.value.set(vx, 0, vz).multiplyScalar(smoothstep(...TYRE_SMOKE.streams, speed) / Math.max(speed, 1));
      uniforms.uDark.value = dark;
      uniforms.uGlow.value = lerp(tail.day, 1, dark) * lerp(tail.rest, 1, clamp(braking, 0, 1));
    },
    clear() {
      alive = fresh = 0;
      geometry.instanceCount = 0;
    },
  };
}
