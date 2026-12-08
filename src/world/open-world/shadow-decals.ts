import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';

export const SHADOW_DECALS = {
  polygonOffset: -4,
} as const;

export interface ShadowSpot {
  readonly model: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly reach: number;
}

export function decalMatrices(spots: readonly ShadowSpot[]): Map<string, THREE.Matrix4[]> {
  const byModel = new Map<string, THREE.Matrix4[]>();
  const rotation = new THREE.Quaternion(), position = new THREE.Vector3(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const spot of spots) {
    const matrices = byModel.get(spot.model) ?? [];
    rotation.setFromAxisAngle(up, spot.yaw);
    matrices.push(new THREE.Matrix4().compose(position.set(spot.x, spot.y, spot.z), rotation, size.set(spot.reach, 1, spot.reach)));
    byModel.set(spot.model, matrices);
  }
  return byModel;
}

const shadowTextures = new Map<string, THREE.Texture>();

function shadowTexture(model: string): THREE.Texture {
  const cached = shadowTextures.get(model);
  if (cached) return cached;
  const texture = new THREE.TextureLoader().load(`models/scenery/${model}-shadow.png`);
  shadowTextures.set(model, texture);
  return texture;
}

export function shadowDecals(spots: readonly ShadowSpot[], opacity: number): THREE.Group {
  const group = new THREE.Group();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [model, matrices] of decalMatrices(spots)) {
    const material = new THREE.MeshBasicMaterial({
      color: 0x000000, map: shadowTexture(model), transparent: true, opacity, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: SHADOW_DECALS.polygonOffset, polygonOffsetUnits: SHADOW_DECALS.polygonOffset,
    });
    const decals = new THREE.InstancedMesh(plane, material, matrices.length);
    matrices.forEach((matrix, index) => decals.setMatrixAt(index, matrix));
    decals.computeBoundingSphere();
    decals.layers.set(UNREFLECTED_LAYER);
    group.add(decals);
  }
  return group;
}
