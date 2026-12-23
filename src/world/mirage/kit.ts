import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { openPack } from './pack.ts';

export interface KitPiece {
  readonly name: string;
  readonly material: string;
  readonly low: readonly number[];
  readonly high: readonly number[];
  readonly uvLow: readonly number[];
  readonly uvHigh: readonly number[];
  readonly toned: boolean;
}

export interface KitNote {
  readonly pieces: readonly KitPiece[];
}

export interface KitMesh {
  readonly material: string;
  readonly geometry: THREE.BufferGeometry;
}

export type Kit = ReadonlyMap<string, readonly KitMesh[]>;

export async function loadKit(url: string): Promise<Kit> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Missing ${url}`);
  await MeshoptDecoder.ready;
  const pack = openPack<KitNote>(await response.arrayBuffer(), MeshoptDecoder), kit = new Map<string, KitMesh[]>();
  pack.note.pieces.forEach((piece, i) => {
    const packed = pack.part(`${i}p`), count = packed.length / 4, positions = new Float32Array(count * 3), flat = pack.part(`${i}t`), uvs = new Float32Array(count * 2), way = pack.part(`${i}n`), normals = new Int8Array(count * 3);
    const spread = (value: number, low: number, high: number): number => low + value / 65535 * (high - low);
    for (let v = 0; v < count; v++) {
      for (let k = 0; k < 3; k++) {
        positions[v * 3 + k] = spread(packed[v * 4 + k] ?? 0, piece.low[k] ?? 0, piece.high[k] ?? 0);
        normals[v * 3 + k] = way[v * 4 + k] ?? 0;
      }
      for (let k = 0; k < 2; k++) uvs[v * 2 + k] = spread(flat[v * 2 + k] ?? 0, piece.uvLow[k] ?? 0, piece.uvHigh[k] ?? 0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    if (piece.toned) geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(pack.part(`${i}c`)), 4, true));
    const index = pack.part(`${i}i`);
    geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    geometry.computeBoundingSphere();
    kit.set(piece.name, [...kit.get(piece.name) ?? [], { material: piece.material, geometry }]);
  });
  return kit;
}
