import { islands, type Piece } from './street-cars.ts';

export const TRUE = { cell: 0.016, inner: 2 / 3, facing: 0.3, same: 0.94, folded: 0, foldedShare: 0.2, swap: 0.2, rounds: 6, spot: 2e5, tint: 500, empty: 1e-12, grid: { middle: 1024, wide: 2048 } } as const;

type Vec = readonly [number, number, number];

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: Vec, b: Vec, c: Vec, u: number, v: number, w: number): Vec => [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w];
const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
const row = (rows: Float32Array, at: number): Vec => [rows[at * 3] ?? 0, rows[at * 3 + 1] ?? 0, rows[at * 3 + 2] ?? 0];

export function nearestOn(p: Vec, a: Vec, b: Vec, c: Vec): Vec {
  const ab = minus(b, a), ac = minus(c, a), ap = minus(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = minus(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0];
  const cp = minus(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)];
  const va = d3 * d6 - d5 * d4, along = d4 - d3 + (d5 - d6);
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return [0, 1 - (d4 - d3) / along, (d4 - d3) / along];
  const all = va + vb + vc;
  return [va / all, vb / all, vc / all];
}

export type Shading = (at: Vec, facing: Vec) => Vec | null;

export function shadingOf({ points, normals, index }: Piece): Shading {
  const { middle: zero, wide } = TRUE.grid, key = (x: number, y: number, z: number): number => ((x + zero) * wide + y + zero) * wide + z + zero, cellOf = (value: number): number => Math.floor(value / TRUE.cell), cells = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [row(points, index[t] ?? 0), row(points, index[t + 1] ?? 0), row(points, index[t + 2] ?? 0)];
    if (Math.hypot(...cross(minus(b, a), minus(c, a))) < TRUE.empty) continue;
    const middle = mix(a, b, c, 1 / 3, 1 / 3, 1 / 3), at = key(cellOf(middle[0]), cellOf(middle[1]), cellOf(middle[2])), held = cells.get(at);
    if (held) held.push(t);
    else cells.set(at, [t]);
  }
  return (at, facing) => {
    const [cx, cy, cz] = [cellOf(at[0]), cellOf(at[1]), cellOf(at[2])];
    let best = Infinity, found: Vec | null = null;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) for (const t of cells.get(key(x, y, z)) ?? []) {
      const [i, j, k] = [index[t] ?? 0, index[t + 1] ?? 0, index[t + 2] ?? 0], [a, b, c] = [row(points, i), row(points, j), row(points, k)], share = nearestOn(at, a, b, c), gap = minus(at, mix(a, b, c, ...share)), far = dot(gap, gap);
      if (!(far < best)) continue;
      const normal = unit(mix(row(normals, i), row(normals, j), row(normals, k), ...share));
      if (dot(normal, facing) < TRUE.facing) continue;
      best = far;
      found = normal;
    }
    return found;
  };
}

