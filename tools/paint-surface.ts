import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import * as THREE from 'three';
import { GL, openModel, type Model } from './parcels.ts';

export const CALM = {
  parts: ['Paint'],
  piece: 0.014,
  cuts: 40,
  reach: 0.12,
  wide: 0.05,
  facing: 0.3,
  stray: [12, 9, 7, 6],
  keep: [9, 16],
  thin: 1e-9,
  ease: 1e-5,
  flat: 1e-30,
  half: 512,
} as const;

const SHAPE = { corners: 3, rows: 12, third: 1 / 3 } as const;

export interface Skin {
  readonly points: ArrayLike<number>;
  readonly normals: Float32Array;
  readonly index: ArrayLike<number>;
}

interface Specks {
  readonly place: Float64Array;
  readonly way: Float64Array;
  readonly area: Float64Array;
  readonly cells: ReadonlyMap<number, readonly number[]>;
}

const cell = (value: number): number => Math.floor(value / CALM.reach) + CALM.half;
const cellAt = (x: number, y: number, z: number): number => (x * CALM.half * 2 + y) * CALM.half * 2 + z;

export function specksOf(skins: readonly Skin[]): Specks {
  const place: number[] = [], way: number[] = [], areas: number[] = [], cells = new Map<number, number[]>();
  const [a, b, c, normal, mean, speck] = Array.from({ length: 6 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  for (const { points, normals, index } of skins) for (let t = 0; t < index.length; t += SHAPE.corners) {
    mean.set(0, 0, 0);
    [a, b, c].forEach((corner, k) => {
      const at = (index[t + k] ?? 0) * 3;
      corner.set(points[at] ?? 0, points[at + 1] ?? 0, points[at + 2] ?? 0);
      mean.add(speck.set(normals[at] ?? 0, normals[at + 1] ?? 0, normals[at + 2] ?? 0));
    });
    const long = Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c));
    b.sub(a);
    c.sub(a);
    const twice = normal.crossVectors(b, c).length();
    if (twice < CALM.thin) continue;
    normal.divideScalar(normal.dot(mean) < 0 ? -twice : twice);
    const cuts = Math.max(1, Math.min(CALM.cuts, Math.ceil(long / CALM.piece)));
    for (let i = 0; i < cuts; i++) for (let j = 0; j < 2 * (cuts - i) - 1; j++) {
      const inner = j % 2 === 0 ? SHAPE.third : 2 * SHAPE.third;
      speck.copy(a).addScaledVector(b, (i + inner) / cuts).addScaledVector(c, (Math.floor(j / 2) + inner) / cuts);
      const key = cellAt(cell(speck.x), cell(speck.y), cell(speck.z)), known = cells.get(key);
      if (known) known.push(areas.length);
      else cells.set(key, [areas.length]);
      place.push(speck.x, speck.y, speck.z);
      way.push(normal.x, normal.y, normal.z);
      areas.push(twice / 2 / (cuts * cuts));
    }
  }
  return { place: Float64Array.from(place), way: Float64Array.from(way), area: Float64Array.from(areas), cells };
}

export function surfaceWay({ place, way, area, cells }: Specks, x: number, y: number, z: number, start: THREE.Vector3): THREE.Vector3 {
  const near: number[] = [], [cx, cy, cz] = [cell(x), cell(y), cell(z)];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const s of cells.get(cellAt(cx + i, cy + j, cz + k)) ?? []) {
    const away = ((place[s * 3] ?? 0) - x) ** 2 + ((place[s * 3 + 1] ?? 0) - y) ** 2 + ((place[s * 3 + 2] ?? 0) - z) ** 2;
    if (away < CALM.reach ** 2 && (way[s * 3] ?? 0) * start.x + (way[s * 3 + 1] ?? 0) * start.y + (way[s * 3 + 2] ?? 0) * start.z > CALM.facing) near.push(s);
  }
  const across = new THREE.Vector3(0, 1, 0).cross(start);
  if (across.lengthSq() < CALM.facing ** 2) across.set(1, 0, 0).cross(start);
  across.normalize();
  const along = start.clone().cross(across), found = start.clone(), fit = [start.clone(), new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const own = new THREE.Vector3(), away = new THREE.Vector3(), guess = new THREE.Vector3(), solve = new THREE.Matrix3();
  for (const stray of CALM.stray) {
    const limit = 1 / (2 * (1 - Math.cos(stray * THREE.MathUtils.DEG2RAD))), sums = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    let whole = 0, u = 0, v = 0, uu = 0, uv = 0, vv = 0;
    for (const s of near) {
      own.fromArray(way, s * 3);
      away.set((place[s * 3] ?? 0) - x, (place[s * 3 + 1] ?? 0) - y, (place[s * 3 + 2] ?? 0) - z);
      const ax = away.dot(across), al = away.dot(along);
      guess.copy(fit[0]).addScaledVector(fit[1], ax).addScaledVector(fit[2], al).normalize();
      const weight = (area[s] ?? 0) * Math.exp(-away.lengthSq() / (2 * CALM.wide ** 2) - guess.distanceToSquared(own) * limit);
      whole += weight;
      u += weight * ax;
      v += weight * al;
      uu += weight * ax * ax;
      uv += weight * ax * al;
      vv += weight * al * al;
      sums[0].addScaledVector(own, weight);
      sums[1].addScaledVector(own, weight * ax);
      sums[2].addScaledVector(own, weight * al);
    }
    solve.set(whole, u, v, u, uu + whole * CALM.ease, uv, v, uv, vv + whole * CALM.ease);
    if (whole < CALM.thin || Math.abs(solve.determinant()) < CALM.flat) break;
    solve.invert();
    const m = solve.elements;
    fit.forEach((row, i) => row.set(0, 0, 0).addScaledVector(sums[0], m[i] ?? 0).addScaledVector(sums[1], m[i + 3] ?? 0).addScaledVector(sums[2], m[i + 6] ?? 0));
    found.copy(fit[0]).normalize();
  }
  const bend = found.angleTo(start) * THREE.MathUtils.RAD2DEG;
  return start.clone().lerp(found, 1 - THREE.MathUtils.smoothstep(bend, CALM.keep[0], CALM.keep[1])).normalize();
}

