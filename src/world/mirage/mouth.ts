import * as THREE from 'three';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import type { Pair } from './masonry.ts';
import type { Triple } from './solid.ts';

export interface Mouth {
  readonly station: number;
  readonly toward: 1 | -1;
  readonly sea: 1 | -1;
  readonly lift: number;
  readonly at: Pair;
  readonly right: Pair;
  readonly out: Pair;
}

export function mouthAt(track: Track, station: number, toward: 1 | -1): Mouth {
  const { x, z, tx, tz, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { station, toward, sea: toward === 1 ? -1 : 1, lift: roadLift(station), at: [x, z], right: [nx * toward, nz * toward], out: [tx * toward, tz * toward] };
}

export const mouths = (track: Track): readonly [Mouth, Mouth] => [mouthAt(track, STATION.tunnelFrom, -1), mouthAt(track, STATION.tunnelTo, 1)];

export const inWorld = ({ at, right, out, lift }: Mouth, [s, y, ahead]: Triple): Triple => [at[0] + right[0] * s + out[0] * ahead, lift + y, at[1] + right[1] * s + out[1] * ahead];

export function atMouth({ at, right, out, lift }: Mouth, x: number, y: number, z: number): Triple {
  const dx = x - at[0], dz = z - at[1];
  return [dx * right[0] + dz * right[1], y - lift, dx * out[0] + dz * out[1]];
}

export const mouthMatrix = ({ at, right, out, lift }: Mouth): THREE.Matrix4 =>
  new THREE.Matrix4().makeBasis(new THREE.Vector3(right[0], 0, right[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(out[0], 0, out[1])).setPosition(at[0], lift, at[1]);
