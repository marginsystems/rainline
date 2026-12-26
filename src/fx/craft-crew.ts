import type * as THREE from 'three';
import { createCraft, type Craft } from '../../sim/mirage/craft.ts';
import { TRAIL, type CraftBody } from './craft-trail.ts';

export interface Sailor {
  readonly body: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly height: number;
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly airborne: boolean;
  readonly craft: Craft;
}

export type CraftCrew = (root: Pick<THREE.Object3D, 'position' | 'rotation'>, craft: Craft | null | undefined, speed: number, rivals: readonly Sailor[], airborne?: boolean) => readonly (CraftBody | null)[];

export function createCraftCrew(): CraftCrew {
  const seats = Array.from({ length: TRAIL.bodies }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, airborne: false, craft: createCraft() })), aboard: (CraftBody | null)[] = seats.map(() => null);
  return ({ position, rotation }, craft, speed, rivals, airborne = false) => {
    seats.forEach((seat, i) => {
      const rival = i > 0 ? rivals[i - 1] : undefined, own = i === 0 ? craft : rival?.craft;
      aboard[i] = own ? seat : null;
      if (!own) return;
      seat.x = rival ? rival.body.x : position.x;
      seat.y = rival ? rival.height : position.y;
      seat.z = rival ? rival.body.z : position.z;
      seat.yaw = rival ? rival.body.yaw : rotation.y;
      seat.pitch = rival ? rival.pitch : rotation.x;
      seat.roll = rival ? rival.roll : rotation.z;
      seat.speed = rival ? rival.speed : speed;
      seat.airborne = rival ? rival.airborne : airborne;
      seat.craft = own;
    });
    return aboard;
  };
}
