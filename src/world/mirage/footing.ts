import { FACADE } from './facade.ts';
import { LAND } from './ground-plan.ts';
import { Solid, type Quad, type Triple } from './solid.ts';

export const FOOTING = { name: 'footings', underSea: 1.5, ledge: 0.9, footShade: 0.72, everyFloor: -1000, joint: 1e-6 } as const;

const TWO_TRIANGLES = [0, 1, 2, 0, 2, 3] as const;
const QUAD_VERTICES = TWO_TRIANGLES.length;

type Spot = readonly [number, number];

interface Edge {
  readonly first: number;
  readonly last: number;
  readonly from: Spot;
  readonly to: Spot;
  readonly out: Spot;
}

export interface Outline {
  readonly low: number;
  readonly edges: readonly Edge[];
}

export interface Footings {
  readonly solid: Solid;
  readonly from: readonly number[];
  readonly share: readonly number[];
}

const gap = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function groundFloors({ count, positions, normals, uvs, tags }: Solid): Outline[] {
  const found: Outline[] = [], value = (list: readonly number[], at: number): number => list[at] ?? 0, spot = (at: number): Spot => [value(positions, at * 3), value(positions, at * 3 + 2)];
  let edges: Edge[] = [];
  for (let first = 0; first + QUAD_VERTICES <= count; first++) {
    const last = first + QUAD_VERTICES - 1, low = value(positions, first * 3 + 1), buried = value(tags, first * 4 + 3) > 0, tower = value(tags, first * 4 + 1) < FACADE.shopStyle;
    if (!buried || !tower || value(uvs, first * 2 + 1) !== 0 || Math.abs(value(normals, first * 3 + 1)) > FOOTING.joint) continue;
    if (gap(spot(first), spot(first + 1)) > FOOTING.joint || value(positions, first * 3 + 4) <= low) continue;
    const from = spot(first), to = spot(last), before = edges.at(-1);
    if (before && gap(before.to, from) > FOOTING.joint) edges = [];
    edges.push({ first, last, from, to, out: [value(normals, first * 3), value(normals, first * 3 + 2)] });
    if (gap(edges[0]?.from ?? from, to) <= FOOTING.joint) {
      found.push({ low, edges });
      edges = [];
    }
  }
  return found;
}

export function planFootings(walls: Solid): Footings {
  const solid = new Solid(), from: number[] = [], share: number[] = [], foot = LAND.seaLevel - FOOTING.underSea;
  const lay = (corners: readonly Triple[], uvs: readonly Spot[], lenders: Quad, shares: Quad, tag: Quad, colour: Triple): void => {
    solid.face(corners, uvs, { tag, colour });
    for (const corner of TWO_TRIANGLES) {
      from.push(lenders[corner]);
      share.push(shares[corner]);
    }
  };
  for (const { low, edges } of groundFloors(walls)) {
    const wider = edges.map(({ from: [x, z], out }, i): Spot => {
      const before = edges.at(i - 1)?.out ?? out, reach = FOOTING.ledge / (1 + before[0] * out[0] + before[1] * out[1]);
      return [x + (before[0] + out[0]) * reach, z + (before[1] + out[1]) * reach];
    });
    edges.forEach(({ first, last, from: near, to: far }, i) => {
      const a = wider[i] ?? near, b = wider[(i + 1) % edges.length] ?? far, left = walls.uvs[first * 2] ?? 0, right = walls.uvs[last * 2] ?? 0, deep = foot - low;
      const tag: Quad = [walls.tags[first * 4] ?? 0, walls.tags[first * 4 + 1] ?? 0, 0, FOOTING.everyFloor], colour: Triple = [walls.colours[first * 3] ?? 1, walls.colours[first * 3 + 1] ?? 1, walls.colours[first * 3 + 2] ?? 1];
      lay([[a[0], foot, a[1]], [a[0], low, a[1]], [b[0], low, b[1]], [b[0], foot, b[1]]], [[left, deep], [left, 0], [right, 0], [right, deep]], [first, first, last, last], [FOOTING.footShade, 1, 1, FOOTING.footShade], tag, colour);
      lay([[near[0], low, near[1]], [far[0], low, far[1]], [b[0], low, b[1]], [a[0], low, a[1]]], [near, far, b, a], [first, last, last, first], [1, 1, 1, 1], tag, colour);
    });
  }
  return { solid, from, share };
}
