import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';

export interface MemberShape {
  readonly wide: number | readonly [number, number];
  readonly deep: number | readonly [number, number];
  readonly up?: Triple;
  readonly metres?: number;
  readonly caps?: boolean;
  readonly skins?: readonly [number, number, number];
}

const BARE = [SKIN.plain, SKIN.plain, SKIN.plain] as const;

const pair = (value: number | readonly [number, number]): readonly [number, number] => (typeof value === 'number' ? [value, value] : value);

const SPECK = 1e-6;

function facingOf([first, ...others]: readonly THREE.Vector3[]): THREE.Vector3 | null {
  if (!first) return null;
  const turns = others.slice(1).map((point, k) => (others[k] ?? point).clone().sub(first).cross(point.clone().sub(first)));
  return turns.find((turn) => turn.length() > SPECK)?.normalize() ?? null;
}

export class Steelwork {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly plates: number[] = [];
  private readonly members: number[] = [];

  get corners(): number {
    return this.positions.length / 3;
  }

  private quad(corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], normals: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], plates: readonly (readonly [number, number, number])[], long = 0, skin: number = SKIN.plain): void {
    for (const i of [0, 1, 2, 0, 2, 3] as const) {
      const [across = 0, along = 0, wide = 0] = plates[i] ?? [];
      this.positions.push(corners[i].x, corners[i].y, corners[i].z);
      this.normals.push(normals[i].x, normals[i].y, normals[i].z);
      this.uvs.push(across, along);
      this.plates.push(across, along, wide);
      this.members.push(long, skin);
    }
  }

  member(from: Triple, to: Triple, shape: MemberShape): void {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), run = b.clone().sub(a), long = run.length();
    if (long <= 0) return;
    const along = run.clone().divideScalar(long), guide = new THREE.Vector3(...(shape.up ?? [0, 0, 1]));
    const across = guide.clone().cross(along).normalize(), out = along.clone().cross(across).normalize();
    const [wideA, wideB] = pair(shape.wide), [deepA, deepB] = pair(shape.deep), [side, top, bottom] = shape.skins ?? BARE, steps = Math.max(1, Math.round(long / (shape.metres ?? long)));
    const at = (share: number, x: number, y: number): THREE.Vector3 => a.clone().addScaledVector(run, share).addScaledVector(across, x * (wideA + (wideB - wideA) * share) / 2).addScaledVector(out, y * (deepA + (deepB - deepA) * share) / 2);
    const faces = [[[1, -1], [1, 1], across, deepA, side], [[-1, 1], [-1, -1], across.clone().negate(), deepA, side], [[1, 1], [-1, 1], out, wideA, top], [[-1, -1], [1, -1], out.clone().negate(), wideA, bottom]] as const;
    for (const [left, right, normal, wide, skin] of faces) for (let step = 0; step < steps; step++) {
      const low = step / steps, high = (step + 1) / steps;
      this.quad([at(low, left[0], left[1]), at(low, right[0], right[1]), at(high, right[0], right[1]), at(high, left[0], left[1])], [normal, normal, normal, normal], [[0, low * long, wide], [wide, low * long, wide], [wide, high * long, wide], [0, high * long, wide]], long, skin);
    }
    if (shape.caps === false) return;
    for (const [share, side] of [[0, -1], [1, 1]] as const) {
      const normal = along.clone().multiplyScalar(side), wide = share === 0 ? wideA : wideB, deep = share === 0 ? deepA : deepB;
      this.quad([at(share, -side, -1), at(share, side, -1), at(share, side, 1), at(share, -side, 1)], [normal, normal, normal, normal], [[0, 0, wide], [wide, 0, wide], [wide, deep, wide], [0, deep, wide]]);
    }
  }

  plate(outline: readonly Triple[], thick: Triple): void {
    const rim = outline.map((point) => new THREE.Vector3(...point)), push = new THREE.Vector3(...thick), facing = facingOf(rim);
    if (!facing) return;
    const side = Math.sign(facing.dot(push)) || 1;
    for (const [offset, way] of [[1, side], [-1, -side]] as const) {
      const normal = facing.clone().multiplyScalar(way), placed = rim.map((point) => point.clone().addScaledVector(push, offset / 2));
      for (let k = 1; k < placed.length - 1; k++) {
        const a = placed[0], b = placed[way > 0 ? k : k + 1], c = placed[way > 0 ? k + 1 : k];
        if (!a || !b || !c) continue;
        for (const corner of [a, b, c]) {
          this.positions.push(corner.x, corner.y, corner.z);
          this.normals.push(normal.x, normal.y, normal.z);
          this.uvs.push(corner.x, corner.y);
          this.plates.push(corner.x, corner.y, -1);
          this.members.push(0, SKIN.grid);
        }
      }
    }
    rim.forEach((point, k) => {
      const next = rim[(k + 1) % rim.length] ?? point, edge = next.clone().sub(point);
      if (edge.length() < SPECK) return;
      const normal = edge.clone().cross(push).normalize().multiplyScalar(side), half = push.clone().multiplyScalar(0.5);
      const corners = side > 0 ? [point.clone().sub(half), next.clone().sub(half), next.clone().add(half), point.clone().add(half)] : [point.clone().add(half), next.clone().add(half), next.clone().sub(half), point.clone().sub(half)];
      const [a, b, c, d] = corners;
      if (a && b && c && d) this.quad(side > 0 ? [a, b, c, d] : [d, c, b, a], [normal, normal, normal, normal], [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
    });
  }

  tube(points: readonly Triple[], radius: number, sides: number): void {
    const spine = points.map((point) => new THREE.Vector3(...point));
    const frames = spine.map((point, i) => {
      const along = (spine[i + 1] ?? point).clone().sub(spine[i - 1] ?? point).normalize(), across = new THREE.Vector3(1, 0, 0), out = along.clone().cross(across).normalize();
      return { point, across, out };
    });
    let run = 0;
    for (let i = 0; i < frames.length - 1; i++) {
      const a = frames[i], b = frames[i + 1];
      if (!a || !b) continue;
      const next = run + a.point.distanceTo(b.point);
      const normal = (frame: typeof a, k: number): THREE.Vector3 => frame.across.clone().multiplyScalar(Math.cos(k / sides * Math.PI * 2)).addScaledVector(frame.out, Math.sin(k / sides * Math.PI * 2));
      for (let k = 0; k < sides; k++) {
        const normals = [normal(a, k), normal(b, k), normal(b, k + 1), normal(a, k + 1)] as const, [p, q, r, s] = normals;
        this.quad([a.point.clone().addScaledVector(p, radius), b.point.clone().addScaledVector(q, radius), b.point.clone().addScaledVector(r, radius), a.point.clone().addScaledVector(s, radius)], [p, q, r, s], [[k * 0.2, run, 0], [k * 0.2, next, 0], [k * 0.2 + 0.2, next, 0], [k * 0.2 + 0.2, run, 0]]);
      }
      run = next;
    }
  }

  geometry(place: THREE.Matrix4, weld = true): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('aPlate', new THREE.Float32BufferAttribute(this.plates, 3));
    geometry.setAttribute('aMember', new THREE.Float32BufferAttribute(this.members, 2));
    geometry.applyMatrix4(place);
    return weld ? mergeVertices(geometry) : geometry;
  }
}
