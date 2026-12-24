import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import type { Random } from '../random.ts';
import type { Triple } from './solid.ts';

export type Pair = readonly [number, number];
export type Four<T> = readonly [T, T, T, T];
export type Cell = Four<number>;

export const STONE_SHEET = {
  colour: 'mirage/roadside/front-colour.webp',
  normal: 'mirage/roadside/front-normal.webp',
  size: [1024, 1918],
  metres: 3,
  courses: [
    { row: [0, 155], joints: [24, 236, 421, 659, 873] },
    { row: [155, 313], joints: [303, 786, 999] },
    { row: [313, 471], joints: [140, 325, 511, 688, 942] },
    { row: [471, 631], joints: [132, 361, 441, 640, 924] },
    { row: [631, 750], joints: [15, 201, 417, 589, 754] },
    { row: [750, 866], joints: [123, 352, 426, 832] },
    { row: [866, 1023], joints: [177, 514, 743, 919] },
  ],
  ashlar: [[434, 1026, 696, 1220], [769, 1026, 1034, 1220], [431, 1339, 700, 1530], [765, 1339, 1036, 1530]],
  half: [[193, 1339, 359, 1530], [80, 1339, 192, 1530], [78, 1028, 188, 1218], [440, 1030, 610, 1216], [522, 1030, 692, 1216], [775, 1030, 945, 1216], [858, 1030, 1028, 1216], [437, 1343, 607, 1526], [526, 1343, 696, 1526], [772, 1343, 942, 1526]],
  long: [[236, 1223, 513, 1335], [575, 1223, 847, 1335], [907, 1223, 1181, 1335], [241, 1534, 519, 1648], [582, 1534, 864, 1648], [924, 1534, 1195, 1648]],
  rough: [[206, 1654, 516, 1915], [518, 1654, 861, 1915], [862, 1654, 1229, 1915]],
} as const satisfies { readonly courses: readonly { readonly row: Pair; readonly joints: readonly number[] }[]; readonly ashlar: readonly Cell[]; readonly half: readonly Cell[]; readonly long: readonly Cell[]; readonly rough: readonly Cell[] } & Record<string, unknown>;

const OPEN: Four<number> = [1, 1, 1, 1];
export const OPEN_SKY = 100;
const NOOK = { rim: 0.42, side: [0.5, 0.74] } as const;
const FINISH = { mostInside: 0.9, courseSlack: 0.24, tie: 1e-4, widest: 0.86, leastEnd: 0.16, stretch: 0.09 } as const;
const UNIT: Four<Pair> = [[0, 0], [1, 0], [1, 1], [0, 1]];
const INWARD: Four<Pair> = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const EDGES = [0, 1, 2, 3] as const;

export interface Patch {
  readonly u: Pair;
  readonly v: Pair;
  readonly turned?: boolean;
}

export function patchOf(cells: readonly Cell[], random: Random, turned = false): Patch {
  const [left, top, right, bottom] = cells[Math.floor(random() * cells.length)] ?? STONE_SHEET.ashlar[0], [wide, tall] = STONE_SHEET.size, u: Pair = [left / wide, right / wide], v: Pair = [1 - bottom / tall, 1 - top / tall];
  return { u: random() < 0.5 ? [u[1], u[0]] : u, v: turned && random() < 0.5 ? [v[1], v[0]] : v, turned };
}

export function dealt<T>(cards: readonly T[], random: Random): () => T[] {
  const deck: T[] = [];
  return () => {
    if (deck.length === 0) deck.push(...cards);
    return deck.splice(Math.floor(random() * deck.length), 1);
  };
}

export function slice(patch: Patch, share: number, at: number): Patch {
  const wide = Math.min(1, share), low = (1 - wide) * at;
  return { ...patch, v: [lerp(...patch.v, low), lerp(...patch.v, low + wide)] };
}

export interface Course {
  readonly low: number;
  readonly high: number;
  readonly row: Pair;
  readonly stones: readonly { readonly u: Pair; readonly wide: number }[];
}