export function unfolded(piece: Piece): Piece {
  const { points, normals, tint, index } = piece, spots = new Map<string, number>(), spot = Uint32Array.from({ length: points.length / 3 }, (_, i) => {
    const key = [...row(points, i).map((value) => Math.round(value * TRUE.spot)), ...[0, 1, 2, 3].map((k) => Math.round((tint[i * 4 + k] ?? 0) * TRUE.tint))].join(), at = spots.get(key) ?? spots.size;
    spots.set(key, at);
    return at;
  });
  const bend = (i: number, j: number, k: number): number => {
    const face = cross(minus(row(points, j), row(points, i)), minus(row(points, k), row(points, i)));
    return Math.hypot(...face) < TRUE.empty ? -1 : dot(unit(face), unit(mix(row(normals, i), row(normals, j), row(normals, k), 1, 1, 1)));
  };
  const parts = islands(index, points.length / 3).map((part) => {
    let whole = 0, over = 0;
    for (let t = 0; t < part.length; t += 3) {
      const [i, j, k] = [part[t] ?? 0, part[t + 1] ?? 0, part[t + 2] ?? 0], area = Math.hypot(...cross(minus(row(points, j), row(points, i)), minus(row(points, k), row(points, i))));
      whole += area;
      over += bend(i, j, k) < TRUE.folded ? area : 0;
    }
    return { part, sound: over <= whole * TRUE.foldedShare };
  });
  const made = Uint32Array.from(parts.flatMap(({ part }) => [...part])), mend = Uint8Array.from(parts.flatMap(({ part, sound }) => Array.from({ length: part.length / 3 }, () => sound ? 1 : 0))), size = spots.size, edges = new Map<number, number>();
  const corners = (t: number): readonly [number, number, number] => [made[t * 3] ?? 0, made[t * 3 + 1] ?? 0, made[t * 3 + 2] ?? 0], edge = (from: number, to: number): number => (spot[from] ?? 0) * size + (spot[to] ?? 0);
  const enter = (t: number, ids: readonly [number, number, number]): void => {
    made.set(ids, t * 3);
    ids.forEach((id, k) => edges.set(edge(id, ids[(k + 1) % 3] ?? 0), t));
  };
  const leave = (t: number): void => corners(t).forEach((id, k, ids) => {
    const at = edge(id, ids[(k + 1) % 3] ?? 0);
    if (edges.get(at) === t) edges.delete(at);
  });
  mend.forEach((_, t) => enter(t, corners(t)));
  for (let round = 0; round < TRUE.rounds; round++) {
    let swapped = 0;
    mend.forEach((sound, t) => {
      const ids = corners(t), was = bend(...ids);
      if (sound === 0 || was >= TRUE.folded) return;
      let best: number = Math.max(TRUE.swap, was), swap = (): void => {};
      ids.forEach((a, k) => {
        const b = ids[(k + 1) % 3] ?? 0, c = ids[(k + 2) % 3] ?? 0, other = edges.get(edge(b, a));
        if (other === undefined || other === t || mend[other] === 0) return;
        const held = corners(other), d = held.find((id) => spot[id] !== spot[a] && spot[id] !== spot[b]);
        if (d === undefined || spot[d] === spot[c] || edges.has(edge(c, d)) || edges.has(edge(d, c))) return;
        const good = Math.min(bend(a, d, c), bend(d, b, c));
        if (good <= best) return;
        best = good;
        swap = () => {
          leave(t);
          leave(other);
          enter(t, [a, d, c]);
          enter(other, [d, b, c]);
          swapped++;
        };
      });
      swap();
    });
    if (swapped === 0) break;
  }
  const kept: number[] = [];
  mend.forEach((sound, t) => {
    const [i, j, k] = corners(t), back = sound === 1 && bend(i, j, k) < TRUE.folded;
    if (new Set([spot[i], spot[j], spot[k]]).size === 3) kept.push(i, back ? k : j, back ? j : k);
  });
  return { ...piece, index: Uint32Array.from(kept) };
}

export function truer(piece: Piece, shading: Shading): Piece {
  const { points, normals, uv, tint, look, index } = piece, count = points.length / 3, groups: { sum: Vec; at: number }[][] = Array.from({ length: count }, () => []), from: number[] = [], corners: { t: number; k: number; at: number; normal: Vec; weight: number }[] = [];
  const rest = (1 - TRUE.inner) / 2, spread = 1 / (TRUE.inner - rest);
  for (let t = 0; t < index.length; t += 3) {
    const ids = [index[t] ?? 0, index[t + 1] ?? 0, index[t + 2] ?? 0] as const, [a, b, c] = [row(points, ids[0]), row(points, ids[1]), row(points, ids[2])], face = cross(minus(b, a), minus(c, a)), facing = unit(face), own = ids.map((id) => row(normals, id));
    const seen = ([[TRUE.inner, rest, rest], [rest, TRUE.inner, rest], [rest, rest, TRUE.inner]] as const).map((share, k) => shading(mix(a, b, c, ...share), facing) ?? own[k] ?? facing), [p = facing, q = facing, r = facing] = seen, total = mix(p, q, r, 1, 1, 1);
    ids.forEach((at, k) => {
      const here = seen[k] ?? facing;
      corners.push({ t: t + k, k, at, normal: unit(mix(here, total, total, spread, -rest * spread, 0)), weight: Math.hypot(...face) });
    });
  }
  const made = new Uint32Array(index.length);
  for (const { t, at, normal, weight } of [...corners].sort((a, b) => b.weight - a.weight)) {
    const near = groups[at] ?? [];
    let group = near.find(({ sum }) => dot(unit(sum), normal) > TRUE.same);
    if (!group) {
      group = { sum: [0, 0, 0], at: from.length };
      from.push(at);
      near.push(group);
    }
    group.sum = mix(group.sum, normal, normal, 1, weight, 0);
    made[t] = group.at;
  }
  const take = <T extends Float32Array | Uint8Array>(rows: T, wide: number, out: T): T => {
    from.forEach((old, i) => {
      for (let k = 0; k < wide; k++) out[i * wide + k] = rows[old * wide + k] ?? 0;
    });
    return out;
  };
  const shaded = new Float32Array(from.length * 3);
  for (const near of groups) for (const { sum, at } of near) shaded.set(unit(sum), at * 3);
  return { ...piece, points: take(points, 3, new Float32Array(from.length * 3)), normals: shaded, uv: take(uv, 2, new Float32Array(from.length * 2)), tint: take(tint, 4, new Float32Array(from.length * 4)), look: take(look, 4, new Uint8Array(from.length * 4)), index: made };
}
