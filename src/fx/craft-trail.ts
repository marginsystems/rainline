import * as THREE from 'three';
import { clamp, damp, smoothstep, wrapAngle } from '../../sim/math.ts';
import { FLY, type Craft } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { glslNumber as number } from '../world/mirage/glsl.ts';

export const TRAIL = {
  bodies: 4,
  samples: 256,
  rows: 4,
  step: 1.1,
  tick: 0.05,
  jump: { metres: 9, share: 2.5 },
  outlives: 10,
  halvings: 8,
  hull: [0.25, 0.9],
  low: [3.2, 12],
  lowSpeed: [26, FLY.speed],
  load: { wings: [0.86, 1], bank: [FLY.bankMost + 0.14, FLY.bankMost + 0.46], settles: 6 },
  pull: { rate: 9, from: 14, to: 40 },
  turn: { rate: 7, full: 34 },
  runsDry: 62,
  boatFlame: 0.62,
  lights: [0.62, 0.92],
  burst: { from: 4.2, rise: 1.6, full: 10, lasts: 5 },
  least: 0.002,
  never: -1000,
  tiny: 0.0001,
} as const;

export interface CraftBody {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly airborne: boolean;
  readonly craft: Craft;
}

export interface TrailState {
  head: number;
  count: number;
  metres: number;
  kept: number;
  keptBorn: number;
  born: number;
  yaw: number;
  x: number;
  y: number;
  z: number;
  climb: number;
  pull: number;
  vapour: number;
  turn: number;
  wet: number;
  splash: number;
  quiet: number;
  flame: number;
  wakeAt: number;
  sprayAt: number;
  vapourAt: number;
  trackAt: number;
}

export interface CraftTrail {
  readonly texture: THREE.DataTexture;
  readonly heads: readonly THREE.Vector4[];
  readonly bursts: readonly THREE.Vector4[];
  readonly burstForces: readonly THREE.Vector4[];
  readonly states: readonly Readonly<TrailState>[];
  record(body: number, now: CraftBody | null | undefined, clock: number, dt: number): void;
  clear(body: number): void;
}

const blankState = (): TrailState => ({ head: 0, count: 0, metres: 0, kept: 0, keptBorn: 0, born: 0, yaw: 0, x: 0, y: 0, z: 0, climb: 0, pull: 0, vapour: 0, turn: 0, wet: 0, splash: 0, quiet: 0, flame: 0, wakeAt: TRAIL.never, sprayAt: TRAIL.never, vapourAt: TRAIL.never, trackAt: TRAIL.never });

export const wakeOf = ({ craft, y }: Pick<CraftBody, 'craft' | 'y'>): number => clamp(craft.afloat, 0, 1) * (1 - smoothstep(...TRAIL.hull, y - SEA_LEVEL));

export const lowOf = ({ craft, y, speed }: Pick<CraftBody, 'craft' | 'y' | 'speed'>): number => (craft.kind === 'plane' ? (1 - smoothstep(...TRAIL.low, y - SEA_LEVEL)) * smoothstep(...TRAIL.lowSpeed, speed) : 0);

export function flameOf({ kind, thrust, parts: { jet } }: Pick<Craft, 'kind' | 'thrust' | 'parts'>): number {
  return smoothstep(...TRAIL.lights, jet) * (kind === 'boat' ? clamp((thrust - TRAIL.boatFlame) / (1 - TRAIL.boatFlame), 0, 1) : clamp(thrust, 0, 1));
}

export function vapourOf({ kind, roll, spin, parts }: Pick<Craft, 'kind' | 'roll' | 'spin' | 'parts'>, pull: number): number {
  const { wings, bank } = TRAIL.load;
  if (kind !== 'plane') return 0;
  const banked = smoothstep(...bank, Math.abs(roll)), rolled = Math.sin(Math.min(1, Math.abs(spin)) * Math.PI), pulled = smoothstep(TRAIL.pull.from, TRAIL.pull.to, pull);
  return smoothstep(...wings, parts.wings) * Math.max(banked, rolled, pulled);
}

