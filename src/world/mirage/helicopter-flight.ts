import { clamp, lerp, mod, smoothstep, wrapAngle } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';

export type Post = readonly [station: number, ahead: number, right: number, up: number, turn: number];
type Wave = readonly [pace: number, from: number, size: number];

export const FLIGHT = {
  posts: [
    [0, 40.4, 7.4, 11.2, -0.6], [60.1, 42.3, 7.6, 12.9, -0.45], [108.2, 45.8, 10.8, 13.8, -0.33], [168.2, 48.1, 13.4, 11.4, -0.22], [216.3, 47, 19.9, 9.8, -0.14], [276.4, 58.9, 27.8, 13, -0.04],
    [324.5, 68.1, 34, 19.7, 0.03], [384.5, 64.1, 41.8, 27.8, 0.11], [432.6, 55, 42, 31.5, 0.18], [492.7, 51.2, 37, 34.4, 0.26], [540.8, 58.1, 34.7, 34, 0.32], [600.8, 77.6, 31.5, 28.6, 0.35],
    [648.9, 85.8, 23.3, 24.4, 0.35], [709, 81.9, 18.1, 21.2, 0.35], [757.1, 76, 20.5, 20.2, 0.35], [817.1, 73.6, 20.4, 19.7, 0.33], [865.2, 73.6, 18.4, 19.6, 0.32], [925.3, 73.3, 17, 19.7, 0.3],
    [973.4, 70, 19.1, 20, 0.29], [1033.4, 74.5, 28.2, 20, 0.27], [1081.5, 80.9, 27, 20, 0.26], [1141.6, 82.8, 17.2, 20.8, 0.24], [1189.7, 77.3, 12.2, 21.6, 0.23], [1249.8, 72.2, 17.1, 21.7, 0.21],
    [1297.8, 67.3, 22, 20.5, 0.2], [1357.9, 59.3, 24.5, 17.6, 0.21], [1406, 52.1, 24.1, 14.9, 0.23], [1466.1, 44.8, 23, 12.6, 0.24], [1514.1, 42.7, 23, 11.7, 0.25], [1574.2, 44.2, 23.1, 11.6, 0.27],
    [1622.3, 47.8, 23, 11.9, 0.28], [1682.4, 53.8, 23.3, 11.9, 0.3], [1730.4, 57.4, 25.4, 11.6, 0.29], [1790.5, 62.1, 33.7, 11.2, 0.28], [1838.6, 72.1, 36, 9.7, 0.27], [1898.7, 78.3, 31.4, 8.9, 0.25],
    [1946.7, 75.7, 27.2, 10.3, 0.24], [2006.8, 68.8, 25, 13.9, 0.22], [2054.9, 64.7, 29.7, 16.4, 0.21], [2115, 65.3, 38, 16.2, 0.18], [2163, 68.5, 42.6, 12.7, 0.12], [2223.1, 74.3, 44.9, 8.1, 0.04],
    [2271.2, 84.9, 39.8, 6.4, -0.03], [2331.3, 82.6, 27.2, 9.6, -0.11], [2379.3, 70.7, 19.1, 12.6, -0.17], [2439.4, 53.9, 16.2, 14.8, -0.28], [2487.5, 45.8, 16.7, 14.4, -0.38], [2547.6, 41.8, 11.9, 12.2, -0.5],
  ],
  gravity: 9.81,
  pull: 1.7,
  settle: 0.18,
  paceSettle: 0.28,
  most: { speed: 112, hidden: 150, push: 29, hiddenPush: 44, climb: 24, lift: 14, sink: 8, turn: 1.3, spin: 2.6, tilt: 1.9, close: 46, launch: 14 },
  astray: [12, 38],
  brake: 0.55,
  lean: { pitch: 0.17, roll: 0.5, response: 5.6, perSpeed: 0.001 },
  yaw: { pull: 2.6, slow: 9, fast: 32, damping: 0.8, toCars: 0.62 },
  drift: { side: 0.75, up: 0.42, turn: 0.035, calm: 26 },
  wobble: { sway: [[0.71, 0, 0.6], [0.43, 1.7, 0.4]], surge: [[0.57, 0.8, 0.6], [0.31, 4, 0.4]], bob: [[0.83, 2.2, 0.6], [0.37, 0, 0.4]] },
  nearest: 0.001,
  step: 1 / 60,
  longest: 0.12,
  cut: 45,
} as const satisfies { readonly posts: readonly Post[]; readonly wobble: Readonly<Record<string, readonly Wave[]>> } & Record<string, unknown>;

export interface Knot {
  readonly value: number;
  readonly slope: number;
  readonly bend: number;
}

