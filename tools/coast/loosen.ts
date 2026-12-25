import { clamp } from '../../sim/math.ts';
import type { Track } from '../../sim/track.ts';
import { HOUSE_ROW } from '../../src/world/mirage/dress.ts';
import { coarseLocator, harbourSite, insideHarbour } from '../../src/world/mirage/ground-plan.ts';
import { HARBOUR, harbourPlace, quayTop } from '../../src/world/mirage/harbour.ts';
import { between, seededRandom } from '../../src/world/random.ts';
import { plotsMeet, type HouseSize, type Plot } from './streets.ts';

const DEGREE = Math.PI / 180;

export const LOOSE = {
  seed: 5113,
  storey: 3.1,
  deal: { 'house-00': 0.02, 'house-01': 0.24, 'house-03': 0.13, 'house-04': 0.025, 'house-05': 0.14, 'house-07': 0.045, 'house-10': 0.21, 'house-12': 0.1, 'house-14': 0.09 },
  smallest: 'house-04',
  church: 'house-08',
  churches: { apart: 150, most: 7 },
  old: { stations: [690, 1010], within: 240, spare: 1, turn: 0.4, churches: { apart: 60, more: 2 } },
  hill: {
    dice: 7, gone: 0.24, flat: 0.1, spare: 3.6, turn: 17, own: 9, down: 1.1, sunk: 0.22, tall: 15,
    waves: { metres: 46, along: [2.1, 1.3, 1.7, 0], across: [2.7, 1.1, 1.4, 2], shares: [0.6, 0.4] },
    apart: { cell: 20, push: 0.34, rounds: 14, most: 2.4, overlap: 0.9, least: 0.1 },
  },
  quay: {
    set: 0.05, level: 0.02, past: 6, turns: [-24, -9, -31, 8, -17, -36, -5, -27, 12, -20], first: 3, own: 3,
    block: [1, 2], beside: [0.05, 0.3], wide: [6, 12], alley: [0.9, 2.2], open: 0.5, back: [-1.2, 1.6], step: 0.4, setBack: [0, 1.3], sunk: 0.4, tall: 12,
  },
} as const;

export type Row = number[];
type Beside = (row: Row) => number;
type Wave = readonly [number, number, number, number];

export interface QuayPlace {
  readonly yaw: number;
  readonly place: (lateral: number, back: number) => readonly [number, number];
}

const F = HOUSE_ROW, WIDE = Object.keys(HOUSE_ROW).length, NOWHERE = 1e-6;
const nameOf = (row: Row, sizes: readonly HouseSize[]): string => sizes[row[F.piece] ?? 0]?.name ?? '';
const gapOf = (row: Row, other: Row): readonly [number, number] => [(other[F.x] ?? 0) - (row[F.x] ?? 0), (other[F.z] ?? 0) - (row[F.z] ?? 0)];

export const plotOf = (row: Row, sizes: readonly HouseSize[], room = 0): Plot => {
  const size = sizes[row[F.piece] ?? 0], yaw = row[F.yaw] ?? 0;
  return { x: row[F.x] ?? 0, z: row[F.z] ?? 0, ax: Math.cos(yaw), az: -Math.sin(yaw), half: (size?.width ?? 0) / 2 + room, deep: (size?.depth ?? 0) / 2 + room };
};

export function dealt(pick: number, sizes: readonly HouseSize[], widest = Infinity, deepest = Infinity): number {
  const deal: Readonly<Record<string, number>> = LOOSE.deal, open = sizes.map(({ name, width, depth }) => (width <= widest && depth <= deepest ? deal[name] ?? 0 : 0));
  let left = (pick % 1) * open.reduce((sum, share) => sum + share, 0);
  for (const [piece, share] of open.entries()) {
    left -= share;
    if (left < 0) return piece;
  }
  return sizes.findIndex(({ name }) => name === LOOSE.smallest);
}

function swell(x: number, z: number): number {
  const { metres, along, across, shares } = LOOSE.hill.waves, wave = ([own, other, bend, shift]: Wave, a: number, b: number): number => Math.sin(a / metres * own + Math.sin(b / metres * other + shift) * bend);
  return wave(along, x, z) * shares[0] + wave(across, z, x) * shares[1];
}

