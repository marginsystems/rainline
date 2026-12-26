import * as THREE from 'three';
import type { Triple } from './solid.ts';

export type Outline = readonly (readonly [out: number, up: number])[];

export interface LoftEnd {
  readonly at: Triple;
  readonly across: Triple;
  readonly outline: Outline;
}

export interface LoftLook {
  readonly colour: Triple;
  readonly caps?: readonly [boolean, boolean];
  readonly run?: number;
}

export function loft(from: LoftEnd, to: LoftEnd, { colour, caps = [false, false], run = 0 }: LoftLook): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], plates: number[] = [], index: number[] = [];
  const place = ({ at, across }: LoftEnd, [out, up]: readonly [number, number]): THREE.Vector3 => new THREE.Vector3(at[0] + across[0] * out, at[1] + up, at[2] + across[2] * out);
  const long = Math.hypot(to.at[0] - from.at[0], to.at[2] - from.at[2]), count = from.outline.length;
  const quad = (corners: readonly THREE.Vector3[], marks: readonly (readonly [number, number])[]): void => {
    const [a, b, c, d] = corners, first = positions.length / 3;
    if (!a || !b || !c || !d) return;
    const normal = c.clone().sub(a).cross(d.clone().sub(b)).normalize();
    corners.forEach((corner, i) => {
      const [across = 0, along = 0] = marks[i] ?? [];
      positions.push(corner.x, corner.y, corner.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(across, along);
      plates.push(across, along, 0);
    });
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  let around = 0;
  for (let k = 0; k < count; k++) {
    const a = from.outline[k], b = from.outline[(k + 1) % count], c = to.outline[k], d = to.outline[(k + 1) % count];
    if (!a || !b || !c || !d) continue;
    const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
    quad([place(from, a), place(from, b), place(to, d), place(to, c)], [[around, run], [around + wide, run], [around + wide, run + long], [around, run + long]]);
    around += wide;
  }
  const middle = ({ outline }: LoftEnd): readonly [number, number] => [outline.reduce((sum, [out]) => sum + out, 0) / count, outline.reduce((sum, [, up]) => sum + up, 0) / count];
  for (const [end, shown, turned] of [[from, caps[0], true], [to, caps[1], false]] as const) {
    if (!shown) continue;
    const centre = middle(end);
    for (let k = 0; k < count; k++) {
      const a = end.outline[k], b = end.outline[(k + 1) % count];
      if (!a || !b) continue;
      const [p, q] = turned ? [b, a] : [a, b], half: readonly [number, number] = [(centre[0] + p[0]) / 2, (centre[1] + p[1]) / 2];
      quad([place(end, centre), place(end, half), place(end, p), place(end, q)], [centre, half, p, q]);
    }
  }
  const geometry = new THREE.BufferGeometry(), corners = positions.length / 3;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aPlate', new THREE.Float32BufferAttribute(plates, 3));
  geometry.setAttribute('aMember', new THREE.Float32BufferAttribute(new Float32Array(corners * 2), 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: corners }, () => colour).flat(), 3));
  geometry.setIndex(index);
  return geometry;
}