export function loopCurve(stops: readonly number[], values: readonly number[], period: number): (at: number) => Knot {
  const count = stops.length, stop = (i: number): number => (stops[mod(i, count)] ?? 0) + Math.floor(i / count) * period, value = (i: number): number => values[mod(i, count)] ?? 0;
  const rows = Array.from({ length: count }, (_, i) => {
    const row = new Array<number>(count + 1).fill(0), before = stop(i) - stop(i - 1), after = stop(i + 1) - stop(i);
    row[mod(i - 1, count)] = before / 6;
    row[i] = (before + after) / 3;
    row[mod(i + 1, count)] = after / 6;
    row[count] = (value(i + 1) - value(i)) / after - (value(i) - value(i - 1)) / before;
    return row;
  });
  rows.forEach((pivot, i) => {
    const scale = pivot[i] ?? 1;
    for (let k = i; k <= count; k++) pivot[k] = (pivot[k] ?? 0) / scale;
    for (const row of rows) {
      const share = row === pivot ? 0 : row[i] ?? 0;
      if (share !== 0) for (let k = i; k <= count; k++) row[k] = (row[k] ?? 0) - share * (pivot[k] ?? 0);
    }
  });
  const bends = rows.map((row) => row[count] ?? 0), first = stops[0] ?? 0;
  return (at) => {
    const here = first + mod(at - first, period), next = stops.findIndex((each) => each > here), i = (next < 0 ? count : next) - 1, wide = stop(i + 1) - stop(i), b = (here - stop(i)) / wide, a = 1 - b, low = bends[i] ?? 0, high = bends[mod(i + 1, count)] ?? 0;
    return {
      value: a * value(i) + b * value(i + 1) + ((a ** 3 - a) * low + (b ** 3 - b) * high) * wide * wide / 6,
      slope: (value(i + 1) - value(i)) / wide + ((3 * b * b - 1) * high - (3 * a * a - 1) * low) * wide / 6,
      bend: a * low + b * high,
    };
  };
}

export interface FlightPlan {
  readonly length: number;
  at(station: number): { readonly x: Knot; readonly y: Knot; readonly z: Knot; readonly yaw: number };
}

export function planFlight(track: Track, posts: readonly Post[] = FLIGHT.posts): FlightPlan {
  const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, { length } = track, stops = posts.map(([station]) => station);
  const spots = posts.map(([station, ahead, right, up]) => {
    const along = mod(station + ahead, length), at = frameAlong(track, along, frame);
    return [at.x - at.nx * right, roadLift(along) + up, at.z - at.nz * right] as const;
  });
  const curve = (pick: number): ((at: number) => Knot) => loopCurve(stops, spots.map((spot) => spot[pick] ?? 0), length), x = curve(0), y = curve(1), z = curve(2);
  const turn = loopCurve(stops, posts.map((post) => post[4]), length), ahead = loopCurve(stops, posts.map((post) => post[1]), length);
  return {
    length,
    at(station) {
      const { tx, tz } = frameAlong(track, mod(station + ahead(station).value, length), frame);
      return { x: x(station), y: y(station), z: z(station), yaw: Math.atan2(tx, tz) + turn(station).value };
    },
  };
}

export interface FlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  yaw: number;
  yawRate: number;
  pitch: number;
  pitchRate: number;
  roll: number;
  rollRate: number;
}

export interface Flight {
  readonly state: FlightState;
  place(station: number, pace?: number): void;
  update(dt: number, station: number, pace: number, hidden?: number): void;
}

const held = (value: number, size: number, most: number): number => (size > most ? value * most / size : value);
const settled = (seconds: number, dt: number): number => 1 - Math.exp(-dt / seconds);
const eased = (value: number, most: number): number => most * Math.tanh(value / most);
const wobbled = (waves: readonly Wave[], clock: number): number => waves.reduce((sum, [pace, from, size]) => sum + Math.sin(clock * pace + from) * size, 0);

