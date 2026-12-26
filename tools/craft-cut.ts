import type { Point } from '../src/world/craft-pose.ts';

export const CUT = {
  facing: -0.35,
  cell: 0.005,
  covered: 0.012,
  weld: 1e5,
  weldWay: 60,
  onEdge: 3e-4,
  hidden: 0.008,
  samples: 24,
  margin: 0.02,
  fit: { rounds: 9, least: 0.01 },
  plate: { cell: 0.007, tilt: 0.01, thick: 0.006, shade: [0.55, 0.8], rounds: 5 },
  rib: { half: 0.008, top: 0.6, tall: 0.009, inset: 0.016, across: [1 / 3, 2 / 3], shade: 0.85, looks: 48, least: 0.08, clear: 2 },
  knuckle: { at: [0.1, 0.5, 0.9], long: 0.056, radius: 0.0072, shade: 0.9 },
  rim: [0.9, 0.7],
  cover: { cell: 0.008, near: 0.004, gap: 0.017, soft: 0.003, facing: 0.5, samples: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]] },
  sunk: { scale: 0.05, room: 0.5, bend: 0.003, halves: 12 },
  through: { deep: 0.032, wide: 0.014, beside: 0.012 },
  curtain: { cell: 0.007, bridge: 0.015, beyond: 0.005, behind: 0.001 },
} as const;

export interface Grain {
  readonly panel: number;
  readonly under: number;
  readonly steps: number;
  readonly sides: number;
  readonly skin: number;
  readonly hole: number;
  readonly steep: number;
}

export const GRAINS = {
  own: { panel: 0.0006, under: 0.004, steps: 4, sides: 8, skin: 0.0004, hole: 0.002, steep: 0.001 },
  rival: { panel: 0.003, under: 0.01, steps: 2, sides: 6, skin: 0.0026, hole: 0.005, steep: 0.1 },
} as const satisfies Readonly<Record<string, Grain>>;

export interface Skin {
  readonly finish: string;
  readonly place: ArrayLike<number>;
  readonly way: ArrayLike<number>;
  readonly shade: ArrayLike<number>;
  readonly index: ArrayLike<number>;
}

export interface Sheet {
  readonly place: number[];
  readonly way: number[];
  readonly shade: number[];
  readonly index: number[];
}

export type Flat = readonly [number, number];
export type Outline = readonly [Flat, Flat, Flat, Flat];
export type Face = 'left' | 'right' | 'deck' | 'rear';

export interface Opening {
  readonly face: Face;
  readonly outline: Outline;
  readonly depth: Flat;
  readonly hinge: 'line' | 'least';
  readonly relief: number;
  readonly slack: number;
}

type Height = (u: number, v: number) => number;
export type Through = (u: number, v: number) => boolean;
const NOWHERE: Through = () => false;

export interface Frame {
  readonly at: Point;
  readonly x: Point;
  readonly y: Point;
  readonly z: Point;
}

const FACES: Readonly<Record<Face, { readonly u: 0 | 2; readonly v: 1 | 2; readonly d: 0 | 1 | 2; readonly out: 1 | -1 }>> = {
  left: { u: 2, v: 1, d: 0, out: 1 },
  right: { u: 2, v: 1, d: 0, out: -1 },
  deck: { u: 0, v: 2, d: 1, out: 1 },
  rear: { u: 0, v: 1, d: 2, out: -1 },
};

type Corner = readonly number[];

export const freshSheet = (): Sheet => ({ place: [], way: [], shade: [], index: [] });
const mix = (a: Corner, b: Corner, share: number): Corner => a.map((value, i) => value + ((b[i] ?? 0) - value) * share);
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Point, b: Point, share = 1): Point => [a[0] - b[0] * share, a[1] - b[1] * share, a[2] - b[2] * share];
const unit = (a: Point): Point => {
  const size = Math.max(Math.hypot(...a), 1e-12);
  return [a[0] / size, a[1] / size, a[2] / size];
};

const beside = ([au, av]: Flat, [bu, bv]: Flat, u: number, v: number): number => ((bu - au) * (v - av) - (bv - av) * (u - au)) / Math.max(Math.hypot(bu - au, bv - av), 1e-9);
const edgesOf = (outline: Outline): readonly (readonly [Flat, Flat])[] => {
  const [a, b, c] = outline, ring = beside(a, b, c[0], c[1]) > 0 ? outline : [...outline].reverse();
  return ring.flatMap((from, i) => {
    const to = ring[(i + 1) % ring.length];
    return to ? [[from, to] as const] : [];
  });
};

