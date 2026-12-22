import * as THREE from 'three';

export type Triple = readonly [number, number, number];
export type Quad = readonly [number, number, number, number];

export interface Skin {
  readonly tag?: Quad;
  readonly colour?: Triple;
  readonly cell?: readonly [number, number];
}

export interface Block extends Skin {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: Triple;
}

const TIE = 0.001;
const WHITE: Triple = [1, 1, 1];
const PLAIN: Quad = [0, 0, 0, 0];

export const cellsAcross = (metres: number, cell: number): number => Math.max(1, Math.round(metres / cell - TIE));

export class Solid {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly tags: number[] = [];
  readonly colours: number[] = [];

  get count(): number {
    return this.positions.length / 3;
  }

  face(corners: readonly Triple[], uvs: readonly (readonly [number, number])[], skin: Skin = {}): void {
    const [a, b, c] = corners;
    if (!a || !b || !c) return;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
    for (let k = 1; k < corners.length - 1; k++) for (const i of [0, k, k + 1]) {
      const corner = corners[i] ?? a, uv = uvs[i] ?? [0, 0];
      this.positions.push(...corner);
      this.normals.push(nx / length, ny / length, nz / length);
      this.uvs.push(...uv);
      this.tags.push(...(skin.tag ?? PLAIN));
      this.colours.push(...(skin.colour ?? WHITE));
    }
  }

  prism(outline: readonly (readonly [number, number])[], low: number, high: number, skin: Skin = {}, cap = true): void {
    let run = 0;
    outline.forEach((from, i) => {
      const to = outline[(i + 1) % outline.length] ?? from, wide = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const columns = skin.cell ? cellsAcross(wide, skin.cell[0]) : 1, rows = skin.cell ? cellsAcross(high - low, skin.cell[1]) : 1;
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const left = column / columns, right = (column + 1) / columns, floor = (high - low) * row / rows, ceiling = (high - low) * (row + 1) / rows;
        const at = (share: number, y: number): Triple => [from[0] + (to[0] - from[0]) * share, low + y, from[1] + (to[1] - from[1]) * share];
        this.face([at(left, floor), at(left, ceiling), at(right, ceiling), at(right, floor)], [[run + wide * left, floor], [run + wide * left, ceiling], [run + wide * right, ceiling], [run + wide * right, floor]], skin);
      }
      run += wide;
    });
    if (!cap) return;
    if (skin.cell && outline.length === 4) {
      this.sheet(outline, high, skin, skin.cell);
      return;
    }
    this.face(outline.map(([x, z]): Triple => [x, high, z]).reverse(), outline.map(([x, z]): [number, number] => [x, z]).reverse(), skin);
  }

  private sheet(outline: readonly (readonly [number, number])[], y: number, skin: Skin, cell: readonly [number, number]): void {
    const [a, b, , d] = outline;
    if (!a || !b || !d) return;
    const wide = Math.hypot(b[0] - a[0], b[1] - a[1]), deep = Math.hypot(d[0] - a[0], d[1] - a[1]), columns = cellsAcross(wide, cell[0]), rows = cellsAcross(deep, cell[0]);
    const at = (u: number, v: number): readonly [number, number] => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v];
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const corners = [at(column / columns, (row + 1) / rows), at((column + 1) / columns, (row + 1) / rows), at((column + 1) / columns, row / rows), at(column / columns, row / rows)];
      this.face(corners.map(([x, z]): Triple => [x, y, z]), corners, skin);
    }
  }

  box(block: Block): void {
    const [w, h, d] = block.size, outline = footprint(block.x, block.z, block.yaw, w, d);
    this.prism(outline, block.y - h / 2, block.y + h / 2, block);
    this.face(outline.map(([x, z]): Triple => [x, block.y - h / 2, z]), outline.map(([x, z]): [number, number] => [x, z]), block);
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('aTag', new THREE.Float32BufferAttribute(this.tags, 4));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    return geometry;
  }
}

export function footprint(x: number, z: number, yaw: number, width: number, depth: number, corner = 0): [number, number][] {
  const cos = Math.cos(yaw), sin = Math.sin(yaw), a = width / 2, b = depth / 2;
  const points: (readonly [number, number])[] = corner <= 0 ? [[-a, -b], [a, -b], [a, b], [-a, b]]
    : [[-a + corner, -b], [a - corner, -b], [a, -b + corner], [a, b - corner], [a - corner, b], [-a + corner, b], [-a, b - corner], [-a, -b + corner]];
  return points.map(([across, along]): [number, number] => [x + across * cos + along * sin, z - across * sin + along * cos]);
}
