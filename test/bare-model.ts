import { readFileSync } from 'node:fs';
import type * as THREE from 'three';
import { readModel } from '../src/render/models.ts';
import { closeModel, openModel } from '../tools/parcels.ts';

const KEPT = ['name', 'extensions'];

export async function bareModel(path: string): Promise<THREE.Object3D> {
  const { head, body } = openModel(readFileSync(path)), materials = (head.materials ?? []).map((material): object => Object.fromEntries(Object.entries(material).filter(([key]) => KEPT.includes(key))));
  const { scene } = await readModel(new Uint8Array(closeModel({ head: { ...head, textures: [], images: [], materials }, body })).buffer, '');
  return scene;
}
