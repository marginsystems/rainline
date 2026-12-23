import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { roadGrade, roadLift } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import type { Tile } from './tiles.ts';

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export interface Spot {
  readonly station: number;
  readonly lateral: number;
  readonly y: number;
  readonly size: readonly [number, number, number];
  readonly lean?: number;
  readonly turn?: number;
  readonly pitch?: number;
  readonly delay?: number;
  readonly seed?: number;
  readonly side?: number;
  readonly place?: readonly [number, number, number, number];
}

export function tileAt(track: Track, spot: Spot): Tile {
  const station = mod(spot.station, track.length), at = frameAlong(track, station, frame);
  return {
    x: at.x + at.nx * spot.lateral, y: spot.y + roadLift(station), z: at.z + at.nz * spot.lateral,
    yaw: Math.atan2(at.tx, at.tz) + (spot.turn ?? 0), lean: spot.lean ?? 0, pitch: spot.pitch ?? -Math.atan(roadGrade(station)) * Math.cos(spot.turn ?? 0), size: spot.size,
    station: spot.station, delay: spot.delay ?? 0, seed: spot.seed ?? 0.5, side: spot.side ?? (Math.sign(spot.lateral) || 1),
    place: spot.place ?? [0, 0, spot.size[0], spot.size[2]],
  };
}

export interface ProfilePoint {
  readonly lateral: number;
  readonly y: number;
}

export function extrude(track: Track, from: number, to: number, step: number, profile: readonly ProfilePoint[] | ((station: number) => readonly ProfilePoint[])): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const rows = Math.max(1, Math.ceil((to - from) / step));
  let columns = 0;
  for (let row = 0; row <= rows; row++) {
    const station = from + (to - from) * row / rows;
    const at = frameAlong(track, mod(station, track.length), frame), lift = roadLift(mod(station, track.length));
    const points = typeof profile === 'function' ? profile(station) : profile;
    columns = points.length;
    let u = 0;
    points.forEach((point, k) => {
      const before = points[k - 1];
      if (before) u += Math.hypot(point.lateral - before.lateral, point.y - before.y);
      positions.push(at.x + at.nx * point.lateral, point.y + lift, at.z + at.nz * point.lateral);
      uvs.push(u, station);
    });
  }
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < columns - 1; k++) {
      const i = row * columns + k;
      indices.push(i, i + columns, i + 1, i + 1, i + columns, i + columns + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
