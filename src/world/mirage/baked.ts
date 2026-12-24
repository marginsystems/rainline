import * as THREE from 'three';
import { fetchParcel } from '../../render/parcel.ts';
import type { MirageUniforms } from './finish.ts';

export const BAKED = {
  file: 'mirage/light.bin',
  mark: 0x4d494c32,
  signature: { at: 8, values: 8 },
  header: 72,
  channels: 8,
  easeSeconds: 0.6,
} as const;

export interface LightTaker {
  readonly key: string;
  readonly faces?: readonly (readonly [number, number, number])[];
}

export interface LightGiver {
  readonly candela: number;
  readonly colour: readonly [number, number, number];
  readonly down?: boolean;
}

export interface LightBorrower {
  readonly of: THREE.Mesh;
  readonly from: readonly number[];
  readonly share: readonly number[];
}

export interface LitMesh {
  readonly mesh: THREE.Mesh;
  readonly taker: LightTaker;
  readonly slots: number;
}

export const SIDE_FACES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;
export const WALL_FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0]] as const;
export const TOP_FACES = [[0.5, 0.8, 0], [-0.5, 0.8, 0], [0, 0.8, 0.5], [0, 0.8, -0.5]] as const;

const takers = new WeakMap<THREE.Object3D, LightTaker>(), givers = new WeakMap<THREE.Object3D, LightGiver>(), borrowers = new WeakMap<THREE.Object3D, LightBorrower>();
const LIGHTS = ['aBakeDay', 'aBakeNight'] as const;

export function takesLight<T extends THREE.Mesh>(mesh: T, taker: LightTaker): T {
  takers.set(mesh, taker);
  return mesh;
}

export function borrowsLight<T extends THREE.Mesh>(mesh: T, borrower: LightBorrower): T {
  borrowers.set(mesh, borrower);
  return mesh;
}

export function givesLight(mesh: THREE.Mesh, giver: LightGiver): void {
  givers.set(mesh, giver);
}

export function giverOf(mesh: THREE.Object3D): LightGiver | undefined {
  return givers.get(mesh);
}

export function slotsOf(mesh: THREE.Mesh): number {
  return mesh instanceof THREE.InstancedMesh ? mesh.count : mesh.geometry.getAttribute('position').count;
}

export function collectLit(root: THREE.Object3D): LitMesh[] {
  const found: LitMesh[] = [];
  root.traverse((object) => {
    const taker = takers.get(object);
    if (taker && object instanceof THREE.Mesh) found.push({ mesh: object, taker, slots: slotsOf(object) });
  });
  return found;
}

function lightAttribute(mesh: THREE.Mesh, slots: number): THREE.BufferAttribute {
  const values = new Uint8Array(slots * 4).fill(255);
  return mesh instanceof THREE.InstancedMesh ? new THREE.InstancedBufferAttribute(values, 4, true) : new THREE.BufferAttribute(values, 4, true);
}

export function prepareLight(lit: readonly LitMesh[]): void {
  for (const { mesh, slots } of lit) for (const name of LIGHTS) mesh.geometry.setAttribute(name, lightAttribute(mesh, slots));
}

export function lendLight(root: THREE.Object3D): void {
  root.traverse((object) => {
    const borrower = borrowers.get(object);
    if (!borrower || !(object instanceof THREE.Mesh)) return;
    const { of, from, share } = borrower, geometry: THREE.BufferGeometry = object.geometry;
    for (const name of LIGHTS) {
      if (!geometry.hasAttribute(name)) geometry.setAttribute(name, lightAttribute(object, from.length));
      const lent = of.geometry.getAttribute(name), kept = geometry.getAttribute(name);
      from.forEach((at, i) => {
        const bright = share[i] ?? 1;
        kept.setXYZW(i, lent.getX(at) * bright, lent.getY(at) * bright, lent.getZ(at) * bright, lent.getW(at));
      });
      kept.needsUpdate = true;
    }
  });
}

export function spreadLight(lit: readonly LitMesh[], buffer: ArrayBuffer): boolean {
  const total = lit.reduce((sum, { slots }) => sum + slots, 0), view = new DataView(buffer);
  if (buffer.byteLength !== BAKED.header + total * BAKED.channels || view.getUint32(0) !== BAKED.mark || view.getUint32(4) !== total) return false;
  const source = new Uint8Array(buffer, BAKED.header);
  let at = 0;
  for (const { mesh, slots } of lit) {
    for (const name of LIGHTS) {
      const attribute = mesh.geometry.getAttribute(name);
      attribute.array.set(source.subarray(at, at + slots * 4));
      attribute.needsUpdate = true;
      at += slots * 4;
    }
  }
  return true;
}

export function signatureOf(lists: readonly (readonly number[])[]): number[] {
  return lists.map((list) => list.reduce((sum, value, i) => sum + value * (1 + (i % 251) / 251), 0));
}

export function readSignature(buffer: ArrayBuffer): number[] {
  const view = new DataView(buffer);
  return Array.from({ length: BAKED.signature.values }, (_, i) => view.getFloat64(BAKED.signature.at + i * 8));
}

export interface BakedLight {
  update(seconds: number): void;
}

export function loadLight(root: THREE.Object3D, shared: MirageUniforms): BakedLight {
  const lit = collectLit(root);
  let readyAt = Infinity;
  prepareLight(lit);
  lendLight(root);
  void fetchParcel(BAKED.file).then((bytes) => {
    if (!spreadLight(lit, bytes)) throw new Error(`${BAKED.file} does not match the course`);
    lendLight(root);
    readyAt = 0;
  }).catch(console.error);
  return {
    update(seconds) {
      if (readyAt === Infinity) return;
      if (readyAt === 0) readyAt = seconds;
      shared.uBaked.value = Math.min(1, (seconds - readyAt) / BAKED.easeSeconds);
    },
  };
}
