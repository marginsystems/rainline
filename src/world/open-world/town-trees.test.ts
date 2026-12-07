import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildTownTrees } from './town-trees.ts';

interface TreeFile {
  readonly accessors: readonly { readonly count: number }[];
  readonly materials: readonly { readonly alphaMode?: string }[];
  readonly meshes: readonly { readonly name: string; readonly primitives: readonly { readonly indices: number; readonly material: number }[] }[];
}

test('Malibu keeps both authored tree canopies in the street tree triangle budget', () => {
  const directory = new URL('../../../public/models/', import.meta.url);
  for (const name of ['small', 'island']) {
    const file = readFileSync(new URL(`malibu-${name}-tree.glb`, directory));
    const header = 20;
    const data: TreeFile = JSON.parse(file.toString('utf8', header, header + file.readUInt32LE(12)));
    const triangles = (name: string) => {
      const mesh = data.meshes.find((item) => item.name === name);
      assert.ok(mesh, name);
      return mesh.primitives.reduce((total, primitive) => {
        const accessor = data.accessors[primitive.indices];
        assert.ok(accessor);
        if (name.startsWith('Crown')) assert.equal(data.materials[primitive.material]?.alphaMode, 'MASK');
        return total + accessor.count / 3;
      }, 0);
    };
    const wood = triangles('Bark') + triangles('Branches');
    const near = wood + triangles('CrownNear');
    const far = wood + triangles('CrownFar');
    assert.ok(far < near && near < 900, `${name}: ${near} near and ${far} far`);
    assert.ok(file.length < 300_000, name);
  }
});

test('near and distant Malibu canopies both cast masked shadows through the LOD transition', () => {
  const geometry = new THREE.PlaneGeometry();
  const leaf = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  const part = { geometry, material: leaf };
  const tree = { radius: 1, parts: { Bark: part, Branches: part, CrownNear: part, CrownFar: part } };
  const spots = [4, 40, 89].map((x) => ({ x, y: 0, z: 0, size: 1 }));
  const town = buildTownTrees(spots, [tree, tree]);
  town.update(0, 0, 80, 1);
  for (const name of ['CrownNear', 'CrownFar']) {
    const batch = town.group.getObjectByName(`Malibu tree 0 ${name}`);
    assert.ok(batch instanceof THREE.InstancedMesh && batch.count > 0);
    assert.ok(batch.castShadow);
    assert.ok(batch.customDepthMaterial instanceof THREE.MeshDepthMaterial);
    assert.equal(batch.customDepthMaterial.map, leaf.map);
    assert.ok(batch.customDepthMaterial.alphaTest > 0);
  }
});
