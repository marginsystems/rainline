import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { openModel } from './parcels.ts';
import { blankLike, mended, mendModel, MEND } from './traffic-normals.ts';

const dents = (geometry: THREE.BufferGeometry): number => {
  const place = geometry.getAttribute('position'), way = geometry.getAttribute('normal'), index = geometry.index?.array ?? [], [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, normal = new THREE.Vector3(), own = new THREE.Vector3();
  let wrong = 0, whole = 0;
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t] ?? 0, index[t + 1] ?? 0, index[t + 2] ?? 0];
    [a, b, c].forEach((corner, k) => { corner.fromBufferAttribute(place, corners[k] ?? 0); });
    normal.crossVectors(b.sub(a), c.sub(a));
    const area = normal.length();
    whole += area;
    if (corners.some((at) => Math.abs(own.fromBufferAttribute(way, at).dot(normal)) < area * 0.96)) wrong += area;
  }
  return wrong / whole;
};

function painted(file: Uint8Array): THREE.BufferGeometry[] {
  const { head, body } = openModel(file), view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const rows = (at: number | undefined, wide: number): number[] => {
    const accessor = head.accessors[at ?? -1], held = head.bufferViews[accessor?.bufferView ?? -1], each = accessor?.componentType === 5123 ? 2 : 4, from = (held?.byteOffset ?? 0) + (accessor?.byteOffset ?? 0), step = held?.byteStride ?? each * wide;
    return Array.from({ length: (accessor?.count ?? 0) * wide }, (_, i) => {
      const place = from + Math.floor(i / wide) * step + i % wide * each;
      return accessor?.componentType === 5126 ? view.getFloat32(place, true) : each === 4 ? view.getUint32(place, true) : view.getUint16(place, true);
    });
  };
  return head.meshes.flatMap(({ primitives }) => primitives).filter((primitive) => {
    const material = 'material' in primitive ? head.materials?.[Number(primitive.material)] : undefined;
    return material !== undefined && 'name' in material && ['Body', 'Paint'].includes(String(material.name));
  }).map(({ attributes, indices }) => new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(rows(attributes.POSITION, 3), 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute(rows(attributes.NORMAL, 3), 3))
    .setIndex(rows(indices, 1)));
}

test('a box gets sharp edges and a shallow fold stays smooth', () => {
  const box = new THREE.BoxGeometry(1, 1, 1), flat = { points: box.getAttribute('position').array, normals: new Float32Array(72).map((_, i) => (box.getAttribute('position').array[i] ?? 0) * 1.1), index: box.index?.array ?? [] };
  const { normals, from } = mended(flat, MEND.crease);
  assert.equal(from.length, 24);
  for (let i = 0; i < normals.length; i += 3) assert.ok(Math.abs(Math.max(...[0, 1, 2].map((k) => Math.abs(normals[i + k] ?? 0))) - 1) < 1e-6);
  const fold = mended({ points: [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 2, -0.2, 0, 2, -0.2, 1], normals: Array.from({ length: 6 }, () => [0, 1, 0]).flat(), index: [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5] }, MEND.crease);
  assert.equal(fold.from.length, 6);
});

test('a big flat panel keeps its flat reflection beside a small bevel', () => {
  const { normals, from } = mended({ points: [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1.01, -0.004, 0, 1.01, -0.004, 1], normals: Array.from({ length: 6 }, () => [0, 1, 0]).flat(), index: [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5] }, MEND.crease), edge = from.indexOf(2);
  assert.ok((normals[edge * 3 + 1] ?? 0) > 0.9999);
});

test('every attribute keeps its kind of number', () => {
  for (const rows of [new Float32Array(2), new Uint8Array(2), new Uint16Array(2), new Uint32Array(2)]) assert.equal(blankLike(rows, 5).constructor, rows.constructor);
});

test('the van, the truck and the bus are shipped with mended normals', () => {
  for (const name of ['van', 'truck', 'bus']) {
    const file = readFileSync(`public/models/traffic/${name}.glb`), parts = painted(file);
    assert.ok(parts.length > 0, name);
    for (const part of parts) assert.ok(dents(part) < 0.08, `${name} ${dents(part)}`);
    assert.ok(Math.abs(mendModel(file).length - file.length) < file.length * 0.02, `${name} changes when it is mended again`);
  }
});