export function createFlight(plan: FlightPlan): Flight {
  const { most, pull, lean, drift, gravity, wobble, nearest } = FLIGHT;
  const state: FlightState = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, yaw: 0, yawRate: 0, pitch: 0, pitchRate: 0, roll: 0, rollRate: 0 };
  let ground = 0, clock = 0, last = 0, started = false;
  const leaning = (): readonly [pitch: number, roll: number] => {
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw), lift = gravity + state.ay, ahead = state.ax * sin + state.az * cos, left = state.ax * cos - state.az * sin, speed = state.vx * sin + state.vz * cos;
    return [eased(Math.atan2(ahead, lift) + speed * lean.perSpeed, lean.pitch), eased(Math.atan2(-left, lift), lean.roll)];
  };
  const nose = (planned: number): number => {
    const quick = smoothstep(FLIGHT.yaw.slow, FLIGHT.yaw.fast, Math.hypot(state.vx, state.vz));
    return planned + wrapAngle(Math.atan2(state.vx, state.vz) + FLIGHT.yaw.toCars - planned) * quick;
  };
  const closing = (far: number, push: number): number => Math.min(pull * far / 2, Math.sqrt(2 * push * FLIGHT.brake * far), most.close);
  const step = (dt: number, station: number, gain: number, hidden: number): void => {
    clock += dt;
    const { x, y, z, yaw } = plan.at(station), calm = 1 - smoothstep(0, drift.calm, Math.hypot(state.vx, state.vz)), hurry = Math.max(hidden, smoothstep(...FLIGHT.astray, Math.hypot(x.value - state.x, z.value - state.z))), push = lerp(most.push, most.hiddenPush, hurry), fastest = lerp(most.speed, most.hidden, hurry);
    const sway = wobbled(wobble.sway, clock), surge = wobbled(wobble.surge, clock), bob = wobbled(wobble.bob, clock);
    const ex = x.value + drift.side * sway * calm - state.x, ez = z.value + drift.side * surge * calm - state.z, far = Math.hypot(ex, ez), close = far > nearest ? closing(far, push) / far : 0;
    const wish = (knot: Knot, error: number, speed: number, rate: number): number => 2 * pull * (knot.slope * ground + error * rate - speed) + knot.bend * ground * ground + knot.slope * gain;
    let ax = wish(x, ex, state.vx, close), az = wish(z, ez, state.vz, close);
    const wanted = Math.hypot(ax, az);
    ax = held(ax, wanted, push);
    az = held(az, wanted, push);
    const rise = y.value + drift.up * bob * calm - state.y, ay = clamp(wish(y, rise, state.vy, closing(Math.abs(rise), most.sink) / Math.max(Math.abs(rise), nearest)), -most.sink, most.lift), share = settled(FLIGHT.settle, dt);
    state.ax += (ax - state.ax) * share;
    state.ay += (ay - state.ay) * share;
    state.az += (az - state.az) * share;
    state.vx += state.ax * dt;
    state.vz += state.az * dt;
    state.vy = clamp(state.vy + state.ay * dt, -most.climb, most.climb);
    const speed = Math.hypot(state.vx, state.vz);
    state.vx = held(state.vx, speed, fastest);
    state.vz = held(state.vz, speed, fastest);
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.z += state.vz * dt;
    const { pull: grip, damping } = FLIGHT.yaw, spin = clamp(grip * grip * wrapAngle(nose(yaw) + drift.turn * sway * calm - state.yaw) - 2 * grip * state.yawRate * damping, -most.spin, most.spin);
    state.yawRate = clamp(state.yawRate + spin * dt, -most.turn, most.turn);
    state.yaw = wrapAngle(state.yaw + state.yawRate * dt);
    const [pitch, roll] = leaning(), { response } = lean;
    state.pitchRate = clamp(state.pitchRate + (response * response * (pitch - state.pitch) - 2 * response * state.pitchRate) * dt, -most.tilt, most.tilt);
    state.rollRate = clamp(state.rollRate + (response * response * (roll - state.roll) - 2 * response * state.rollRate) * dt, -most.tilt, most.tilt);
    state.pitch += state.pitchRate * dt;
    state.roll += state.rollRate * dt;
  };
  const place = (station: number, pace = 0): void => {
    const { x, y, z, yaw } = plan.at(station);
    ground = pace;
    last = station;
    started = true;
    Object.assign(state, { x: x.value, y: y.value, z: z.value, vx: x.slope * pace, vy: y.slope * pace, vz: z.slope * pace, ax: x.bend * pace * pace, ay: y.bend * pace * pace, az: z.bend * pace * pace, yawRate: 0, pitchRate: 0, rollRate: 0 });
    state.yaw = wrapAngle(nose(yaw));
    [state.pitch, state.roll] = leaning();
  };
  return {
    state,
    place,
    update(dt, station, pace, hidden = 0) {
      const moved = mod(station - last + plan.length / 2, plan.length) - plan.length / 2, time = Math.min(dt, FLIGHT.longest), steps = Math.ceil(time / FLIGHT.step);
      if (!started || Math.abs(moved - pace * dt) > FLIGHT.cut) return place(station, pace);
      last = station;
      for (let i = 1; i <= steps; i++) {
        const each = time / steps, before = ground;
        ground += (pace - ground) * settled(FLIGHT.paceSettle, each);
        step(each, station - pace * (time - i * each), clamp((ground - before) / each, -most.launch, most.launch), hidden);
      }
    },
  };
}