export function createCraftTrail(): CraftTrail {
  const { bodies, samples, rows } = TRAIL, wide = samples * 4, texels = new Float32Array(wide * rows * bodies);
  const texture = new THREE.DataTexture(texels, samples, rows * bodies, THREE.RGBAFormat, THREE.FloatType);
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  const blank = (): THREE.Vector4[] => Array.from({ length: bodies }, () => new THREE.Vector4()), states = Array.from({ length: bodies }, blankState), heads = blank(), bursts = blank(), burstForces = blank();
  for (const burst of bursts) burst.w = -TRAIL.burst.lasts;

  const put = (body: number, row: number, column: number, a: number, b: number, c: number, d: number): void => {
    const at = (body * rows + row) * wide + column * 4;
    texels[at] = a;
    texels[at + 1] = b;
    texels[at + 2] = c;
    texels[at + 3] = d;
  };

  function clear(body: number): void {
    const state = states[body], burst = bursts[body], head = heads[body];
    if (!state || !burst || !head) return;
    Object.assign(state, blankState());
    burst.w = -TRAIL.burst.lasts;
    head.set(0, 0, 0, 0);
  }

  function step(state: TrailState, now: CraftBody, dt: number): void {
    const { craft } = now, moved = Math.hypot(now.x - state.x, now.y - state.y, now.z - state.z), turned = wrapAngle(now.yaw - state.yaw);
    if (state.metres - state.kept >= TRAIL.step || state.born - state.keptBorn >= TRAIL.tick) {
      state.kept = state.metres;
      state.keptBorn = state.born;
      state.head = (state.head + 1) % samples;
      state.count = Math.min(samples, state.count + 1);
    }
    state.metres += moved;
    state.yaw += turned;
    if (dt > 0) {
      state.pull = damp(state.pull, (craft.climb - state.climb) / dt, TRAIL.pull.rate, dt);
      state.vapour = damp(state.vapour, vapourOf(craft, state.pull), TRAIL.load.settles, dt);
      state.turn = damp(state.turn, clamp(turned / dt * now.speed / TRAIL.turn.full, -1, 1), TRAIL.turn.rate, dt);
    }
    state.wet = craft.kind === 'boat' ? 1 : craft.kind === 'car' ? Math.max(0, state.wet - moved / TRAIL.runsDry) : 0;
  }

  function begin(state: TrailState, now: CraftBody, clock: number): void {
    Object.assign(state, blankState(), { count: 1, yaw: now.yaw, climb: now.craft.climb, keptBorn: clock, born: clock, wet: now.craft.kind === 'boat' ? 1 : 0, splash: now.craft.splash });
  }

  function record(body: number, now: CraftBody | null | undefined, clock: number, dt: number): void {
    const state = states[body], head = heads[body], burst = bursts[body], force = burstForces[body];
    if (!state || !head || !burst || !force) return;
    const gone = now && state.count > 0 && state.quiet === 0 ? Math.hypot(now.x - state.x, now.z - state.z) : 0;
    if (now && gone > TRAIL.jump.metres + now.speed * dt * TRAIL.jump.share) clear(body);
    const flying = now && (now.craft.kind !== 'car' || now.craft.lead > TRAIL.tiny || (state.count > 0 && state.wet > 0));
    if (!flying) {
      state.quiet += dt;
      if (state.count > 0 && state.quiet > TRAIL.outlives) clear(body);
      return;
    }
    if (state.quiet > 0) clear(body);
    if (state.count === 0) begin(state, now, clock);
    else step(state, now, dt);
    const { craft } = now, rose = craft.splash - state.splash;
    if (craft.splash > TRAIL.burst.from && rose > TRAIL.burst.rise) {
      burst.set(now.x, now.z, state.yaw, clock);
      force.set(clamp(craft.splash / TRAIL.burst.full, 0, 1.4), now.speed, 0, 0);
    }
    const wake = wakeOf(now), low = lowOf(now), { vapour } = state, track = craft.kind === 'car' && !now.airborne ? state.wet : 0;
    state.x = now.x;
    state.y = now.y;
    state.z = now.z;
    state.born = clock;
    state.climb = craft.climb;
    state.splash = craft.splash;
    state.quiet = 0;
    state.flame = flameOf(craft);
    if (wake > TRAIL.least) state.wakeAt = clock;
    if (Math.max(wake, low, track) > TRAIL.least) state.sprayAt = clock;
    if (vapour > TRAIL.least) state.vapourAt = clock;
    if (track > TRAIL.least) state.trackAt = clock;
    put(body, 0, state.head, now.x, now.y, now.z, state.yaw);
    put(body, 1, state.head, state.metres, clock, now.speed, now.pitch);
    put(body, 2, state.head, now.roll, wake, craft.splash, state.flame);
    put(body, 3, state.head, low, vapour, track, state.turn);
    head.set(state.head, state.count, state.metres, 1);
    texture.needsUpdate = true;
  }

  return { texture, heads, bursts, burstForces, states, record, clear };
}

export const TRAIL_GLSL = `uniform highp sampler2D tTrail;
uniform vec4 uTrail[${TRAIL.bodies}];
uniform vec4 uBurst[${TRAIL.bodies}];
uniform vec4 uBurstForce[${TRAIL.bodies}];
uniform int uBody;
uniform float uClock;
vec4 trailAt(int row, int back){
  int column = int(uTrail[uBody].x + 0.5) - back;
  if (column < 0) column += ${TRAIL.samples};
  return texelFetch(tTrail, ivec2(column, uBody * ${TRAIL.rows} + row), 0);
}
int trailLast(){ return max(int(uTrail[uBody].y + 0.5) - 1, 0); }
float trailSince(float time){
  int low = 0, high = trailLast();
  for (int i = 0; i < ${TRAIL.halvings}; i++) {
    int middle = (low + high) / 2;
    if (trailAt(1, middle).y > time) low = middle;
    else high = middle;
  }
  float from = trailAt(1, low).y, to = trailAt(1, high).y;
  return float(low) + clamp((from - time) / max(from - to, ${number(TRAIL.tiny)}), 0.0, 1.0) * float(high - low);
}
vec4 trailMix(int row, float back){
  int near = int(floor(back)), last = trailLast();
  return mix(trailAt(row, min(near, last)), trailAt(row, min(near + 1, last)), fract(back));
}
bool trailHolds(float time){ return uTrail[uBody].y > 1.5 && time >= trailAt(1, trailLast()).y; }
mat3 poseOf(float yaw, float pitch, float roll){
  float a = cos(pitch), b = sin(pitch), c = cos(yaw), d = sin(yaw), e = cos(roll), f = sin(roll);
  return mat3(c * e + d * f * b, a * f, c * f * b - d * e, d * e * b - c * f, a * e, d * f + c * e * b, a * d, -b, a * c);
}`;