export function calmed(skins: readonly Skin[], every = 1): { readonly normals: readonly Float32Array[]; readonly turned: number } {
  const specks = specksOf(skins), start = new THREE.Vector3();
  let sum = 0, count = 0;
  const normals = skins.map((skin) => {
    const next = skin.normals.slice();
    for (let at = 0; at < next.length / 3; at += every) {
      const way = surfaceWay(specks, skin.points[at * 3] ?? 0, skin.points[at * 3 + 1] ?? 0, skin.points[at * 3 + 2] ?? 0, start.fromArray(skin.normals, at * 3).normalize());
      sum += way.angleTo(start) * THREE.MathUtils.RAD2DEG;
      count++;
      way.toArray(next, at * 3);
    }
    return next;
  });
  return { normals, turned: count > 0 ? sum / count : 0 };
}

interface Held extends Skin {
  readonly put: (normals: Float32Array) => void;
}

export function paintOf({ head, body }: Model): Held[] {
  const names = (head.materials ?? []) as readonly { readonly name?: string }[], view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const placed = (at: number | undefined, tight: number): { readonly count: number; readonly from: number; readonly step: number; readonly kind: number } => {
    const accessor = head.accessors[at ?? -1], held = head.bufferViews[accessor?.bufferView ?? -1];
    if (!accessor || !held) throw new Error('A painted part has no surface');
    return { count: accessor.count, from: (held.byteOffset ?? 0) + (accessor.byteOffset ?? 0), step: held.byteStride ?? tight, kind: accessor.componentType };
  };
  return head.meshes.flatMap(({ primitives }) => primitives).filter((primitive) => (CALM.parts as readonly string[]).includes(names[(primitive as { readonly material?: number }).material ?? -1]?.name ?? '')).map(({ attributes, indices }) => {
    const spots = placed(attributes.POSITION, SHAPE.rows), ways = placed(attributes.NORMAL, SHAPE.rows), kind = head.accessors[indices ?? -1]?.componentType, small = kind === GL.short, corners = placed(indices, small ? 2 : 4);
    if (spots.kind !== GL.float || ways.kind !== GL.float || (kind !== GL.short && kind !== GL.long)) throw new Error('A painted part is packed');
    const rows = ({ count, from, step }: typeof spots): Float32Array => Float32Array.from({ length: count * 3 }, (_, i) => view.getFloat32(from + Math.floor(i / 3) * step + i % 3 * 4, true));
    return {
      points: rows(spots),
      normals: rows(ways),
      index: Uint32Array.from({ length: corners.count }, (_, i) => (small ? view.getUint16(corners.from + i * corners.step, true) : view.getUint32(corners.from + i * corners.step, true))),
      put: (normals) => normals.forEach((value, i) => view.setFloat32(ways.from + Math.floor(i / 3) * ways.step + i % 3 * 4, value, true)),
    };
  });
}

export function calmModel(file: Uint8Array): { readonly file: Uint8Array; readonly turned: number } {
  const copy = Uint8Array.from(file), parts = paintOf(openModel(copy)), { normals, turned } = calmed(parts);
  parts.forEach((part, i) => part.put(normals[i] ?? part.normals));
  return { file: copy, turned };
}

if (process.argv[1] && basename(process.argv[1]) === 'paint-surface.ts') for (const path of process.argv.slice(2)) {
  const { file, turned } = calmModel(readFileSync(path));
  writeFileSync(path, file);
  console.log(basename(path), `ripples of ${turned.toFixed(2)} degrees on average taken out of the paint`);
}
