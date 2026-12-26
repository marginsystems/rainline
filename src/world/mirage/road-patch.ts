import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { ROAD } from '../road-material.ts';
import { borrowsLight } from './baked.ts';
import type { Triple } from './solid.ts';

export const ROAD_PATCH = { edge: 12.5, near: 0.01, reach: 4 } as const;

export interface PatchCorner {
  readonly station: number;
  readonly lateral: number;
  readonly at: Triple;
  readonly light: number;
  readonly beside?: number;
}

export interface EdgeCorner {
  readonly index: number;
  readonly station: number;
}

const roads = new WeakMap<Track, THREE.Mesh>(), paints = new WeakMap<Track, THREE.Mesh>();

export function lendRoad<T extends THREE.Mesh>(track: Track, mesh: T): T {
  roads.set(track, mesh);
  return mesh;
}

export const roadOf = (track: Track): THREE.Mesh | undefined => roads.get(track);

export function lendPaint<T extends THREE.Mesh>(track: Track, mesh: T): T {
  paints.set(track, mesh);
  return mesh;
}

export const paintOf = (track: Track): THREE.Mesh | undefined => paints.get(track);

export function edgeCorners(track: Track, road: THREE.Mesh, from: number, until: number): EdgeCorner[] {
  const uv = road.geometry.getAttribute('uv'), found: EdgeCorner[] = [];
  for (let index = 0; index < uv.count; index++) {
    const station = uv.getY(index) * ROAD.tileMetres - track.length;
    if (station >= from && station <= until && Math.abs(uv.getX(index) * ROAD.tileMetres - ROAD_PATCH.edge) < ROAD_PATCH.near) found.push({ index, station });
  }
  return found.sort((a, b) => a.station - b.station);
}

function nearest(edge: readonly EdgeCorner[], station: number): number {
  let best = 0, away = Infinity;
  for (const corner of edge) {
    const far = Math.abs(corner.station - station);
    if (far < away) [best, away] = [corner.index, far];
  }
  return best;
}

export function roadPatch(track: Track, road: THREE.Mesh, rows: readonly (readonly PatchCorner[])[], edge: readonly EdgeCorner[]): THREE.Mesh {
  const corners = rows.flat(), wide = rows[0]?.length ?? 0, edges = corners.map(({ station }) => nearest(edge, station)), from = corners.map(({ beside = 0 }, i) => (edges[i] ?? 0) + beside), raced = road.geometry.getAttribute('aRaceLine'), index: number[] = [], geometry = new THREE.BufferGeometry();
  const each = (size: number, values: (corner: PatchCorner, i: number) => readonly number[]): THREE.BufferAttribute => new THREE.Float32BufferAttribute(corners.flatMap(values), size);
  for (let row = 0; row < rows.length - 1; row++) for (let k = 0; k < wide - 1; k++) {
    const at = row * wide + k;
    index.push(at, at + wide, at + 1, at + 1, at + wide, at + wide + 1);
  }
  geometry.setAttribute('position', each(3, ({ at }) => at));
  geometry.setAttribute('normal', each(3, () => [0, 1, 0]));
  geometry.setAttribute('uv', each(2, ({ station, lateral }) => [lateral / ROAD.tileMetres, (station + track.length) / ROAD.tileMetres]));
  geometry.setAttribute('aRaceLine', each(2, ({ lateral }, i) => [raced.getX(edges[i] ?? 0) + lateral - ROAD_PATCH.edge, raced.getY(edges[i] ?? 0)]));
  geometry.setAttribute('aStation', each(2, ({ station }) => [station, station]));
  geometry.setIndex(index);
  const patch = borrowsLight(new THREE.Mesh(geometry, road.material), { of: road, from, share: corners.map(({ light }) => light) });
  patch.receiveShadow = true;
  patch.layers.mask = road.layers.mask;
  return patch;
}
