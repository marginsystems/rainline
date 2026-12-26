import { clamp } from '../../../sim/math.ts';

export const WIPERS = {
  seconds: 2.1,
  moving: 0.49,
  from: 0.05,
  pivots: [-0.27, 0.165],
  low: -0.03,
  reach: [0.15, 0.84],
  sweep: 1.72,
  rise: { aside: [-0.95, 0.8], up: [5.2, -4.4], from: 0.08 },
  blade: { thick: 0.0056, tip: 0.002, tall: [0.003, 0.012], taper: [0.12, 0.2], middle: 0.47, lean: 0.046, bow: 0.05, end: 0.012 },
  arm: { thick: [0.0092, 0.0036], tall: [0.003, 0.014], body: 0.005, reach: 0.45 },
  joint: { thick: 0.0092, long: 0.027, soft: 0.004 },
  sheen: { arm: [0.3, 7], blade: [-0.2, 9, 0.45], sky: 0.055, glow: 0.004, street: 0.5 },
  push: { thick: 0.0013, uneven: 0.5, turns: 34, flow: 17, pace: [0.25, 1.3], up: -0.6, bright: 1.5 },
  shutter: 0.0021,
  refill: 0.6,
  most: 0.85,
  clears: { film: 0.45, share: 0.7, rate: 0.5 },
} as const;

export const bladeAside = (far: number): number => WIPERS.blade.lean * (WIPERS.blade.middle - far) + WIPERS.blade.bow * (far - WIPERS.blade.middle) ** 2;

export const bladeSmear = (pace: number, far: number): number => pace * far * WIPERS.sweep * WIPERS.shutter;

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
