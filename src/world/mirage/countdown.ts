import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { nightPhase } from '../../../sim/mirage/world.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { ShotSound } from '../../audio/sounds.ts';
import { finish, LAMPS } from './finish.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { inBarrierGap, stands } from './openings.ts';
import { tileAt } from './place.ts';
import { createTileField, type Tile } from './tiles.ts';

export const COUNT = {
  from: STATION.plateFrom + 14,
  zero: STATION.rampTo,
  until: STATION.spanFrom,
  most: 10,
  intro: [12.8, 45],
  gapSeconds: 0.5,
  slowest: 6,
  ahead: 9,
  loud: 0.72,
  near: 24,
  reach: 210,
} as const;

export const HORN = {
  every: 2,
  lateral: 12.92,
  height: 5.35,
  yaw: 0.5,
  tilt: 0.12,
  seed: 0.7,
  rough: 0.6,
  colour: [0.5, 0.52, 0.52],
  size: [0.62, 0.62, 0.66],
  profile: [[0, -0.5], [0.2, -0.5], [0.23, -0.44], [0.23, -0.2], [0.17, -0.14], [0.12, -0.1], [0.15, 0.04], [0.24, 0.2], [0.37, 0.36], [0.5, 0.48], [0.5, 0.5], [0.47, 0.49], [0.34, 0.34], [0.2, 0.16], [0.09, 0.02], [0, 0]],
  sides: 28,
} as const;

export type Call = 'start' | 'lift' | number;

interface Shout extends FarVoice {
  takes: number;
}

export interface Counter {
  step(at: { readonly lap: number; readonly station: number; readonly speed: number; readonly dt: number }): Call | null;
}

export function createCounter(): Counter {
  let lap = Number.NaN, last: number = Infinity, quiet: number = COUNT.gapSeconds, begun = false;
  const say = (call: Call, value: number): Call => {
    last = value;
    quiet = 0;
    begun = true;
    return call;
  };
  return {
    step({ lap: now, station, speed, dt }) {
      quiet += dt;
      if (now !== lap || station < COUNT.from) {
        lap = now;
        last = Infinity;
        begun = false;
      }
      if (station < COUNT.from || station > COUNT.until || quiet < COUNT.gapSeconds || last <= 0) return null;
      const seconds = (COUNT.zero - station) / Math.max(speed, COUNT.slowest), left = Math.ceil(seconds);
      if (left <= 0) return last === Infinity ? null : say('lift', 0);
      if (left <= COUNT.most) return left < last ? say(left, left) : null;
      return !begun && seconds > COUNT.intro[0] && seconds < COUNT.intro[1] ? say('start', Infinity) : null;
    },
  };
}

const SOUNDS: ReadonlyMap<Call, ShotSound> = new Map<Call, ShotSound>([
  ['start', 'far-count-start'], ['lift', 'far-count-lift'],
  [1, 'far-count-1'], [2, 'far-count-2'], [3, 'far-count-3'], [4, 'far-count-4'], [5, 'far-count-5'],
  [6, 'far-count-6'], [7, 'far-count-7'], [8, 'far-count-8'], [9, 'far-count-9'], [10, 'far-count-10'],
]);

export function hornStations(): number[] {
  const found: number[] = [], step = LAMPS.streetSpacing * HORN.every;
  for (let station: number = LAMPS.streetFrom; station < STATION.rampFrom; station += step) if (station > COUNT.from) found.push(station);
  return found;
}

export function buildCountdown({ track, shared }: LandmarkSite): Landmark {
  const group = new THREE.Group(), stations = hornStations(), counter = createCounter();
  const horn = (station: number, way: 1 | -1): Tile => ({ ...tileAt(track, { station, lateral: HORN.lateral, y: HORN.height, size: HORN.size, turn: way > 0 ? HORN.yaw : Math.PI - HORN.yaw, pitch: HORN.tilt, seed: HORN.seed }), ...(inBarrierGap(station, 1) ? { motion: 'raise' } : {}) });
  const horns = stations.flatMap((station) => [horn(station, 1), horn(station, -1)]);
  const shape = new THREE.LatheGeometry(HORN.profile.map(([radius, along]) => new THREE.Vector2(radius, along)), HORN.sides).rotateX(Math.PI / 2);
  const field = createTileField(horns, finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...HORN.colour), roughness: HORN.rough, side: THREE.DoubleSide }), shared, 'speaker-horn', { family: 'horns' }), 'rise', shape);
  field.mesh.receiveShadow = true;
  group.add(field.mesh);
  const voices = new Map([...SOUNDS].map(([call, sound]): [Call, Shout] => [call, { sound, place: new THREE.Vector3(), loud: COUNT.loud, rate: 1, near: COUNT.near, reach: COUNT.reach, takes: 0 }]));
  const spots = horns.filter((_, i) => i % 2 === 0);
  return {
    group,
    voices: [...voices.values()],
    update(view: LandmarkView) {
      group.visible = view.station > STATION.tunnelFrom && view.station < STATION.shoreFrom;
      if (group.visible) field.update((tile) => nightPhase(view.station, tile.station, tile.delay) * stands(track, tile.station, tile.side));
      const call = counter.step(view), voice = call === null ? undefined : voices.get(call);
      if (!voice) return;
      const spot = spots.find(({ station }) => station > view.station + COUNT.ahead) ?? spots.at(-1);
      if (spot) voice.place.set(spot.x, spot.y, spot.z);
      voice.takes += 1;
    },
  };
}