const boundsOf = (outline: Outline): { readonly low: Flat; readonly high: Flat } => {
  const [us, vs] = [outline.map(([u]) => u), outline.map(([, v]) => v)];
  return { low: [Math.min(...us), Math.min(...vs)], high: [Math.max(...us), Math.max(...vs)] };
};

export function grown(outline: Outline, by: number): Outline {
  const { low, high } = boundsOf(outline), out = ([u, v]: Flat): Flat => [u + by * Math.sign(u - (low[0] + high[0]) / 2), v + by * Math.sign(v - (low[1] + high[1]) / 2)], [a, b, c, d] = outline;
  return [out(a), out(b), out(c), out(d)];
}

interface Grid {
  readonly low: Flat;
  readonly across: number;
  readonly along: number;
}

const gridOver = (outline: Outline): Grid => {
  const { low, high } = boundsOf(outline);
  return { low, across: Math.ceil((high[0] - low[0]) / CUT.cell) + 1, along: Math.ceil((high[1] - low[1]) / CUT.cell) + 1 };
};
const spotOf = ({ low }: Grid, k: number, j: number): Flat => [low[0] + k * CUT.cell, low[1] + j * CUT.cell];
const cellOf = ({ low }: Grid, u: number, v: number): Flat => [Math.round((u - low[0]) / CUT.cell), Math.round((v - low[1]) / CUT.cell)];
const discOf = (radius: number): readonly Flat[] => {
  const reach = Math.floor(radius / CUT.cell + 1e-6), steps = Array.from({ length: reach * 2 + 1 }, (_, i) => i - reach);
  return steps.flatMap((k) => steps.map((j): Flat => [k, j])).filter(([k, j]) => Math.hypot(k, j) <= reach);
};
const around = (cells: Float32Array, { across, along }: Grid, radius: number, pick: (a: number, b: number) => number): Float32Array => {
  const round = discOf(radius);
  return cells.map((own, i) => round.reduce((best, [dk, dj]) => {
    const k = i % across + dk, j = Math.floor(i / across) + dj;
    return k < 0 || j < 0 || k >= across || j >= along ? best : pick(best, cells[j * across + k] ?? best);
  }, own));
};

export interface Ground {
  readonly outline: Outline;
  readonly grid: Grid;
  readonly tops: Float32Array;
  at(u: number, v: number): number;
}

export interface Cut {
  readonly sheets: ReadonlyMap<string, Sheet>;
  readonly ground: Ground;
}

function pour(sheets: Map<string, Sheet>, welded: Map<string, number>, finish: string, corner: Corner): number {
  const sheet = sheets.get(finish) ?? freshSheet(), key = `${finish} ${corner.map((value, i) => Math.round(value * (i < 3 ? CUT.weld : CUT.weldWay))).join(' ')}`, known = welded.get(key);
  sheets.set(finish, sheet);
  if (known !== undefined) return known;
  const made = sheet.shade.length;
  sheet.place.push(...corner.slice(0, 3));
  sheet.way.push(...corner.slice(3, 6));
  sheet.shade.push(corner[6] ?? 1);
  welded.set(key, made);
  return made;
}

