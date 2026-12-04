import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface RockDocument {
  readonly meshes: readonly { readonly primitives: readonly { readonly indices: number }[] }[];
  readonly accessors: readonly { readonly count: number }[];
}

test('the coastal rock set contains three lightweight indexed meshes', () => {
  const file = new URL('../../../public/models/coast-rocks.glb', import.meta.url);
  const buffer = readFileSync(file);
  assert.equal(buffer.subarray(0, 4).toString(), 'glTF');
  const jsonStart = 20;
  const model = JSON.parse(buffer.subarray(jsonStart, jsonStart + buffer.readUInt32LE(12)).toString()) as RockDocument;
  assert.equal(model.meshes.length, 3);
  for (const mesh of model.meshes) {
    assert.equal(mesh.primitives.length, 1);
    const primitive = mesh.primitives[0];
    assert.ok(primitive);
    const indices = model.accessors[primitive.indices]?.count ?? 0;
    assert.ok(indices > 0 && indices % 3 === 0 && indices / 3 <= 540);
  }
});
