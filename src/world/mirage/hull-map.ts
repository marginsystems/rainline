import { clamp } from '../../../sim/math.ts';
import type { BoatKind, FleetBoat } from './anchorages.ts';

type Station = readonly [along: number, across: number];
export type HullRow = readonly [along: number, water: number, deck: number, sheer: number, rake: number];

export const HULL_MAP = { size: 1024, inset: 1, reach: 15, long: 7.8, margin: 24 } as const;

export const HULLS: Readonly<Record<Exclude<BoatKind, 'fisher'>, readonly HullRow[]>> = {
  yacht: [[-5.4, 1.15, 1.35, 1.06, 0.14], [-4.2, 1.42, 1.58, 1.03, 0], [-2.6, 1.62, 1.74, 1.02, 0], [-0.8, 1.7, 1.8, 1.04, 0], [1, 1.55, 1.7, 1.09, 0], [2.6, 1.2, 1.42, 1.17, 0], [3.9, 0.74, 1.02, 1.26, 0.06], [4.8, 0.36, 0.64, 1.33, 0.18], [5.4, 0.1, 0.3, 1.38, 0.36], [5.7, 0, 0.04, 1.42, 0.55]],
  launch: [[-6.2, 1.75, 1.95, 1.36, 0], [-4, 1.92, 2.1, 1.4, 0], [-1.5, 1.95, 2.15, 1.52, 0], [1, 1.72, 2.08, 1.7, 0], [3, 1.25, 1.8, 1.9, 0.12], [4.5, 0.75, 1.35, 2.06, 0.36], [5.6, 0.3, 0.8, 2.18, 0.72], [6.3, 0, 0.12, 2.25, 1.1]],
  dinghy: [[-1.75, 0.5, 0.6, 0.46, 0], [-0.9, 0.62, 0.74, 0.44, 0], [0, 0.62, 0.76, 0.46, 0], [0.9, 0.42, 0.6, 0.52, 0.05], [1.5, 0.16, 0.3, 0.6, 0.12], [1.8, 0, 0.04, 0.66, 0.2]],
};

const LEAST = 1e-6;
const waterline = (kind: Exclude<BoatKind, 'fisher'>): readonly Station[] => [[HULLS[kind][0]?.[0] ?? 0, 0], ...HULLS[kind].map(([along, water]): Station => [along, water])];

export const OUTLINES: Readonly<Record<BoatKind, readonly Station[]>> = {
  fisher: [[-5.1, 0], [-5.1, 1.04], [-4.5, 1.28], [-3.2, 1.58], [-1.4, 1.71], [0.4, 1.61], [2.04, 1.26], [3.11, 0.74], [3.6, 0.31], [4.04, 0.11], [4.55, 0]],
  yacht: waterline('yacht'),
  launch: waterline('launch'),
  dinghy: waterline('dinghy'),
};

const sidesOf = (outline: readonly Station[]) => outline.slice(1).map(([bz, bx], i) => {
  const [az, ax] = outline[i] ?? [bz, bx], along = bz - az, across = bx - ax;
  return { az, ax, bz, along, across, square: Math.max(along * along + across * across, LEAST) };
});

const SIDES = { fisher: sidesOf(OUTLINES.fisher), yacht: sidesOf(OUTLINES.yacht), launch: sidesOf(OUTLINES.launch), dinghy: sidesOf(OUTLINES.dinghy) } as const;

export function hullAway(across: number, along: number, kind: BoatKind = 'fisher'): number {
  const x = Math.abs(across);
  let nearest = Infinity, within = false;
  for (const side of SIDES[kind]) {
    const share = clamp(((along - side.az) * side.along + (x - side.ax) * side.across) / side.square, 0, 1), dz = along - side.az - side.along * share, dx = x - side.ax - side.across * share;
    nearest = Math.min(nearest, dz * dz + dx * dx);
    if (along >= side.az && along < side.bz && x < side.ax + side.across * (along - side.az) / side.along) within = true;
  }
  return Math.sqrt(nearest) * (within ? -1 : 1);
}

export interface HullMap {
  readonly pixels: Uint8Array<ArrayBuffer>;
  readonly at: readonly [x: number, z: number, half: number];
}

export function hullMap(fleet: readonly FleetBoat[]): HullMap {
  const { size, inset, reach, long, margin } = HULL_MAP, pixels = new Uint8Array(size * size).fill(255), xs = fleet.map(({ x }) => x), zs = fleet.map(({ z }) => z);
  const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...zs), north = Math.max(...zs), at = [(west + east) / 2, (south + north) / 2, Math.max(east - west, north - south) / 2 + margin] as const, step = at[2] * 2 / size, around = Math.ceil((reach + long) / step);
  for (const { x, z, yaw, size: scale, kind } of fleet) {
    const column = Math.floor((x - at[0] + at[2]) / step), row = Math.floor((z - at[1] + at[2]) / step), cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (let r = Math.max(row - around, 0); r <= Math.min(row + around, size - 1); r++) for (let c = Math.max(column - around, 0); c <= Math.min(column + around, size - 1); c++) {
      const dx = (c + 0.5) * step - at[2] + at[0] - x, dz = (r + 0.5) * step - at[2] + at[1] - z, away = hullAway((dx * cos - dz * sin) / scale, (dx * sin + dz * cos) / scale, kind) * scale;
      const value = Math.round(clamp((away + inset) / (reach + inset), 0, 1) * 255), i = r * size + c;
      if (value < (pixels[i] ?? 255)) pixels[i] = value;
    }
  }
  return { pixels, at };
}