export function cutSkin(skins: readonly Skin[], { face, outline, depth: [least, most] }: Opening): Cut {
  const { u, v, d, out } = FACES[face], edges = edgesOf(outline), found: { readonly finish: string; readonly ring: readonly Corner[] }[] = [];
  const { high } = boundsOf(outline), grid = gridOver(outline), { low, across, along } = grid, tops = new Float32Array(across * along).fill(-Infinity);
  for (const { finish, place, way, shade, index } of skins) for (let i = 0; i + 2 < index.length; i += 3) {
    const ids = [index[i] ?? 0, index[i + 1] ?? 0, index[i + 2] ?? 0], us = ids.map((id) => place[id * 3 + u] ?? 0), vs = ids.map((id) => place[id * 3 + v] ?? 0), ds = ids.map((id) => (place[id * 3 + d] ?? 0) * out);
    if (Math.max(...us) < low[0] || Math.min(...us) > high[0] || Math.max(...vs) < low[1] || Math.min(...vs) > high[1] || Math.max(...ds) < least || Math.min(...ds) > most) continue;
    const [a, b, c] = ids.map((id): Point => [place[id * 3] ?? 0, place[id * 3 + 1] ?? 0, place[id * 3 + 2] ?? 0]);
    if (!a || !b || !c || unit(cross(minus(b, a), minus(c, a)))[d] * out < CUT.facing) continue;
    let ring: Corner[] = ids.map((id) => [place[id * 3] ?? 0, place[id * 3 + 1] ?? 0, place[id * 3 + 2] ?? 0, way[id * 3] ?? 0, way[id * 3 + 1] ?? 0, way[id * 3 + 2] ?? 0, shade[id] ?? 1]);
    for (const [from, to] of edges) {
      const sides = ring.map((corner) => beside(from, to, corner[u] ?? 0, corner[v] ?? 0));
      ring = ring.flatMap((corner, k) => {
        const next = ring[(k + 1) % ring.length], here = sides[k] ?? 0, there = sides[(k + 1) % ring.length] ?? 0, kept = here >= 0 ? [corner] : [];
        return next && here * there < 0 ? [...kept, mix(corner, next, here / (here - there))] : kept;
      });
    }
    if (ring.length < 3) continue;
    found.push({ finish, ring });
    const u0 = Math.max(0, Math.ceil((Math.min(...us) - low[0]) / CUT.cell)), u1 = Math.min(across - 1, Math.floor((Math.max(...us) - low[0]) / CUT.cell)), v0 = Math.max(0, Math.ceil((Math.min(...vs) - low[1]) / CUT.cell)), v1 = Math.min(along - 1, Math.floor((Math.max(...vs) - low[1]) / CUT.cell));
    const [ua = 0, ub = 0, uc = 0] = us, [va = 0, vb = 0, vc = 0] = vs, [da = 0, db = 0, dc = 0] = ds, size = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc);
    if (Math.abs(size) < 1e-12) continue;
    for (let j = v0; j <= v1; j++) for (let k = u0; k <= u1; k++) {
      const pu = low[0] + k * CUT.cell, pv = low[1] + j * CUT.cell, s = ((vb - vc) * (pu - uc) + (uc - ub) * (pv - vc)) / size, t = ((vc - va) * (pu - uc) + (ua - uc) * (pv - vc)) / size, r = 1 - s - t;
      if (s < -1e-6 || t < -1e-6 || r < -1e-6) continue;
      tops[j * across + k] = Math.max(tops[j * across + k] ?? 0, s * da + t * db + r * dc);
    }
  }
  const at = (pu: number, pv: number): number => {
    const [k, j] = cellOf(grid, pu, pv);
    for (let reach = 0; reach < 4; reach++) for (let dj = -reach; dj <= reach; dj++) for (let dk = -reach; dk <= reach; dk++) {
      const column = Math.min(Math.max(k + dk, 0), across - 1), row = Math.min(Math.max(j + dj, 0), along - 1), top = tops[row * across + column] ?? -Infinity;
      if (top > -Infinity) return top;
    }
    return Number.NaN;
  };
  const sheets = new Map<string, Sheet>(), welded = new Map<string, number>();
  for (const { finish, ring } of found) {
    const middle = ring.reduce((sum, corner) => sum.map((value, i) => value + (corner[i] ?? 0) / ring.length), new Array<number>(7).fill(0));
    const seen = [...ring, middle].some((corner) => (corner[d] ?? 0) * out > at(corner[u] ?? 0, corner[v] ?? 0) - CUT.covered);
    if (!seen) continue;
    const corners = ring.map((corner) => pour(sheets, welded, finish, corner)), sheet = sheets.get(finish);
    for (let k = 1; k + 1 < corners.length; k++) {
      const [a = 0, b = 0, c = 0] = [corners[0], corners[k], corners[k + 1]];
      if (sheet && a !== b && b !== c && c !== a) sheet.index.push(a, b, c);
    }
  }
  return { sheets, ground: { outline, grid, tops, at } };
}

interface Spot {
  readonly u: number;
  readonly v: number;
  readonly depth: number;
}

function curved(spots: readonly Spot[], weights: readonly number[]): Height {
  const rows = Array.from({ length: 6 }, () => new Array<number>(7).fill(0));
  spots.forEach(({ u, v, depth }, i) => {
    const terms = [1, u, v, u * u, u * v, v * v, depth], weight = weights[i] ?? 0;
    rows.forEach((row, r) => terms.forEach((term, k) => { row[k] = (row[k] ?? 0) + (terms[r] ?? 0) * term * weight; }));
  });
  for (let k = 0; k < 6; k++) {
    const best = rows.slice(k).reduce((most, row, i) => (Math.abs(row[k] ?? 0) > Math.abs(rows[most]?.[k] ?? 0) ? k + i : most), k), pivot = rows[best], other = rows[k];
    if (!pivot || !other) continue;
    rows[best] = other;
    rows[k] = pivot;
    const size = pivot[k] ?? 0;
    if (Math.abs(size) < 1e-12) continue;
    rows.forEach((row, i) => {
      if (i === k) return;
      const share = (row[k] ?? 0) / size;
      pivot.forEach((value, m) => { row[m] = (row[m] ?? 0) - share * value; });
    });
  }
  const [k0 = 0, k1 = 0, k2 = 0, k3 = 0, k4 = 0, k5 = 0] = rows.map((row, k) => (Math.abs(row[k] ?? 0) < 1e-12 ? 0 : (row[6] ?? 0) / (row[k] ?? 1)));
  return (u, v) => k0 + k1 * u + k2 * v + k3 * u * u + k4 * u * v + k5 * v * v;
}

