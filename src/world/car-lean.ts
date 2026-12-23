import type * as THREE from 'three';

export const CAR_LEAN = { about: 0.55 } as const;

export function leanAboutTheDoors(chassis: Pick<THREE.Object3D, 'position' | 'rotation'>): void {
  chassis.position.x = CAR_LEAN.about * Math.sin(chassis.rotation.z);
  chassis.position.z = -CAR_LEAN.about * Math.sin(chassis.rotation.x);
}
