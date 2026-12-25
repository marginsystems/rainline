import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FLORA } from './flora.ts';
import { POT, potKit } from './flora-pot.ts';

const parts = potKit().get(`${POT.piece}-near`) ?? [], [pot] = parts, MOST_TRIANGLES = 300;

test('the pot is one small closed shell of clay with earth in it, drawn with the bark sheet that is loaded anyway', () => {
  assert.ok(pot && parts.length === 1 && pot.material === 'wood');
  assert.deepEqual(FLORA.species.pot.sheets, ['wood']);
  const { geometry } = pot, colours = geometry.getAttribute('color'), uvs = geometry.getAttribute('uv'), positions = geometry.getAttribute('position');
  assert.ok((geometry.getIndex()?.count ?? 0) / 3 < MOST_TRIANGLES);
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox && geometry.boundingBox.min.y === 0 && geometry.boundingBox.max.y > POT.soil, 'the rim stands above the earth');
  for (let i = 0; i < positions.count; i++) {
    const inside = Math.abs(positions.getY(i) - POT.soil) < 1e-6 && uvs.getX(i) < POT.clay.u - 0.01;
    assert.ok(inside ? colours.getX(i) < 0.2 : colours.getX(i) > 0.5, 'earth is dark, clay is not');
  }
});

test('every face of the pot looks the way its normals point, so none is missing from outside', () => {
  assert.ok(pot);
  const { geometry } = pot, index = geometry.getIndex(), positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, mean = new THREE.Vector3(), own = new THREE.Vector3();
  let faces = 0;
  for (let at = 0; at < (index?.count ?? 0); at += 3) {
    mean.set(0, 0, 0);
    corners.forEach((corner, i) => {
      const vertex = index?.getX(at + i) ?? 0;
      corner.fromBufferAttribute(positions, vertex);
      mean.add(own.fromBufferAttribute(normals, vertex));
      assert.ok(Math.abs(own.length() - 1) < 1e-3);
    });
    const [a, b, c] = corners, face = b.clone().sub(a).cross(c.clone().sub(a));
    if (face.length() < 1e-7) continue;
    assert.ok(face.dot(mean) > 0);
    faces++;
  }
  assert.ok(faces > POT.sides * 8);
});