export function envelope({ outline, at }: Ground, { slack }: Pick<Opening, 'slack'>): Height {
  const count = CUT.samples, { rounds, least } = CUT.fit, spots = Array.from({ length: (count + 1) ** 2 }, (_, i): Spot => {
    const [u, v] = inOutline(outline, i % (count + 1) / count, Math.floor(i / (count + 1)) / count);
    return { u, v, depth: at(u, v) };
  }).filter(({ depth }) => Number.isFinite(depth));
  let level = curved(spots, spots.map(() => 1));
  for (let round = 1; round < rounds; round++) {
    const last = level;
    level = curved(spots, spots.map(({ u, v, depth }) => (depth - last(u, v) > -slack ? 1 : least)));
  }
  return level;
}

export function inOutline([a, b, c, e]: Outline, along: number, down: number): Flat {
  const side = (k: 0 | 1): number => (a[k] * (1 - along) + b[k] * along) * (1 - down) + (e[k] * (1 - along) + c[k] * along) * down;
  return [side(0), side(1)];
}

const placeOn = (face: Face, u: number, v: number, depth: number): Point => {
  const { u: iu, v: iv, d, out } = FACES[face], spot: [number, number, number] = [0, 0, 0];
  spot[iu] = u;
  spot[iv] = v;
  spot[d] = depth * out;
  return spot;
};

export function throughOf({ outline, grid, at }: Ground, top: Height, pipes: readonly Flat[]): Through {
  const { deep, wide, beside: near } = CUT.through, { across, along } = grid, edges = edgesOf(outline), round = discOf(wide), mark = (test: (k: number, j: number) => boolean): Uint8Array => Uint8Array.from({ length: across * along }, (_, i) => Number(test(i % across, Math.floor(i / across))));
  const marked = (cells: Uint8Array, k: number, j: number, beyond: boolean): boolean => (k < 0 || j < 0 || k >= across || j >= along ? beyond : cells[j * across + k] === 1), inside = mark((k, j) => edges.every(([from, to]) => beside(from, to, ...spotOf(grid, k, j)) >= 0));
  const sunk = mark((k, j) => {
    const [u, v] = spotOf(grid, k, j);
    return !marked(inside, k, j, false) || !(top(u, v) - at(u, v) < deep);
  }), core = mark((k, j) => marked(inside, k, j, false) && round.every(([dk, dj]) => marked(sunk, k + dk, j + dj, true))), open = mark((k, j) => marked(inside, k, j, false) && round.some(([dk, dj]) => marked(core, k + dk, j + dj, false)));
  const reached = new Uint8Array(across * along), next = pipes.flatMap((pipe) => discOf(near).map(([dk, dj]): Flat => {
    const [k, j] = cellOf(grid, ...pipe);
    return [k + dk, j + dj];
  }));
  for (let place = next.pop(); place; place = next.pop()) {
    const [k, j] = place;
    if (!marked(open, k, j, false) || marked(reached, k, j, true)) continue;
    reached[j * across + k] = 1;
    next.push([k + 1, j], [k - 1, j], [k, j + 1], [k, j - 1]);
  }
  return (u, v) => marked(reached, ...cellOf(grid, u, v), false);
}

