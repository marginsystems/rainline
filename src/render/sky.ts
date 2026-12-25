import * as THREE from 'three';

import { WIDE_SHARE } from './close-shadow.ts';
import type { CoastalSun } from './coastal-air.ts';
import type { GradeLook } from './world-grade.ts';

export interface Sky {
  readonly coastalSun?: CoastalSun;
  readonly dome: THREE.Mesh;
  readonly exposure: number;
  readonly look?: GradeLook;
  readonly bloomFollowsExposure?: boolean;
  readonly bloomCeiling?: number;
  readonly glintCeiling?: number;
  readonly daylight?: number;
  readonly lampDay?: number;
  follow(x: number, z: number, y?: number): void;
  update(camera: THREE.Camera, seconds: number): void;
  setShadowMapSize(size: number): void;
  setClearSkyBlend?(enabled: boolean): void;
  setShelter(amount: number): void;
  setActive(active: boolean): void;
  dispose(): void;
}

export interface ShadowLightOptions {
  readonly direction: readonly [number, number, number];
  readonly colour: number;
  readonly intensity: number;
  readonly halfExtent: number;
  readonly wide?: { readonly mapSize: number; readonly halfExtent: number; readonly distance: number };
  readonly distance: number;
}

export interface ShadowLight {
  readonly light: THREE.DirectionalLight;
  readonly direction: THREE.Vector3;
  readonly halfExtent: number;
  follow(x: number, z: number, y?: number): void;
  setMapSize(size: number): void;
}

export const SHADOW = {
  defaultMapSize: 2048,
  bias: -0.0004,
  normalBias: 0.05,
  near: 1,
} as const;

export function createShadowLight(scene: THREE.Scene, options: ShadowLightOptions): ShadowLight {
  const direction = new THREE.Vector3(...options.direction).normalize();
  const vertical = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(vertical, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right).normalize();
  const light = new THREE.DirectionalLight(options.colour, options.intensity);
  light.castShadow = true;
  light.shadow.camera.near = SHADOW.near;
  light.shadow.normalBias = SHADOW.normalBias;
  light.shadow.getViewport(0).set(0, 0, 1, WIDE_SHARE);
  scene.add(light, light.target);

  let halfExtent: number = options.halfExtent, distance: number = options.distance, texel = 0;
  const frame = (mapSize: number): void => {
    ({ halfExtent, distance } = options.wide && mapSize >= options.wide.mapSize ? options.wide : options);
    texel = (halfExtent * 2) / mapSize;
    Object.assign(light.shadow.camera, { left: -halfExtent, right: halfExtent, top: halfExtent * WIDE_SHARE, bottom: -halfExtent * WIDE_SHARE, far: distance * 2 });
    light.shadow.bias = SHADOW.bias * options.distance / distance;
    light.shadow.camera.updateProjectionMatrix();
  };
  frame(SHADOW.defaultMapSize);
  const focus = new THREE.Vector3();
  const snapped = new THREE.Vector3();

  return {
    light,
    direction,
    get halfExtent() { return halfExtent; },
    follow(x, z, y = 0) {
      focus.set(x, y, z);
      right.crossVectors(vertical, direction).normalize();
      up.crossVectors(direction, right).normalize();
      const across = Math.round(focus.dot(right) / texel) * texel;
      const along = Math.round(focus.dot(up) / texel) * texel;
      snapped.copy(right).multiplyScalar(across).addScaledVector(up, along).addScaledVector(direction, focus.dot(direction));
      light.target.position.copy(snapped);
      light.position.copy(snapped).addScaledVector(direction, distance);
    },
    setMapSize(size) {
      light.castShadow = size > 0;
      if (size <= 0 || light.shadow.mapSize.x === size) return;
      light.shadow.mapSize.set(size, size);
      light.shadow.map?.dispose();
      light.shadow.map = null;
      frame(size);
    },
  };
}
