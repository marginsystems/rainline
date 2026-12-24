import { clamp } from '../../../sim/math.ts';

export const WIPERS = {
  seconds: 1.3,
  moving: 0.78,
  from: 0.05,
  pivots: [-0.27, 0.165],
  low: -0.03,
  reach: [0.15, 0.84],
  sweep: 1.72,
  blade: 0.0052,
  shutter: 0.007,
  refill: 0.3,
  most: 0.32,
} as const;

export function wiperShare(phase: number): number {
  const half = WIPERS.moving / 2;
  if (phase >= WIPERS.moving) return 0;
  return 0.5 - 0.5 * Math.cos(phase / half * Math.PI);
}

export function sinceWiped(share: number, phase: number): number {
  const half = WIPERS.moving / 2, up = Math.acos(clamp(1 - 2 * share, -1, 1)) / Math.PI * half, down = WIPERS.moving - up;
  return (phase >= down ? phase - down : phase >= up ? phase - up : phase + 1 - down) * WIPERS.seconds;
}

export class Wipers {
  phase = 0;
  share = 0;
  pace = 0;

  step(rain: number, dt: number): void {
    if (dt <= 0) return;
    const before = this.share, running = this.phase > 0 || rain > WIPERS.from;
    if (running) this.phase += dt / WIPERS.seconds;
    if (this.phase >= 1) this.phase = rain > WIPERS.from ? this.phase % 1 : 0;
    this.share = wiperShare(this.phase);
    this.pace = Math.abs(this.share - before) / dt;
  }
}