export function levelled({ place, way, shade, index }: Sheet, { face, relief }: Opening, top: Height, { under, steep }: Grain, through = NOWHERE): Sheet {
  const { u, v, d, out } = FACES[face], { scale, room, bend, halves } = CUT.sunk, made: Sheet = { place: [...place], way: [...way], shade: [...shade], index: [] }, added = new Map<string, number>();
  const spot = (id: number): Point => [made.place[id * 3] ?? 0, made.place[id * 3 + 1] ?? 0, made.place[id * 3 + 2] ?? 0], sunkAt = (id: number): number => {
    const at = spot(id);
    return top(at[u], at[v]) - relief - at[d] * out;
  }, sunk = shade.map((_, id) => sunkAt(id)), isDeep = (id: number): boolean => (sunk[id] ?? 0) >= 0;
  const raise = (id: number): number => {
    const below = sunk[id] ?? 0;
    return below > 0 ? below - room * under * (1 - Math.exp(-below / scale)) : 0;
  }, whole = (id: number): Corner => [...spot(id), ...made.way.slice(id * 3, id * 3 + 3), made.shade[id] ?? 1];
  const between = (a: number, b: number, share: number, why: string): number => {
    const key = `${why} ${Math.min(a, b)} ${Math.max(a, b)}`, known = added.get(key), id = known ?? sunk.length;
    if (known !== undefined) return id;
    const corner = mix(whole(a), whole(b), share);
    made.place.push(...corner.slice(0, 3));
    made.way.push(...corner.slice(3, 6));
    made.shade.push(corner[6] ?? 1);
    sunk.push(sunkAt(id));
    added.set(key, id);
    return id;
  };
  const half = (a: number, b: number): number => between(a, b, 0.5, 'half'), bent = (a: number, b: number): number => (isDeep(a) || isDeep(b) ? Math.abs(raise(half(a, b)) - (raise(a) + raise(b)) / 2) : 0), rim = (a: number, b: number): number => {
    const [from, to] = [sunk[a] ?? 0, sunk[b] ?? 0];
    return between(a, b, from / (from - to), 'rim');
  };
  const isOpen = (ring: readonly number[]): boolean => {
    const [su, sv] = ring.map(spot).reduce(([pu, pv], at): [number, number] => [pu + at[u] / ring.length, pv + at[v] / ring.length], [0, 0] as [number, number]);
    return ring.length > 0 && through(su, sv);
  };
  const keep = (corners: readonly [number, number, number], flat: boolean): void => {
    const deep = corners.filter(isDeep);
    if (deep.length === 3 && (flat || isOpen(corners))) return;
    const ring = deep.length === 0 || deep.length === 3 || !isOpen(deep) ? corners : corners.flatMap((corner, k) => {
      const next = corners[(k + 1) % 3] ?? corner, kept = isDeep(corner) ? [] : [corner];
      return isDeep(corner) === isDeep(next) ? kept : [...kept, rim(corner, next)];
    });
    for (let k = 1; k + 1 < ring.length; k++) made.index.push(ring[0] ?? 0, ring[k] ?? 0, ring[k + 1] ?? 0);
  };
  const split = (corners: readonly [number, number, number], flat: boolean, left: number): void => {
    const [a, b, c] = corners, [ab, bc, ca] = [bent(a, b), bent(b, c), bent(c, a)], most = Math.max(ab, bc, ca);
    if (left === 0 || most < bend) return keep(corners, flat);
    const [from, to, over] = most === ab ? [a, b, c] : most === bc ? [b, c, a] : [c, a, b], middle = half(from, to);
    split([from, middle, over], flat, left - 1);
    split([middle, to, over], flat, left - 1);
  };
  for (let i = 0; i < index.length; i += 3) {
    const [a = 0, b = 0, c = 0] = index.slice(i, i + 3);
    split([a, b, c], Math.abs(unit(cross(minus(spot(b), spot(a)), minus(spot(c), spot(a))))[d]) <= steep, halves);
  }
  for (let id = 0; id < sunk.length; id++) made.place[id * 3 + d] = (made.place[id * 3 + d] ?? 0) + raise(id) * out;
  return made;
}

interface Bars {
  readonly between: (u: number, v: number) => boolean;
  readonly depth: Height;
}

