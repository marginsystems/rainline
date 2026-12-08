import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { TreeSpot } from '../trees.ts';
import { STREET_TREES } from './town-trees.ts';

export const TREE_CONTACT = {
  url: 'textures/tree-contact.png',
  reach: 1.4,
  assetRadius: 0.7,
  grid: 6,
  lift: 0.04,
  opacity: 0.78,
} as const;

export interface TreeContact {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly ground: (x: number, z: number) => number;
}

export function crownRadius(spot: TreeSpot): number {
  const spread = STREET_TREES.crownSpread[Number(spot.kind === 'broadleaf-compact')] ?? 1;
  return Math.min(spot.size * STREET_TREES.sizeToHeight * spread * TREE_CONTACT.assetRadius, spot.canopyRadius ?? STREET_TREES.maxCanopyRadius);
}

export function treeContactGeometry(contacts: readonly TreeContact[]): THREE.BufferGeometry {
  const steps = TREE_CONTACT.grid;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  contacts.forEach((contact, index) => {
    const half = contact.radius * TREE_CONTACT.reach;
    const base = index * (steps + 1) * (steps + 1);
    for (let row = 0; row <= steps; row++) {
      for (let column = 0; column <= steps; column++) {
        const u = column / steps, v = row / steps;
        const x = contact.x + (u * 2 - 1) * half, z = contact.z + (v * 2 - 1) * half;
        positions.push(x, contact.ground(x, z) + TREE_CONTACT.lift, z);
        uvs.push(u, 1 - v);
      }
    }
    for (let row = 0; row < steps; row++) {
      for (let column = 0; column < steps; column++) {
        const a = base + row * (steps + 1) + column, b = a + 1, c = a + steps + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildTreeContacts(contacts: readonly TreeContact[]): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(TREE_CONTACT.url), transparent: true, opacity: TREE_CONTACT.opacity,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(treeContactGeometry(contacts), material);
  mesh.name = 'Malibu tree contact shadows';
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}
