import { Vector3 } from 'three';
import type { CarState } from '../../sim/car.ts';
import { lerp } from '../../sim/math.ts';
import type { CarVisual } from '../world/car-model.ts';
import { between } from '../world/random.ts';
import type { ParticleSpawn } from './particles.ts';
import { VAPOUR, VAPOUR_TILE } from './vehicle-vapour.ts';

export const WRECK_SMOKE = {
  fromDamage: 0.45,
  rate: 22,
  alpha: 0.4,
  colour: [0.06, 0.06, 0.07],
  carry: 0.4,
  across: 0.4,
  jitter: 0.5,
  lift: [1.4, 2.8],
  life: [1, 1.8],
  startSize: 0.7,
  endSize: 3.2,
} as const;

const within = ([low, high]: readonly [number, number]): number => between(Math.random, low, high);

const about = (metres: number): number => between(Math.random, -metres, metres);

export function wheelPuff(at: Pick<Vector3, 'x' | 'y' | 'z'>, car: Pick<CarState, 'vx' | 'vz'>, late: number, rubber: boolean, wetness: number): ParticleSpawn {
  return {
    x: at.x - car.vx * late, y: at.y, z: at.z - car.vz * late,
    vx: car.vx * VAPOUR.tyreCarry + about(VAPOUR.tyreJitter), vy: within(VAPOUR.tyreRise), vz: car.vz * VAPOUR.tyreCarry + about(VAPOUR.tyreJitter),
    life: within(VAPOUR.tyreLife) * (rubber ? 1 : VAPOUR.dustLifeShare),
    startSize: within(VAPOUR.tyreStartSize),
    endSize: within(VAPOUR.tyreEndSize) * (rubber ? 1 : VAPOUR.dustSizeShare),
    colour: rubber ? VAPOUR.smokeColour : VAPOUR.dustColour,
    alpha: rubber ? VAPOUR.smokeAlpha * lerp(1, VAPOUR.wetOpacityShare, wetness) : VAPOUR.dustAlpha,
    tile: rubber ? VAPOUR_TILE.rubber : VAPOUR_TILE.dust,
  };
}

export function createWreckSmoke(spawn: (puff: ParticleSpawn) => void, [hoodX, hoodY, hoodZ]: readonly [number, number, number]) {
  const point = new Vector3(), { fromDamage, rate, alpha, colour, carry, across, jitter, lift, life, startSize, endSize } = WRECK_SMOKE;
  let debt = 0;
  return {
    clear(): void { debt = 0; },
    emit(car: Pick<CarState, 'damage' | 'vx' | 'vz'>, visual: Pick<CarVisual, 'localToWorld'>, dt: number): void {
      debt += (car.damage > fromDamage ? car.damage * rate : 0) * dt;
      for (; debt >= 1; debt--) {
        visual.localToWorld(hoodX + about(across), hoodY, hoodZ, point);
        spawn({ x: point.x, y: point.y, z: point.z, vx: car.vx * carry + about(jitter), vy: within(lift), vz: car.vz * carry + about(jitter), life: within(life), startSize, endSize, colour, alpha, tile: VAPOUR_TILE.dust });
      }
    },
  };
}