const nowhere: Beside = () => Infinity;

function bellsOf(houses: readonly Row[], sizes: readonly HouseSize[], beside: Beside): Row[] {
  const { church, churches, old } = LOOSE, found = houses.filter((house) => nameOf(house, sizes) === church), bells: Row[] = [];
  const ring = (rows: readonly Row[], apart: number, most: number): void => { for (const row of rows) if (bells.length < most && bells.every((bell) => Math.hypot(...gapOf(bell, row)) > apart)) bells.push(row); };
  ring([...found].sort((a, b) => (b[F.y] ?? 0) - (a[F.y] ?? 0)), churches.apart, churches.most);
  ring(found.filter((row) => beside(row) < Infinity).sort((a, b) => beside(a) - beside(b)), old.churches.apart, bells.length + old.churches.more);
  return bells;
}

export function loosenHill(houses: readonly Row[], sizes: readonly HouseSize[], beside: Beside = nowhere): Row[] {
  const { hill, church, storey, old } = LOOSE, random = seededRandom(LOOSE.seed), bells = bellsOf(houses, sizes, beside), kept: Row[] = [];
  for (const row of houses) {
    const [gone = 0, piece = 0, stay = 0, own = 0, down = 0, sunk = 0] = Array.from({ length: hill.dice }, random), size = sizes[row[F.piece] ?? 0], close = beside(row) < Infinity, turned = (swell(row[F.x] ?? 0, row[F.z] ?? 0) * hill.turn + (own * 2 - 1) * hill.own) * DEGREE, next = [...row];
    if (!size || !close && !bells.includes(row) && gone < hill.gone) continue;
    if (close && !bells.includes(row)) {
      if (!(size.name in LOOSE.deal)) next[F.piece] = dealt(piece, sizes, size.width + old.spare, size.depth + old.spare);
      next[F.yaw] = (row[F.yaw] ?? 0) + turned * old.turn;
    } else if (!bells.includes(row)) {
      if (size.name in LOOSE.deal || size.name === church || stay >= hill.flat) next[F.piece] = dealt(piece, sizes, size.width + hill.spare, size.depth + hill.spare);
      next[F.yaw] = (row[F.yaw] ?? 0) + turned;
      next[F.y] = (row[F.y] ?? 0) - down * hill.down - (sunk < hill.sunk && (sizes[next[F.piece] ?? 0]?.height ?? 0) > hill.tall ? storey : 0);
    }
    kept.push(next);
  }
  return moveApart(kept, sizes);
}

function moveApart(rows: readonly Row[], sizes: readonly HouseSize[]): Row[] {
  const { cell, push, rounds, most, overlap, least } = LOOSE.hill.apart, now = rows.map((row) => [...row]), cellAt = (row: Row): readonly [number, number] => [Math.floor((row[F.x] ?? 0) / cell), Math.floor((row[F.z] ?? 0) / cell)];
  for (let round = 0; round < rounds; round++) {
    const cells = new Map<string, number[]>();
    for (const [at, row] of now.entries()) cells.set(cellAt(row).join(), [...cells.get(cellAt(row).join()) ?? [], at]);
    for (const [at, row] of now.entries()) {
      const [i, k] = cellAt(row), near = [-1, 0, 1].flatMap((di) => [-1, 0, 1].flatMap((dk) => cells.get([i + di, k + dk].join()) ?? []));
      for (const other of near) {
        const beside = now[other];
        if (other <= at || !beside || !plotsMeet(plotOf(row, sizes, -overlap / 2), plotOf(beside, sizes, -overlap / 2))) continue;
        const [dx, dz] = gapOf(row, beside), long = Math.max(least, Math.hypot(dx, dz));
        for (const [one, way] of [[row, -1], [beside, 1]] as const) {
          one[F.x] = (one[F.x] ?? 0) + dx / long * push * way;
          one[F.z] = (one[F.z] ?? 0) + dz / long * push * way;
        }
      }
    }
    for (const [at, row] of now.entries()) {
      const from = rows[at] ?? row, [dx, dz] = gapOf(from, row), share = clamp(most / Math.max(Math.hypot(dx, dz), NOWHERE), 0, 1);
      row[F.x] = (from[F.x] ?? 0) + dx * share;
      row[F.z] = (from[F.z] ?? 0) + dz * share;
    }
  }
  return now;
}