function barsOf({ face, outline }: Opening, { place, index }: Sheet): Bars {
  const { u, v, d, out } = FACES[face], { near, gap, soft, facing, samples } = CUT.cover, edges = edgesOf(outline), tops = new Map<string, Point>(), close = new Set<string>();
  const cellOf = (value: number): number => Math.round(value / near), reach = Math.floor(gap / near), steps = Array.from({ length: reach * 2 + 1 }, (_, i) => i - reach), disc = steps.flatMap((x) => steps.map((y): Flat => [x, y])).filter(([x, y]) => Math.hypot(x, y) <= reach);
  const spot = (id = 0): Point => [place[id * 3] ?? 0, place[id * 3 + 1] ?? 0, place[id * 3 + 2] ?? 0];
  for (let i = 0; i + 2 < index.length; i += 3) {
    const [a, b, c] = [spot(index[i]), spot(index[i + 1]), spot(index[i + 2])];
    if (unit(cross(minus(b, a), minus(c, a)))[d] * out < facing) continue;
    for (const [p, q, r] of samples) {
      const [x, y, depth] = [u, v, d].map((k) => (a[k] ?? 0) * p + (b[k] ?? 0) * q + (c[k] ?? 0) * r), key = `${cellOf(x ?? 0)} ${cellOf(y ?? 0)}`, top = (depth ?? 0) * out;
      if (top > (tops.get(key)?.[2] ?? -Infinity)) tops.set(key, [cellOf(x ?? 0), cellOf(y ?? 0), top]);
    }
  }
  for (const [x, y] of tops.values()) for (const [across, up] of disc) close.add(`${x + across} ${y + up}`);
  return {
    between: (pu, pv) => disc.every(([across, up]) => {
      const x = cellOf(pu) + across, y = cellOf(pv) + up;
      return close.has(`${x} ${y}`) || edges.some(([from, to]) => beside(from, to, x * near, y * near) < 0);
    }),
    depth: (pu, pv) => {
      let sum = 0, weight = 0;
      for (const [across, up] of disc) {
        const bar = tops.get(`${cellOf(pu) + across} ${cellOf(pv) + up}`);
        if (!bar) continue;
        const share = 1 / ((bar[0] * near - pu) ** 2 + (bar[1] * near - pv) ** 2 + soft ** 2);
        sum += bar[2] * share;
        weight += share;
      }
      return sum / Math.max(weight, 1e-9);
    },
  };
}

function sheetOver(plan: Opening, cell: number, covers: Through, depth: Height): Sheet {
  const { face, outline } = plan, { d, out } = FACES[face], [a, b, c, e] = outline, sheet = freshSheet(), right = handed(face, plan), way = [0, 1, 2].map((k) => (k === d ? out : 0));
  const across = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - e[0], c[1] - e[1])) / cell), down = Math.ceil(Math.max(Math.hypot(e[0] - a[0], e[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])) / cell), kept: boolean[] = [];
  for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) {
    const [u, v] = inOutline(outline, i / across, j / down), covered = covers(u, v);
    kept.push(covered);
    sheet.place.push(...placeOn(face, u, v, covered ? depth(u, v) : 0));
    sheet.way.push(...way);
    sheet.shade.push(1);
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const k = j * (across + 1) + i, l = k + 1, n = k + across + 1, m = n + 1;
    if ([k, l, m, n].every((corner) => kept[corner])) sheet.index.push(...(right ? [k, l, m, k, m, n] : [k, n, m, k, m, l]));
  }
  return sheet;
}

export function coverOf(plan: Opening, grille: Sheet): Sheet {
  const { between, depth } = barsOf(plan, grille);
  return sheetOver(plan, CUT.cover.cell, between, depth);
}

export function curtainOf(plan: Opening, { grid, tops }: Ground): Sheet {
  const { cell, bridge, beyond, behind } = CUT.curtain, closed = around(around(tops, grid, bridge, Math.max), grid, bridge, Math.min), wide = around(closed, grid, beyond, Math.max), depth: Height = (u, v) => {
    const [k, j] = cellOf(grid, u, v);
    return (wide[j * grid.across + k] ?? -Infinity) - behind;
  };
  return sheetOver(plan, cell, (u, v) => Number.isFinite(depth(u, v)), depth);
}

function edgeOf({ index }: Sheet): readonly Flat[] {
  const used = new Map<string, number>(), all = index.map((a, i): Flat => [a, index[i % 3 === 2 ? i - 2 : i + 1] ?? 0]), keyOf = ([a, b]: Flat): string => `${Math.min(a, b)} ${Math.max(a, b)}`;
  for (const side of all) used.set(keyOf(side), (used.get(keyOf(side)) ?? 0) + 1);
  return all.filter((side) => used.get(keyOf(side)) === 1);
}

export function panelOf(plan: Opening, top: Height, { under }: Grain, through = NOWHERE): Sheet {
  const { face, outline, relief } = plan, { cell, tilt, rounds } = CUT.plate, { u, v, d, out } = FACES[face], depth: Height = (pu, pv) => top(pu, pv) - relief - under, edges = edgesOf(outline), sheet = sheetOver(plan, cell, (pu, pv) => !through(pu, pv), depth), { place, way } = sheet;
  const at = (id: number): Flat => [place[id * 3 + u] ?? 0, place[id * 3 + v] ?? 0], near = new Map<number, number[]>();
  for (const [a, b] of edgeOf(sheet)) for (const [id, other] of [[a, b], [b, a]] as const) near.set(id, [...near.get(id) ?? [], other]);
  const loose = [...near].filter(([id, others]) => others.length === 2 && edges.every(([from, to]) => beside(from, to, ...at(id)) > CUT.onEdge));
  for (let round = 0; round < rounds; round++) for (const [id, [pu, pv]] of loose.map(([id, others]): readonly [number, Flat] => {
    const [here, ...there] = [id, ...others].map(at);
    return [id, [0, 1].map((k) => (here?.[k as 0 | 1] ?? 0) / 2 + there.reduce((sum, spot) => sum + spot[k as 0 | 1], 0) / 4) as unknown as Flat];
  })) placeOn(face, pu, pv, depth(pu, pv)).forEach((value, k) => { place[id * 3 + k] = value; });
  for (let id = 0; id < sheet.shade.length; id++) {
    const [pu, pv] = at(id), lean: [number, number, number] = [0, 0, 0];
    lean[u] = (depth(pu - tilt, pv) - depth(pu + tilt, pv)) / (2 * tilt);
    lean[v] = (depth(pu, pv - tilt) - depth(pu, pv + tilt)) / (2 * tilt);
    lean[d] = out;
    unit(lean).forEach((value, k) => { way[id * 3 + k] = value; });
  }
  return sheet;
}