export function coursesOf(low: number, high: number, random: Random): Course[] {
  const rows: (typeof STONE_SHEET.courses)[number][] = [], { courses, size, metres } = STONE_SHEET, scale = metres / size[0];
  let tall = 0, last = -1;
  while (high - low - tall > FINISH.courseSlack) {
    const picked = (last + 1 + Math.floor(random() * (courses.length - 1))) % courses.length, course = courses[picked] ?? courses[0];
    rows.push(course);
    tall += (course.row[1] - course.row[0]) * scale;
    last = picked;
  }
  const stretch = (high - low) / tall;
  let level = low;
  return rows.map(({ row, joints }) => {
    const from = level, around: readonly number[] = joints;
    level += (row[1] - row[0]) * scale * stretch;
    const stones = around.map((left, i) => {
      const right = around[i + 1] ?? (around[0] ?? 0) + size[0];
      return { u: [left / size[0], right / size[0]] as const, wide: (right - left) * scale };
    });
    return { low: from, high: level, row: [1 - row[1] / size[1], 1 - row[0] / size[1]], stones };
  });
}

export interface Laid {
  readonly from: number;
  readonly to: number;
  readonly u: Pair;
}

export function layStones(stones: Course['stones'], long: number, random: Random): Laid[] {
  const laid: Laid[] = [];
  let at = 0, last = -1;
  while (long - at > FINISH.tie) {
    const picked = stones.length > 1 ? (last + 1 + Math.floor(random() * (stones.length - 1))) % stones.length : 0, stone = stones[picked];
    if (!stone) break;
    const wide = stone.wide * (1 + (random() - 0.5) * 2 * FINISH.stretch), begun = at === 0 ? random() * 0.6 : 0, whole = wide * (1 - begun), rest = long - at, seen = rest - whole < FINISH.leastEnd ? rest : whole, share = Math.min(1, begun + seen / wide);
    const u: Pair = [lerp(...stone.u, begun), lerp(...stone.u, share)];
    laid.push({ from: at, to: at + seen, u: random() < 0.5 ? [u[1], u[0]] : u });
    at += seen;
    last = picked;
  }
  return laid;
}

export function mitres(path: readonly Pair[]): Pair[] {
  const ways = path.slice(1).map((to, i): Pair => {
    const from = path[i] ?? to, long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [-(to[1] - from[1]) / long, (to[0] - from[0]) / long];
  });
  return path.map((_, i): Pair => {
    const before = ways[i - 1] ?? ways[i] ?? [0, 1], after = ways[i] ?? before, open = 1 + before[0] * after[0] + before[1] * after[1];
    return open < FINISH.tie ? after : [(before[0] + after[0]) / open, (before[1] + after[1]) / open];
  });
}

export const mirrored = (path: readonly Pair[]): Pair[] => path.map(([s, out]): Pair => [-s, out]).reverse();

export interface BlockShape {
  readonly front: number;
  readonly deep: number;
  readonly bevel: number;
  readonly sides: readonly number[];
}

export class Masonry {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colours: number[] = [];
  readonly indices: number[] = [];
  readonly walls: number[] = [];
  under: number = OPEN_SKY;

  get count(): number {
    return this.positions.length / 3;
  }

  quad(corners: Four<Triple>, patch: Patch, tint: Triple, spots: Four<Pair> = UNIT, shades: Four<number> = OPEN): void {
    const [a, b, c, d] = corners, px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2];
    const nx = py * qz - pz * qy, ny = pz * qx - px * qz, nz = px * qy - py * qx, long = Math.hypot(nx, ny, nz);
    if (long < FINISH.tie) return;
    const first = this.count;
    corners.forEach((corner, i) => {
      const [across, up] = spots[i] ?? UNIT[0];
      this.positions.push(...corner);
      this.walls.push(...corner, this.under);
      this.normals.push(nx / long, ny / long, nz / long);
      this.uvs.push(lerp(...patch.u, patch.turned ? up : across), lerp(...patch.v, patch.turned ? across : up));
      this.colours.push(...tint.map((value) => value * (shades[i] ?? 1)));
    });
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  panel(from: Pair, to: Pair, low: number, high: number, patch: Patch, tint: Triple): void {
    this.quad([[from[0], low, from[1]], [to[0], low, to[1]], [to[0], high, to[1]], [from[0], high, from[1]]], patch, tint);
  }

