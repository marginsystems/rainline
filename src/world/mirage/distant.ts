import type * as THREE from 'three';
import type { Pair } from './masonry.ts';

export const DISTANT = { bridge: [512, 1850] } as const satisfies Record<string, Pair>;

export function settles(object: THREE.Object3D, near: THREE.Object3D, far: THREE.Object3D, [from, to]: Pair): (station: number) => void {
  return (station) => {
    const home = station > from && station < to ? near : far;
    if (object.parent !== home) home.add(object);
  };
}
