import type { CarState } from '../../sim/car.ts';
import { lerp, smoothstep } from '../../sim/math.ts';
import { sampleAt, type Track } from '../../sim/track.ts';
import { wheelSurface } from '../../sim/track-surface.ts';
import type { TyreSmoke } from './tyre-smoke.ts';

export const ROAD_HAZE = {
  wheels: [[-0.9, -1.6], [0.9, -1.6], [-0.88, 1], [0.88, 1]],
  rate: 5,
  speed: [24, 56],
  dry: [0.04, 0.3],
  thick: 0.15,
  lift: 0.05,
  verge: { from: [7.9, 8.7], more: 2.5, thicker: 1.9 },
} as const;

export interface HazeFrame {
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly grounded: boolean;
}

export const hazeShare = (speed: number, daylight: number, wet: number): number => smoothstep(...ROAD_HAZE.speed, speed) * daylight * (1 - smoothstep(...ROAD_HAZE.dry, wet));

export const vergeShare = (lateral: number): number => smoothstep(...ROAD_HAZE.verge.from, Math.abs(lateral));

const looseUnder = (track: Track, station: number, lateral: number): number => (track.relief?.paved?.(station, lateral) ? 0 : vergeShare(lateral));

export function createRoadHaze() {
  const debts = ROAD_HAZE.wheels.map(() => 0);
  return {
    emit(car: Pick<CarState, 'x' | 'z' | 'yaw' | 'vx' | 'vz' | 'speed' | 'lateral' | 'trackIndex' | 'onRoad'>, track: Track, { dt, daylight, wet, grounded }: HazeFrame, tyres: Pick<TyreSmoke, 'puff'>): void {
      const share = grounded && car.onRoad ? hazeShare(car.speed, daylight, wet) : 0;
      if (share <= 0) return;
      const { rate, thick, lift, verge } = ROAD_HAZE, sin = Math.sin(car.yaw), cos = Math.cos(car.yaw), { s, nx, nz } = sampleAt(track, car.trackIndex);
      ROAD_HAZE.wheels.forEach(([side, ahead], i) => {
        const x = side * cos + ahead * sin, z = ahead * cos - side * sin, loose = looseUnder(track, s, car.lateral + x * nx + z * nz);
        let debt = (debts[i] ?? 0) + rate * share * lerp(1, verge.more, loose) * dt;
        for (; debt >= 1; debt--) {
          const late = Math.random() * dt, ground = wheelSurface(track, car.trackIndex, car.x + x, car.z + z);
          tyres.puff({ x: car.x + x - car.vx * late, y: ground + lift, z: car.z + z - car.vz * late, vx: car.vx, vz: car.vz, ground, thick: thick * lerp(1, verge.thicker, loose), late, car: 0, haze: true });
        }
        debts[i] = debt;
      });
    },
  };
}
