import * as THREE from 'three';
import { ownMask } from './layer-hold.ts';

export type Drawn = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;

export const isDrawn = (object: THREE.Object3D): object is Drawn =>
  object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite;

export function drawAlone(scene: THREE.Object3D, parts: readonly Drawn[], draw: () => void): void {
  const wanted = new Set<THREE.Object3D>(parts), lit = new Set<THREE.Object3D>(), masks: (readonly [THREE.Object3D, number])[] = [], culled: THREE.Object3D[] = [], unseen: THREE.Object3D[] = [];
  const show = (object: THREE.Object3D, mask: number): void => {
    if (object.layers.mask === mask) return;
    masks.push([object, object.layers.mask]);
    object.layers.mask = mask;
  };
  scene.traverseVisible((object) => { if (object instanceof THREE.Light) lit.add(object); });
  scene.traverse((object) => {
    if (wanted.has(object)) show(object, ownMask(object));
    else if (isDrawn(object) || (object instanceof THREE.Light && !lit.has(object))) show(object, 0);
  });
  for (const part of parts) {
    if (part.frustumCulled) culled.push(part);
    part.frustumCulled = false;
    for (let at: THREE.Object3D | null = part; at; at = at.parent) {
      if (at.visible) continue;
      at.visible = true;
      unseen.push(at);
    }
  }
  try {
    draw();
  } finally {
    for (const [object, mask] of masks) object.layers.mask = mask;
    for (const part of culled) part.frustumCulled = true;
    for (const object of unseen) object.visible = false;
  }
}
