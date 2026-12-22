import * as THREE from 'three';
import type { Triple } from './solid.ts';

export interface SheetPoint {
  readonly x: number;
  readonly y: number;
  readonly colour?: Triple;
}

const WHITE: Triple = [1, 1, 1];

export function sheet(points: readonly SheetPoint[], smooth: boolean, lengths = 1): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colours: number[] = [];
  const slopes = points.slice(1).map((to, i): readonly [number, number] => {
    const from = points[i] ?? to, dx = to.x - from.x, dy = to.y - from.y, long = Math.hypot(dx, dy) || 1;
    return [-dy / long, dx / long];
  });
  const at = (i: number, side: number): readonly [number, number] => {
    const here = slopes[side] ?? [0, 1];
    if (!smooth) return here;
    const before = slopes[i - 1] ?? here, after = slopes[i] ?? here, x = before[0] + after[0], y = before[1] + after[1], long = Math.hypot(x, y) || 1;
    return [x / long, y / long];
  };
  let run = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i], to = points[i + 1];
    if (!from || !to) continue;
    const next = run + Math.hypot(to.x - from.x, to.y - from.y), a = at(i, i), b = at(i + 1, i);
    for (let k = 0; k < lengths; k++) {
      const back = k / lengths - 0.5, front = (k + 1) / lengths - 0.5;
      const corner = (point: SheetPoint, normal: readonly [number, number], z: number, u: number): void => {
        positions.push(point.x, point.y, z);
        normals.push(normal[0], normal[1], 0);
        uvs.push(u, z + 0.5);
        colours.push(...(point.colour ?? WHITE));
      };
      for (const [point, normal, z, u] of [[from, a, back, run], [to, b, front, next], [to, b, back, next], [from, a, back, run], [from, a, front, run], [to, b, front, next]] as const) corner(point, normal, z, u);
    }
    run = next;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

export const HOOP = { chamfer: 0.05, grain: 0.25 } as const;

export function hoop(half: number, foot: number, top: number, corner: number, wide: number, deep: number): THREE.BufferGeometry {
  const spine: { readonly x: number; readonly y: number; readonly nx: number; readonly ny: number }[] = [{ x: half, y: foot, nx: 1, ny: 0 }];
  for (const [centre, from] of [[half - corner, 0], [corner - half, Math.PI / 2]] as const) for (let i = 0; i <= 10; i++) {
    const angle = from + i / 10 * Math.PI / 2;
    spine.push({ x: centre + Math.cos(angle) * corner, y: top - corner + Math.sin(angle) * corner, nx: Math.cos(angle), ny: Math.sin(angle) });
  }
  spine.push({ x: -half, y: foot, nx: -1, ny: 0 });
  const { chamfer } = HOOP, a = wide / 2, b = deep / 2;
  const ring: readonly (readonly [number, number])[] = [[-a, -b + chamfer], [-a + chamfer, -b], [a - chamfer, -b], [a, -b + chamfer], [a, b - chamfer], [a - chamfer, b], [-a + chamfer, b], [-a, b - chamfer]];
  const positions: number[] = [], uvs: number[] = [];
  let run = 0;
  for (let i = 0; i < spine.length - 1; i++) {
    const from = spine[i], to = spine[i + 1];
    if (!from || !to) continue;
    const next = run + Math.hypot(to.x - from.x, to.y - from.y);
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length] ?? p;
      const place = (s: typeof from, c: readonly [number, number]): Triple => [s.x + s.nx * c[0], s.y + s.ny * c[0], c[1]];
      for (const [s, c, u, v] of [[from, p, run, k], [from, q, run, k + 1], [to, q, next, k + 1], [from, p, run, k], [to, q, next, k + 1], [to, p, next, k]] as const) {
        positions.push(...place(s, c));
        uvs.push(u, v * HOOP.grain);
      }
    });
    run = next;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
