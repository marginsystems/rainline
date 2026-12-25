import { Vector3 } from 'three';
import { lerp, smoothstep } from '../../sim/math.ts';
import type { ParticleSpawn } from './particles.ts';
import { VAPOUR_TILE } from './vehicle-vapour.ts';

type Span = readonly [from: number, to: number];

export const SPRAY = {
  wet: [0.04, 0.4],
  speed: [12, 48],
  colour: { day: [0.5, 0.54, 0.6], dark: [0.23, 0.165, 0.142], slide: [0.24, 0.226, 0.2] },
  height: 0.12,
  overCar: 0.18,
  overRival: 0.04,
  behind: 0.25,
  player: { size: 1, rise: 1 },
  rival: { size: 0.6, rise: 0.55 },
  roll: { rate: 120, alpha: 0.1, loose: 1.4, carry: [0.35, 0.8], rise: [0.6, 1.9], life: [0.36, 0.7], start: [0.25, 0.45], end: [1.2, 2.3] },
  slide: { rate: 200, alpha: 0.19, loose: 3.2, carry: [0.74, 0.98], rise: [1.2, 4.6], life: [0.5, 0.95], start: [0.5, 1], end: [2.4, 4.4] },
} as const;

export interface SprayingCar {
  readonly vx: number;
  readonly vz: number;
  readonly wet: number;
  readonly slide: number;
  readonly daylight: number;
}

export interface SprayReach {
  readonly size: number;
  readonly rise: number;
}

export interface SprayWheel {
  readonly x: number;
  readonly z: number;
}

export interface PlacedBody {
  localToWorld(x: number, y: number, z: number, out: Vector3): Vector3;
}

export function sprayRate({ vx, vz, wet, slide }: Omit<SprayingCar, 'daylight'>): number {
  const { roll } = SPRAY;
  return smoothstep(...SPRAY.wet, wet) * lerp(roll.rate * smoothstep(...SPRAY.speed, Math.hypot(vx, vz)), SPRAY.slide.rate, slide);
}

export function createWaterSpray(spawn: (puff: ParticleSpawn) => void, { size, rise }: SprayReach = SPRAY.player) {
  const point = new Vector3(), { roll, slide: sheet } = SPRAY;
  let debt = 0, next = 0;
  return {
    clear(): void {
      debt = 0;
    },
    emit(car: SprayingCar, wheels: readonly SprayWheel[], body: PlacedBody, dt: number): void {
      const rate = sprayRate(car), { vx, vz, slide, daylight } = car, { day, dark, slide: thrown } = SPRAY.colour;
      const between = (gentle: Span, hard: Span): number => lerp(lerp(gentle[0], hard[0], slide), lerp(gentle[1], hard[1], slide), Math.random());
      const loose = lerp(roll.loose, sheet.loose, slide), alpha = lerp(roll.alpha, sheet.alpha, slide), colour = [0, 1, 2].map((i) => lerp(lerp(dark[i] ?? 0, day[i] ?? 0, daylight), thrown[i] ?? 0, slide)), [red = 0, green = 0, blue = 0] = colour;
      debt = rate > 0 ? debt + rate * dt : 0;
      for (; debt >= 1; debt--) {
        const wheel = wheels[next++ % wheels.length];
        if (!wheel) return;
        const carry = between(roll.carry, sheet.carry), late = Math.random() * dt;
        body.localToWorld(wheel.x, SPRAY.height, wheel.z - SPRAY.behind, point);
        spawn({
          x: point.x - vx * late, y: point.y, z: point.z - vz * late,
          vx: vx * carry + (Math.random() * 2 - 1) * loose, vy: between(roll.rise, sheet.rise) * rise, vz: vz * carry + (Math.random() * 2 - 1) * loose,
          life: between(roll.life, sheet.life), startSize: between(roll.start, sheet.start) * size, endSize: between(roll.end, sheet.end) * size,
          colour: [red, green, blue], alpha, tile: VAPOUR_TILE.spray,
        });
      }
    },
  };
}

export type WaterSpray = ReturnType<typeof createWaterSpray>;
