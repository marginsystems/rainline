import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import type { CabinFeel } from '../../camera/cabin-view.ts';

export const RIDE = {
  roll: 0.0105,
  dive: 0.0085,
  sink: 0.007,
  jolt: 0.16,
  buzz: { metres: 0.00042, turn: 0.0004, fromKmh: 90, toKmh: 280, rates: [97, 131], aloft: 0.35 },
} as const;

export interface RidePose {
  readonly dive: number;
  readonly roll: number;
  readonly rise: number;
}

export function ridePose({ surge, sway, sink, jolt, road }: CabinFeel, seconds: number, kmh: number): RidePose {
  const { fromKmh, toKmh, rates, metres, turn, aloft } = RIDE.buzz, share = smoothstep(fromKmh, toKmh, kmh) * lerp(aloft, 1, road), fast = Math.sin(seconds * rates[0]) * share, slow = Math.sin(seconds * rates[1] + 1.1) * share;
  return { dive: surge * RIDE.dive + slow * turn, roll: sway * RIDE.roll, rise: sink * RIDE.sink - jolt * RIDE.jolt + fast * metres };
}

const turn = new THREE.Euler(), about = new THREE.Vector3();

export function rideWith(root: THREE.Object3D, eye: THREE.Vector3, { dive, roll, rise }: RidePose): void {
  root.quaternion.setFromEuler(turn.set(dive, 0, roll));
  root.position.copy(eye).sub(about.copy(eye).applyQuaternion(root.quaternion));
  root.position.y += rise;
}
