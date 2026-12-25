import * as THREE from 'three';
import { castClose } from '../../render/close-shadow.ts';
import { keepOut, letIn, ownMask } from '../../render/layer-hold.ts';
import { MIRROR_LAYER, REFLECTED_LAYER } from '../../render/reflection.ts';
import { swap } from './glsl.ts';

type Section = readonly [z: number, sill: number, shoulder: number, roof: number, high: number];

export const HULL = {
  low: 0.17,
  waist: 0.62,
  sections: [
    [-2.2, 0.7, 0.72, 0.6, 0.78], [-2.02, 0.92, 0.9, 0.72, 0.93], [-1.3, 0.98, 0.96, 0.62, 1.02], [-0.75, 0.95, 0.92, 0.55, 1.13], [-0.1, 0.94, 0.9, 0.56, 1.17],
    [0.42, 0.94, 0.9, 0.58, 1.08], [1.02, 0.96, 0.94, 0.74, 0.86], [1.75, 0.97, 0.93, 0.7, 0.72], [2.12, 0.86, 0.8, 0.55, 0.56], [2.26, 0.6, 0.55, 0.4, 0.42],
  ],
} as const satisfies { readonly low: number; readonly waist: number; readonly sections: readonly Section[] };

const RING = 6;

export function hullShape(): { readonly points: Float32Array; readonly faces: readonly number[] } {
  const { low, waist, sections } = HULL, points: number[] = [], faces: number[] = [];
  for (const [z, sill, shoulder, roof, high] of sections) {
    const side = Math.min(waist, high);
    points.push(-sill, low, z, -shoulder, side, z, -roof, high, z, roof, high, z, shoulder, side, z, sill, low, z);
  }
  for (let i = 0; i + 1 < sections.length; i++) for (let k = 0; k < RING; k++) {
    const a = i * RING + k, b = i * RING + (k + 1) % RING, c = a + RING, d = b + RING;
    faces.push(a, c, b, b, c, d);
  }
  for (const end of [0, (sections.length - 1) * RING]) for (let k = 1; k + 1 < RING; k++) faces.push(end, end + k, end + k + 1);
  return { points: new Float32Array(points), faces };
}

function shadowOnly(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec3 aPlace;'), '#include <begin_vertex>', 'vec3 transformed = aPlace;');
  };
  material.customProgramCacheKey = () => 'cabin-hull';
  return material;
}

export function createHull(): THREE.Mesh {
  const { points, faces } = hullShape(), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(points.length), 3));
  geometry.setAttribute('aPlace', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex([...faces]);
  const hull = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  hull.name = 'CabinShadow';
  hull.customDepthMaterial = shadowOnly();
  hull.castShadow = true;
  castClose(hull, hull, 0);
  hull.frustumCulled = false;
  hull.layers.set(MIRROR_LAYER);
  return hull;
}

export class Bodywork {
  private readonly put: THREE.Object3D[] = [];
  private hidden = false;

  show(car: THREE.Object3D, inside: THREE.Object3D, shown: boolean): void {
    if (shown === !this.hidden) return;
    this.hidden = !shown;
    if (shown) {
      this.put.forEach(letIn);
      this.put.length = 0;
    } else this.hide(car, inside);
  }

  private hide(object: THREE.Object3D, inside: THREE.Object3D): void {
    if (object === inside) return;
    if (object instanceof THREE.Mesh && (ownMask(object) & 1 << REFLECTED_LAYER) !== 0) {
      this.put.push(object);
      keepOut(object);
    }
    for (const child of object.children) this.hide(child, inside);
  }
}
