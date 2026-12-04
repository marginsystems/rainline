import { clamp } from './math.ts';
import type { Vehicle } from './traffic.ts';

export const PASSBY = {
  alongWindow: 4.5,
  maxLateralDistance: 7.2,
  minRelativeSpeed: 26,
  fullRelativeSpeed: 68,
  rearmDistance: 16,
} as const;

export interface PassByEvent {
  readonly intensity: number;
  readonly oncoming: boolean;
  readonly heavy: boolean;
}

export interface PassByTracker {
  step(vehicles: readonly Vehicle[], playerDistance: number, playerLateral: number, playerSpeed: number): PassByEvent | null;
}

export function createPassByTracker(): PassByTracker {
  const passed = new WeakSet<Vehicle>();

  return {
    step(vehicles, playerDistance, playerLateral, playerSpeed) {
      let best: PassByEvent | null = null;
      for (const vehicle of vehicles) {
        const delta = vehicle.distance - playerDistance;
        if (Math.abs(delta) > PASSBY.rearmDistance) {
          passed.delete(vehicle);
          continue;
        }
        if (vehicle.flying || passed.has(vehicle)) continue;
        if (Math.abs(delta) > PASSBY.alongWindow) continue;
        const lateralGap = Math.abs(vehicle.lateral - playerLateral);
        if (lateralGap > PASSBY.maxLateralDistance) continue;
        const relSpeed = Math.abs(playerSpeed - vehicle.pace * vehicle.direction);
        if (relSpeed < PASSBY.minRelativeSpeed) continue;
        passed.add(vehicle);
        const speedShare = clamp((relSpeed - PASSBY.minRelativeSpeed) / (PASSBY.fullRelativeSpeed - PASSBY.minRelativeSpeed), 0.2, 1);
        const closeness = clamp(1 - lateralGap / PASSBY.maxLateralDistance, 0.25, 1);
        const intensity = clamp(speedShare * closeness, 0.2, 1);
        if (!best || intensity > best.intensity) {
          best = { intensity, oncoming: vehicle.direction < 0, heavy: vehicle.kind === 'truck' || vehicle.kind === 'bus' };
        }
      }
      return best;
    },
  };
}
