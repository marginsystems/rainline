import { clamp, lerp, mod, smoothstep } from '../../sim/math.ts';
import { roadLift } from '../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../sim/track.ts';
import { HOUSE_ROW } from '../../src/world/mirage/dress.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { harbourSite, inHeadland, insideHarbour, LAND, overWater, terraced } from '../../src/world/mirage/ground-plan.ts';
import { HARBOUR, harbourPlace, quayTop } from '../../src/world/mirage/harbour.ts';
import { between, seededRandom } from '../../src/world/random.ts';
import type { Ground } from './scatter.ts';

export const STREETS = {
  districts: [
    { x: 150, z: -262, wide: 250, deep: 190, turn: -0.35, most: 760 },
    { x: -490, z: 300, wide: 150, deep: 210, turn: 0, most: 260 },
    { x: 470, z: -20, wide: 170, deep: 120, turn: 0.3, most: 200 },
  ],
  seed: 7.5,
  core: 0.5,
  lane: 2.6,
  touching: 0.62,
  alley: [1.4, 3.2],
  yard: [5, 11],
  yardShare: 0.09,
  runs: 14,
  feel: 11,
  wander: 0.06,
  clearRoad: 26,
  clearTerraces: 54,
  clearHeadland: 24,
  low: LAND.seaLevel + 3,
  high: 118,
  drop: 5.6,
  sink: 0.15,
  back: 3.4,
  quay: { gap: [0.02, 0.02, 0.02, 1.6, 3.4], missing: 0.05, sway: 0.03, stagger: 0.9, front: { from: 1794, to: 1864, lateral: 14.7, base: -0.06 } },
} as const;

export interface HouseSize {
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

interface Plot { readonly x: number; readonly z: number; readonly ax: number; readonly az: number; readonly half: number; readonly deep: number }

const CELL = 18;

export function plotsMeet(a: Plot, b: Plot): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ux, uz] of [[a.ax, a.az], [-a.az, a.ax], [b.ax, b.az], [-b.az, b.ax]] as const) {
    const reach = (plot: Plot): number => plot.half * Math.abs(plot.ax * ux + plot.az * uz) + plot.deep * Math.abs(-plot.az * ux + plot.ax * uz);
    if (Math.abs(dx * ux + dz * uz) > reach(a) + reach(b) - 0.06) return false;
  }
  return true;
}

