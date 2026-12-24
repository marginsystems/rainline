import { smoothstep } from '../../sim/math.ts';

export const LENS_ROOM = { over: 0.2, beside: [0.5, 1.7], along: 0.6, seconds: 1.3, leastClosing: 4 } as const;

export interface Lens {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
}

export interface Roof extends Lens {
  readonly halfWidth: number;
  readonly halfLength: number;
  readonly height: number;
}

export function roofUnder(lens: Lens, roofs: readonly Roof[], lap: number): number {
  let top = 0;
  for (const { distance, lateral, speed, halfWidth, halfLength, height } of roofs) {
    const gap = distance - lens.distance, away = Math.max(0, Math.abs(gap - Math.round(gap / lap) * lap) - halfLength - LENS_ROOM.along);
    const soon = 1 - smoothstep(0, LENS_ROOM.seconds, away / Math.max(Math.abs(lens.speed - speed), LENS_ROOM.leastClosing));
    top = Math.max(top, (height + LENS_ROOM.over) * soon * (1 - smoothstep(...LENS_ROOM.beside, Math.abs(lateral - lens.lateral) - halfWidth)));
  }
  return top;
}