export function slabOf(panel: Sheet, { face }: Opening): { readonly front: Sheet; readonly back: Sheet } {
  const { thick, shade: [near, far] } = CUT.plate, { d, out } = FACES[face], { place, way, shade, index } = panel, spot = (id: number): Point => [place[id * 3] ?? 0, place[id * 3 + 1] ?? 0, place[id * 3 + 2] ?? 0], behind = (id: number): Point => {
    const at: [number, number, number] = [...spot(id)];
    at[d] -= thick * out;
    return at;
  };
  const back: Sheet = { place: shade.flatMap((_, id) => behind(id)), way: way.map((value) => -value), shade: shade.map(() => far), index: index.map((_, i) => index[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1] ?? 0) };
  for (const [a, b] of edgeOf(panel)) quad(back, [spot(b), spot(a), behind(a), behind(b)], [far, far, far, far]);
  return { front: { place, way, shade: shade.map(() => near), index }, back };
}

function quad(into: Sheet, corners: readonly [Point, Point, Point, Point], shades: readonly [number, number, number, number]): void {
  const [a, b, c, e] = corners, way = unit(cross(minus(c, a), minus(e, b))), base = into.shade.length;
  for (const corner of corners) into.place.push(...corner);
  into.way.push(...way, ...way, ...way, ...way);
  into.shade.push(...shades);
  into.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

const handed = (face: Face, { outline: [a, b, c] }: Opening): boolean => {
  const { u, v, d, out } = FACES[face], across: [number, number, number] = [0, 0, 0], down: [number, number, number] = [0, 0, 0];
  across[u] = b[0] - a[0];
  across[v] = b[1] - a[1];
  down[u] = c[0] - b[0];
  down[v] = c[1] - b[1];
  return cross(across, down)[d] * out > 0;
};

export function ribsOf(plan: Opening, top: Height, { under, steps }: Grain, through = NOWHERE): Sheet {
  const { face, outline: [a, b, c, e], relief } = plan, { thick } = CUT.plate, { half, top: slim, tall, inset, across, shade, looks, least, clear } = CUT.rib, sheet = freshSheet(), right = handed(face, plan);
  const wide = (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - e[0], c[1] - e[1])) / 2, deep = (Math.hypot(e[0] - a[0], e[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) / 2, [sideways, downwards] = [half / wide, half / deep], edge = [inset / wide, inset / deep] as const;
  const spot = (along: number, below: number, up: number): Point => {
    const [u, v] = inOutline(plan.outline, along, below);
    return placeOn(face, u, v, top(u, v) - relief - under - thick - up);
  };
  const run = (from: Flat, to: Flat): void => {
    const level = from[1] === to[1], [ou, ov] = level ? [0, downwards] : [sideways, 0], turn = level !== right, on = (share: number): Flat => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    const row = (share: number): readonly [Point, Point, Point, Point] => {
      const [u, v] = on(share);
      return [spot(u - ou, v - ov, 0), spot(u - ou * slim, v - ov * slim, tall), spot(u + ou * slim, v + ov * slim, tall), spot(u + ou, v + ov, 0)];
    }, face4 = (p: Point, q: Point, r: Point, s: Point): void => quad(sheet, turn ? [p, s, r, q] : [p, q, r, s], [shade, shade, shade, shade]);
    const free = (share: number): boolean => [-clear, -1, 0, 1, clear].every((side) => {
      const [u, v] = on(share);
      return !through(...inOutline(plan.outline, u + ou * side, v + ov * side));
    }), stretches: [number, number][] = [];
    for (let i = 0; i <= looks; i++) {
      const last = stretches.at(-1);
      if (!free(i / looks)) continue;
      if (last && Math.abs(last[1] - (i - 1) / looks) < 1e-9) last[1] = i / looks;
      else stretches.push([i / looks, i / looks]);
    }
    for (const [start, end] of stretches) {
      if (end - start < least) continue;
      const pieces = Math.max(1, Math.round(steps * (end - start))), rows = Array.from({ length: pieces + 1 }, (_, i) => row(start + (end - start) * i / pieces)), [first, last] = [rows[0], rows[pieces]];
      rows.slice(1).forEach((there, i) => {
        const here = rows[i];
        if (here) for (const k of [0, 1, 2] as const) face4(here[k], here[(k + 1) as 1 | 2 | 3], there[(k + 1) as 1 | 2 | 3], there[k]);
      });
      if (start > 0 && first) face4(first[3], first[2], first[1], first[0]);
      if (end < 1 && last) face4(...last);
    }
  };
  const [eu, ev] = edge;
  run([eu, ev], [1 - eu, ev]);
  run([eu, 1 - ev], [1 - eu, 1 - ev]);
  for (const along of [eu, ...across, 1 - eu]) run([along, ev], [along, 1 - ev]);
  return sheet;
}

export function knucklesOf({ outline: [a, b] }: Opening, { at, x, y, z }: Frame, { sides }: Grain): Sheet {
  const { at: places, long, radius, shade } = CUT.knuckle, sheet = freshSheet(), wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const share of places) {
    const middle = (share - 0.5) * wide, spot = (along: number, turn: number): Point => [0, 1, 2].map((k) => (at[k] ?? 0) + (x[k] ?? 0) * (middle + along) + ((y[k] ?? 0) * Math.cos(turn) + (z[k] ?? 0) * Math.sin(turn)) * radius) as unknown as Point;
    for (let i = 0; i < sides; i++) {
      const [from, to] = [i / sides * Math.PI * 2, (i + 1) / sides * Math.PI * 2];
      quad(sheet, [spot(-long / 2, from), spot(-long / 2, to), spot(long / 2, to), spot(long / 2, from)], [shade, shade, shade, shade]);
    }
    for (const end of [-1, 1]) for (let i = 1; i + 2 < sides; i += 2) {
      const turns = [0, i, i + 1, i + 2].map((k) => spot(end * long / 2, k / sides * Math.PI * -2 * end)), [p, q, r, s] = turns;
      if (p && q && r && s) quad(sheet, [p, q, r, s], [shade, shade, shade, shade]);
    }
  }
  return sheet;
}

export function rimOf(sheet: Sheet, { face, outline, relief }: Opening, top: Height, { under, skin }: Grain): Sheet {
  const { place } = sheet, { u, v } = FACES[face], edges = edgesOf(outline), rim = freshSheet(), [near, far] = CUT.rim, spot = (id: number): Point => [place[id * 3] ?? 0, place[id * 3 + 1] ?? 0, place[id * 3 + 2] ?? 0];
  const deep = (at: Point): Point => placeOn(face, at[u], at[v], top(at[u], at[v]) - relief - under);
  for (const [a, b] of edgeOf(sheet)) {
    const from = spot(a), to = spot(b);
    if (edges.some(([p, q]) => [from, to].every((end) => Math.abs(beside(p, q, end[u], end[v])) < CUT.onEdge + skin))) quad(rim, [to, from, deep(from), deep(to)], [near, near, far, far]);
  }
  return rim;
}

export function frameOf({ face, outline, hinge }: Opening, top: Height): Frame {
  const { d, out } = FACES[face], depths = Array.from({ length: CUT.samples + 1 }, (_, i) => top(...inOutline(outline, i / CUT.samples, CUT.margin))), level = depths.reduce((sum, depth) => sum + depth, 0) / depths.length;
  const slope = hinge === 'least' ? 0 : (depths.at(-1) ?? 0) - (depths[0] ?? 0), base = hinge === 'least' ? Math.min(...depths) : level, lineAt = (share: number): Point => placeOn(face, ...inOutline(outline, share, 0), base + slope * (share - 0.5) - CUT.hidden);
  const middle = lineAt(0.5), [fu, fv] = inOutline(outline, 0.5, 1), free = placeOn(face, fu, fv, top(fu, fv)), run = unit(minus(lineAt(1), lineAt(0))), down = minus(free, middle), z = unit(minus(down, run, dot(down, run))), y = cross(z, run);
  return y[d] * out > 0 ? { at: middle, x: run, y, z } : { at: middle, x: minus([0, 0, 0], run), y: minus([0, 0, 0], y), z };
}