export function layStreets(track: Track, ground: Ground, sizes: readonly HouseSize[], paints: number): { readonly rows: Float32Array; readonly plots: readonly Plot[] } {
  const random = seededRandom(4177), clumps = rolling(gradientNoise(97), 2), site = harbourSite(track), wide = Object.keys(HOUSE_ROW).length, rows: number[] = [], plots: Plot[] = [], cells = new Map<string, Plot[]>();
  const free = (plot: Plot): boolean => {
    const cx = Math.floor(plot.x / CELL), cz = Math.floor(plot.z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const other of cells.get(`${cx + i},${cz + j}`) ?? []) if (plotsMeet(plot, other)) return false;
    return true;
  };
  const allowed = (x: number, z: number): boolean => {
    const station = ground.at('station', x, z), lateral = ground.at('lateral', x, z), y = ground.height(x, z);
    if (y < STREETS.low || y > STREETS.high || insideHarbour(site(x, z))) return false;
    if (inHeadland(station)) return Math.abs(lateral) > STREETS.clearHeadland;
    if (overWater(station) > 0.02 && lateral < 60) return false;
    return lateral > (terraced(station) ? STREETS.clearTerraces : STREETS.clearRoad);
  };
  const fall = (x: number, z: number): { gx: number; gz: number; steep: number } => {
    const { feel } = STREETS, gx = (ground.height(x + feel, z) - ground.height(x - feel, z)) / (feel * 2), gz = (ground.height(x, z + feel) - ground.height(x, z - feel)) / (feel * 2);
    return { gx, gz, steep: Math.hypot(gx, gz) };
  };
  for (const district of STREETS.districts) {
    const cos = Math.cos(district.turn), sin = Math.sin(district.turn), share = (x: number, z: number): number => {
      const dx = x - district.x, dz = z - district.z, away = Math.hypot((dx * cos + dz * sin) / district.wide, (dz * cos - dx * sin) / district.deep);
      return (1 - smoothstep(STREETS.core, 1.05, away)) * clamp(0.86 + clumps(x / 70, z / 70) * 0.9, 0.2, 1);
    };
    let placed = 0;
    const stand = (x: number, z: number, piece: number): Plot | null => {
      const size = sizes[piece], { gx, gz, steep } = fall(x, z);
      if (!size || placed >= district.most || !allowed(x, z)) return null;
      const away = steep > 0.02 ? 1 / steep : 0, yaw = (away ? Math.atan2(-gx, -gz) : 0) + (random() - 0.5) * STREETS.wander, fx = Math.sin(yaw), fz = Math.cos(yaw), y = ground.height(x, z) - STREETS.sink, front = ground.height(x + fx * size.depth / 2, z + fz * size.depth / 2), rear = ground.height(x - fx * size.depth / 2, z - fz * size.depth / 2);
      if (y - front > STREETS.drop || rear - y > STREETS.back) return null;
      const plot: Plot = { x: x + fx * STREETS.lane / 2, z: z + fz * STREETS.lane / 2, ax: fz, az: -fx, half: size.width / 2, deep: (size.depth + STREETS.lane) / 2 };
      if (!free(plot)) return null;
      const cell = `${Math.floor(plot.x / CELL)},${Math.floor(plot.z / CELL)}`, row = new Array<number>(wide).fill(0);
      cells.set(cell, [...cells.get(cell) ?? [], plot]);
      plots.push(plot);
      row[HOUSE_ROW.piece] = piece;
      row[HOUSE_ROW.x] = x;
      row[HOUSE_ROW.y] = y;
      row[HOUSE_ROW.z] = z;
      row[HOUSE_ROW.yaw] = yaw;
      row[HOUSE_ROW.paint] = Math.floor(random() * paints);
      row[HOUSE_ROW.seed] = random();
      rows.push(...row);
      placed++;
      return plot;
    };
    const pick = (): number => Math.floor(random() * sizes.length), seeds: [number, number, number][] = [], reach = Math.max(district.wide, district.deep) * 1.1;
    for (let z = district.z - reach; z < district.z + reach; z += STREETS.seed) for (let x = district.x - reach; x < district.x + reach; x += STREETS.seed) {
      const px = x + (random() - 0.5) * STREETS.seed, pz = z + (random() - 0.5) * STREETS.seed;
      if (random() < share(px, pz)) seeds.push([px, pz, ground.height(px, pz) + (random() - 0.5) * 9]);
    }
    seeds.sort((a, b) => a[2] - b[2]);
    for (const [sx, sz] of seeds) {
      const first = pick(), start = stand(sx, sz, first), level = ground.height(sx, sz);
      if (!start) continue;
      for (const way of [-1, 1]) {
        let x = sx, z = sz, half = start.half;
        for (let run = 0; run < STREETS.runs; run++) {
          const piece = pick(), luck = random(), gap = luck < STREETS.touching ? 0.02 : luck < 1 - STREETS.yardShare ? between(random, ...STREETS.alley) : between(random, ...STREETS.yard), { gx, gz, steep } = fall(x, z);
          if (steep < 0.03) break;
          const step = half + gap + (sizes[piece]?.width ?? 8) / 2;
          x += -gz / steep * step * way;
          z += gx / steep * step * way;
          const again = fall(x, z), off = clamp((level - ground.height(x, z)) / Math.max(0.12, again.steep), -2.4, 2.4);
          x += again.gx / Math.max(0.03, again.steep) * off;
          z += again.gz / Math.max(0.03, again.steep) * off;
          if (random() > lerp(0.2, 1, share(x, z))) break;
          const next = stand(x, z, piece);
          if (!next) break;
          half = next.half;
        }
      }
    }
  }
  const { quay } = STREETS, { yaw, place } = harbourPlace(track), [from, to] = HARBOUR.lateral, choose = (): number => Math.floor(random() * sizes.length), apart = (): number => quay.gap[Math.floor(random() * quay.gap.length)] ?? 0;
  const settle = (piece: number, size: HouseSize, x: number, y: number, z: number, turned: number): void => {
    const row = new Array<number>(wide).fill(0), plot: Plot = { x, z, ax: Math.cos(turned), az: -Math.sin(turned), half: size.width / 2, deep: size.depth / 2 };
    if (plots.some((other) => plotsMeet(plot, other))) return;
    row[HOUSE_ROW.piece] = piece;
    row[HOUSE_ROW.x] = x;
    row[HOUSE_ROW.y] = y;
    row[HOUSE_ROW.z] = z;
    row[HOUSE_ROW.yaw] = turned;
    row[HOUSE_ROW.paint] = Math.floor(random() * paints);
    row[HOUSE_ROW.seed] = random();
    rows.push(...row);
    plots.push(plot);
  };
  for (let station: number = quay.front.from; station < quay.front.to;) {
    const piece = choose(), size = sizes[piece];
    if (!size) break;
    const at = frameAlong(track, station + size.width / 2, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), lateral = quay.front.lateral + size.depth / 2;
    settle(piece, size, at.x + at.nx * lateral, roadLift(station) + quay.front.base, at.z + at.nz * lateral, Math.atan2(-at.nx, -at.nz));
    station += size.width + 0.08;
  }
  HARBOUR.rows.forEach((line, level) => {
    let lateral = from + level * HARBOUR.stepBack;
    while (lateral < to) {
      const piece = choose(), size = sizes[piece], half = (size?.width ?? 8) / 2, [x, z] = place(lateral + half, line.station - HARBOUR.rows[0].station + between(random, -quay.stagger, quay.stagger));
      lateral += half * 2 + apart();
      if (size && random() >= quay.missing) settle(piece, size, x, quayTop(level) - 0.05, z, yaw + between(random, -quay.sway, quay.sway));
    }
  });
  return { rows: Float32Array.from(rows), plots };
}

export function builtUp(plots: readonly Plot[]): (x: number, z: number, room: number) => boolean {
  const cells = new Map<string, Plot[]>();
  for (const plot of plots) {
    const key = `${Math.floor(plot.x / CELL)},${Math.floor(plot.z / CELL)}`;
    cells.set(key, [...cells.get(key) ?? [], plot]);
  }
  return (x, z, room) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const { x: px, z: pz, ax, az, half, deep } of cells.get(`${cx + i},${cz + j}`) ?? []) {
      const dx = x - px, dz = z - pz;
      if (Math.abs(dx * ax + dz * az) < half + room && Math.abs(-dx * az + dz * ax) < deep + room) return true;
    }
    return false;
  };
}
