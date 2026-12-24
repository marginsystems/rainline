import type * as THREE from 'three';

interface Hold {
  readonly mask: number;
  count: number;
}

const holds = new WeakMap<THREE.Object3D, Hold>();

export const ownMask = (object: THREE.Object3D): number => holds.get(object)?.mask ?? object.layers.mask;

export function keepOut(object: THREE.Object3D): void {
  const hold = holds.get(object);
  if (hold) {
    hold.count++;
    return;
  }
  holds.set(object, { mask: object.layers.mask, count: 1 });
  object.layers.mask = 0;
}

export function letIn(object: THREE.Object3D): void {
  const hold = holds.get(object);
  if (!hold || --hold.count > 0) return;
  object.layers.mask = hold.mask;
  holds.delete(object);
}
