import type { Track } from '../../../sim/track.ts';
import { FACADE } from './facade.ts';
import type { ShopFront } from './frontage.ts';
import type { Part } from './parts.ts';
import type { ShopNight } from './shop-list.ts';
import type { Quad, Solid } from './solid.ts';

export const STREET_SEATS = {
  span: [670, 1320], every: 4,
  facing: 0.08,
  shop: { hours: { open: 1, display: 0.55, shutter: 0 } satisfies Readonly<Record<ShopNight, number>>, power: 0.15, wide: 2.6, reach: 8, most: 0.24, cell: 12 },
} as const;

interface Seat {
  readonly s: number;
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
}

export interface StreetSeats {
  station(x: number, z: number): number;
  spill(x: number, z: number): number;
  walls(walls: Solid): Float32Array<ArrayBuffer>;
  part(part: Part): Quad;
}

export function streetSeats(track: Track, shops: readonly ShopFront[]): StreetSeats {
  const { span: [from, to], every, facing, shop } = STREET_SEATS, row: readonly Seat[] = track.samples.filter(({ s }, i) => i % every === 0 && s > from && s < to), windows = new Map<string, (readonly [number, number, number])[]>();
  const cellOf = (x: number, z: number, dx = 0, dz = 0): string => `${Math.floor(x / shop.cell) + dx} ${Math.floor(z / shop.cell) + dz}`;
  for (const { shop: { night }, stand, across, front, open } of shops) {
    const level = open ? shop.hours[night] : 0, [x, z] = stand.at(across, front), key = cellOf(x, z);
    if (level > 0) windows.set(key, [...(windows.get(key) ?? []), [x, z, level]]);
  }
  const nearest = (x: number, z: number): Seat | undefined => {
    let best = Number.POSITIVE_INFINITY, found = row[0];
    for (const seat of row) {
      const dx = x - seat.x, dz = z - seat.z, away = dx * dx + dz * dz;
      if (away >= best) continue;
      best = away;
      found = seat;
    }
    return found;
  };
  const along = (seat: Seat, x: number, z: number): number => seat.s + (x - seat.x) * seat.tx + (z - seat.z) * seat.tz;
  const spill = (x: number, z: number): number => {
    let sum = 0;
    for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) for (const [wx, wz, level] of windows.get(cellOf(x, z, dx, dz)) ?? []) {
      const away = Math.hypot(wx - x, wz - z);
      if (away < shop.reach) sum += shop.power * level * Math.exp(-((away / shop.wide) ** 2));
    }
    return Math.min(sum, shop.most);
  };
  return {
    station: (x, z) => {
      const seat = nearest(x, z);
      return seat ? along(seat, x, z) : 0;
    },
    spill,
    walls({ positions, normals, tags, count }) {
      const made = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        if ((tags[i * 4 + 2] ?? 0) < FACADE.nearTag / 2) continue;
        const x = positions[i * 3] ?? 0, z = positions[i * 3 + 2] ?? 0, seat = nearest(x, z);
        if (!seat) continue;
        const side = Math.sign((x - seat.x) * seat.nx + (z - seat.z) * seat.nz), towards = -side * ((normals[i * 3] ?? 0) * seat.nx + (normals[i * 3 + 2] ?? 0) * seat.nz);
        made.set([along(seat, x, z), Math.max(towards, facing), Math.max(towards, 0) * spill(x, z)], i * 3);
      }
      return made;
    },
    part({ x, z, yaw, size, near }) {
      const seat = near ? nearest(x, z) : undefined;
      return seat ? [along(seat, x, z), size[0] * (Math.cos(yaw) * seat.tx - Math.sin(yaw) * seat.tz), 1, spill(x, z)] : [0, 0, 0, 0];
    },
  };
}