  block(outline: Four<Pair>, { front, deep, bevel, sides }: BlockShape, patch: Patch, tint: Triple): void {
    const corner = (i: number): Pair => outline[i & 3] ?? outline[0], unit = (from: Pair, to: Pair): Pair => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      return [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    };
    const inner = (i: number): Triple => {
      const at = corner(i), ahead = unit(at, corner(i + 1)), behind = unit(at, corner(i + 3));
      return [at[0] + (ahead[0] + behind[0]) * bevel, at[1] + (ahead[1] + behind[1]) * bevel, front];
    };
    const wide = Math.hypot(corner(1)[0] - corner(0)[0], corner(1)[1] - corner(0)[1]), tall = Math.hypot(corner(2)[0] - corner(1)[0], corner(2)[1] - corner(1)[1]);
    const inset = (i: number, metres: number, both: boolean): Pair => {
      const base = UNIT[i & 3] ?? UNIT[0], into = INWARD[i & 3] ?? INWARD[0], also = INWARD[(i + 3) & 3] ?? INWARD[0];
      const share = (way: Pair): Pair => [way[0] * Math.min(FINISH.mostInside, metres / wide), way[1] * Math.min(FINISH.mostInside, metres / tall)], one = share(into), two = share(also);
      return both ? [base[0] + one[0] + two[0], base[1] + one[1] + two[1]] : [base[0] + one[0], base[1] + one[1]];
    };
    const rim = (i: number, out: number): Triple => [corner(i)[0], corner(i)[1], out];
    this.quad([inner(0), inner(1), inner(2), inner(3)], patch, tint, [inset(0, bevel, true), inset(1, bevel, true), inset(2, bevel, true), inset(3, bevel, true)]);
    for (const i of EDGES) {
      const from = UNIT[i], to = UNIT[(i + 1) & 3] ?? UNIT[0], into = INWARD[i], share = Math.min(FINISH.mostInside, deep / (into[0] === 0 ? tall : wide));
      this.quad([rim(i, front - bevel), rim(i + 1, front - bevel), inner(i + 1), inner(i)], patch, tint, [from, to, inset(i + 1, bevel, true), inset(i, bevel, true)], [NOOK.rim, NOOK.rim, 1, 1]);
      if (sides.includes(i)) this.quad([rim(i, front - deep), rim(i + 1, front - deep), rim(i + 1, front - bevel), rim(i, front - bevel)], patch, tint, [[from[0] + into[0] * share, from[1] + into[1] * share], [to[0] + into[0] * share, to[1] + into[1] * share], to, from], [NOOK.side[0], NOOK.side[0], NOOK.side[1], NOOK.side[1]]);
    }
  }

  sweep(path: readonly Pair[], level: number, profile: readonly Pair[], cell: number, tint: Triple, pick: (tall: number) => Patch): void {
    const lean = mitres(path);
    path.slice(1).forEach((to, k) => {
      const from = path[k] ?? to, before = lean[k] ?? [0, 1], after = lean[k + 1] ?? before, steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / cell));
      const at = (share: number, [out, up]: Pair): Triple => [lerp(from[0], to[0], share) + lerp(before[0], after[0], share) * out, level + up, lerp(from[1], to[1], share) + lerp(before[1], after[1], share) * out];
      for (let step = 0; step < steps; step++) profile.slice(1).forEach((high, j) => {
        const low = profile[j] ?? high, left = step / steps, right = (step + 1) / steps;
        this.quad([at(left, low), at(right, low), at(right, high), at(left, high)], pick(Math.hypot(high[0] - low[0], high[1] - low[1])), tint);
      });
    });
  }

  wall(path: readonly Pair[], courses: readonly Course[], random: Random, shade: () => Triple, floor: (s: number) => number = () => -Infinity): void {
    path.slice(1).forEach((to, k) => {
      const from = path[k] ?? to, long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      for (const { low, high, row, stones } of courses) for (const stone of layStones(stones, long, random)) {
        const tint = shade(), parts = Math.ceil((stone.to - stone.from) / FINISH.widest), tall = high - low;
        for (let part = 0; part < parts; part++) {
          const left = lerp(stone.from, stone.to, part / parts) / long, right = lerp(stone.from, stone.to, (part + 1) / parts) / long, s0 = lerp(from[0], to[0], left), s1 = lerp(from[0], to[0], right), out0 = lerp(from[1], to[1], left), out1 = lerp(from[1], to[1], right);
          const foot0 = clamp(floor(s0), low, high), foot1 = clamp(floor(s1), low, high);
          if (foot0 >= high && foot1 >= high) continue;
          this.quad([[s0, foot0, out0], [s1, foot1, out1], [s1, high, out1], [s0, high, out0]], { u: [lerp(...stone.u, part / parts), lerp(...stone.u, (part + 1) / parts)], v: row }, tint, [[0, (foot0 - low) / tall], [1, (foot1 - low) / tall], [1, 1], [0, 1]]);
        }
      }
    });
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute('aWall', new THREE.Float32BufferAttribute(this.walls, 4));
    geometry.setIndex(this.indices);
    return geometry;
  }
}
