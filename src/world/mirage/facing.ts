import type * as THREE from 'three';
import type { Eye } from './horizon.ts';

export const FACING = { half: 1.2, behind: 12, turn: 0.14, jump: 12 } as const;

const ACROSS = Math.cos(FACING.half), ALONG = Math.sin(FACING.half);

export interface Facing {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly detail: number;
  readonly eye?: Eye;
}

export interface Cone {
  readonly x: number;
  readonly z: number;
  readonly aheadX: number;
  readonly aheadZ: number;
}

export function coneOf({ x, z, yaw }: Facing): Cone {
  const aheadX = Math.sin(yaw), aheadZ = Math.cos(yaw);
  return { x: x - aheadX * FACING.behind, z: z - aheadZ * FACING.behind, aheadX, aheadZ };
}

const off = ({ aheadX, aheadZ }: Cone, x: number, z: number): number => Math.abs(x * aheadZ - z * aheadX) * ACROSS - (x * aheadX + z * aheadZ) * ALONG;

export const beside = (cone: Cone, x: number, z: number): number => off(cone, x - cone.x, z - cone.z);

export function sweeps(cone: Cone, x: number, z: number, throwX: number, throwZ: number, room: number): boolean {
  if (beside(cone, x, z) <= room || beside(cone, x + throwX, z + throwZ) <= room) return true;
  const start = (x - cone.x) * cone.aheadZ - (z - cone.z) * cone.aheadX, end = start + throwX * cone.aheadZ - throwZ * cone.aheadX;
  if (start * end >= 0) return false;
  const crossed = start / (start - end);
  return beside(cone, x + throwX * crossed, z + throwZ * crossed) <= room;
}

export function faces(cone: Cone, camera: THREE.Camera): boolean {
  const m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, wide = 1 / p[0], tall = 1 / p[5];
  const inside = (across: number, up: number): boolean => off(cone, across * m[0] + up * m[4] - m[8], across * m[2] + up * m[6] - m[10]) <= 0;
  return beside(cone, m[12], m[14]) <= 0 && inside(-wide, -tall) && inside(wide, -tall) && inside(-wide, tall) && inside(wide, tall);
}

export function createStepper(metres: number, phase = 0): (at: Facing, now?: boolean) => boolean {
  let last: Facing | null = null, share = 1;
  return (at, now = false) => {
    const turned = last ? Math.abs(Math.atan2(Math.sin(at.yaw - last.yaw), Math.cos(at.yaw - last.yaw))) : Infinity, moved = last ? Math.hypot(last.x - at.x, last.z - at.z) : Infinity;
    if (last && !now && last.detail === at.detail && turned < FACING.turn * share && moved < metres * share) return false;
    share = now || moved > metres * share + FACING.jump ? 1 - phase : 1;
    last = { x: at.x, z: at.z, yaw: at.yaw, detail: at.detail };
    return true;
  };
}