interface Standing { readonly piece: number; readonly at: number; readonly back: number; readonly down: number }

export function layQuay({ yaw, place }: QuayPlace, sizes: readonly HouseSize[], paints: number, street: readonly Row[] = []): Row[] {
  const { quay, storey } = LOOSE, random = seededRandom(LOOSE.seed + 1), [from, to] = HARBOUR.lateral;
  return HARBOUR.rows.flatMap((line, level) => {
    const base = line.station - HARBOUR.rows[0].station, own: Row[] = [];
    let lateral = from + level * HARBOUR.stepBack, turn = level * quay.first;
    while (lateral < to) {
      const count = Math.floor(between(random, quay.block[0], quay.block[1] + 1)), turned = ((quay.turns[turn++ % quay.turns.length] ?? 0) + between(random, -quay.own, quay.own)) * DEGREE, block: Standing[] = [];
      let run = 0, last = 0;
      for (let i = 0; i < count; i++) {
        const piece = dealt(random(), sizes), { width = 0, height = 0 } = sizes[piece] ?? {};
        run += width / 2 + (i > 0 ? between(random, ...quay.beside) : 0);
        block.push({ piece, at: run, back: between(random, ...quay.setBack), down: height > quay.tall && random() < quay.sunk ? storey : 0 });
        run += width / 2;
      }
      const cos = Math.cos(turned), sin = Math.sin(turned), shift = between(random, ...quay.back), stand = (start: number): Row[] => block.map(({ piece, at, back, down }) => {
        const along = at - run / 2, [x, z] = place(last = start + run / 2 * cos + along * cos + back * sin, base + shift - along * sin + back * cos), row = new Array<number>(WIDE).fill(0);
        row[F.piece] = piece;
        row[F.x] = x;
        row[F.y] = quayTop(level) - quay.set - down;
        row[F.z] = z;
        row[F.yaw] = yaw + turned;
        return row;
      });
      let made = stand(lateral);
      while (made.some((row) => [...street, ...own].some((other) => plotsMeet(plotOf(row, sizes), plotOf(other, sizes))))) made = stand(lateral += quay.step);
      for (const row of made) {
        row[F.paint] = Math.floor(random() * paints);
        row[F.seed] = random();
        if (last < to + quay.past) own.push(row);
      }
      lateral += run * cos + (random() < quay.open ? between(random, ...quay.wide) : between(random, ...quay.alley));
    }
    return own;
  });
}

export function loosenTown(track: Track, laid: Float32Array, sizes: readonly HouseSize[], paints: number): Row[] {
  const rows = Array.from({ length: laid.length / WIDE }, (_, row): Row => [...laid.subarray(row * WIDE, (row + 1) * WIDE)]), site = harbourSite(track), locate = coarseLocator(track), hill: Row[] = [], street: Row[] = [], { stations: [from, to], within } = LOOSE.old;
  const beside: Beside = (row) => {
    const { station, lateral } = locate(row[F.x] ?? 0, row[F.z] ?? 0), away = Math.abs(lateral);
    return station > from && station < to && away < within ? away : Infinity;
  };
  const terraced = (row: Row): boolean => HARBOUR.rows.some((_, level) => Math.abs((row[F.y] ?? 0) - quayTop(level) + LOOSE.quay.set) < LOOSE.quay.level);
  for (const row of rows) if (!insideHarbour(site(row[F.x] ?? 0, row[F.z] ?? 0))) hill.push(row); else if (!terraced(row)) street.push(row);
  return [...loosenHill(hill, sizes, beside), ...street, ...layQuay(harbourPlace(track), sizes, paints, street)];
}
