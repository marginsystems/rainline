import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { LAND } from './ground-plan.ts';
import { tileAt, type ProfilePoint } from './place.ts';
import { terraceEdge, VINEYARD } from './vineyard.ts';

export const TERRACE_WALL = {
  stations: [LAND.terracesFrom - 1.1, LAND.terracesTo + 1.1],
  from: 12.65, foot: -0.7, thick: 0.62, over: 0.05,
  before: 0.3, above: 0.12,
  slab: { out: 0.09, high: 0.16, bedded: 0.02 },
} as const;

export interface WallStep {
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

export function terraceWallSteps(station: number): WallStep[] {
  const { from, over, before, above } = TERRACE_WALL, edges = Array.from({ length: VINEYARD.steps + 1 }, (_, step) => terraceEdge(station, step)), first = edges[0]?.lateral ?? from;
  const steps = edges.slice(1).map((next, step): WallStep => {
    const edge = edges[step] ?? next;
    return { from: edge.lateral - before, to: next.lateral - before, top: Math.max(edge.y + VINEYARD.rise, next.y) + above };
  });
  return [{ from, to: first - before, top: LAND.terraceTop + over }, ...steps];
}

export function terraceWallOutline(station: number): ProfilePoint[] {
  const { from, foot } = TERRACE_WALL, steps = terraceWallSteps(station), end = steps[steps.length - 1]?.to ?? from;
  return [{ lateral: from, y: foot }, { lateral: end, y: foot }, ...steps.toReversed().flatMap(({ from: near, to: far, top }) => [{ lateral: far, y: top }, { lateral: near, y: top }])];
}

export function stoneUvs(geometry: THREE.BufferGeometry, metres: number): THREE.BufferGeometry {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const side = Math.abs(normal.getX(i)) > 0.5, flat = Math.abs(normal.getY(i)) > 0.5;
    uv.setXY(i, (side ? position.getZ(i) : position.getX(i)) / metres, (flat ? position.getZ(i) : position.getY(i)) / metres);
  }
  return geometry;
}

export function terraceWalls(track: Track, metres: number): THREE.BufferGeometry {
  const { stations, thick, slab } = TERRACE_WALL;
  return mergeGeometries(stations.map((station) => {
    const body = new THREE.ExtrudeGeometry(new THREE.Shape(terraceWallOutline(station).map(({ lateral, y }) => new THREE.Vector2(lateral, y))), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
    const slabs = terraceWallSteps(station).map(({ from, to, top }) => new THREE.BoxGeometry(to - from + slab.out * 2, slab.high, thick + slab.out * 2).toNonIndexed().translate((from + to) / 2, top + slab.high / 2 - slab.bedded, 0));
    const at = tileAt(track, { station, lateral: 0, y: 0, size: [1, 1, 1], pitch: 0 });
    return stoneUvs(mergeGeometries([body, ...slabs]), metres).rotateY(at.yaw).translate(at.x, at.y, at.z);
  }));
}
