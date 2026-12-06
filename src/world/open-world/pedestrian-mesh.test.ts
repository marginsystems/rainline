import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPedestrianGeometry, PERSON, PERSON_BONE } from './pedestrian-mesh.ts';

test('the two pedestrian meshes stay inside their budgets and carry valid skin weights', () => {
  const near = buildPedestrianGeometry(true);
  const far = buildPedestrianGeometry(false);
  try {
    const nearTriangles = (near.index?.count ?? 0) / 3;
    const farTriangles = (far.index?.count ?? 0) / 3;
    assert.ok(nearTriangles > farTriangles * 3);
    assert.ok(nearTriangles <= PERSON.triangles.near);
    assert.ok(farTriangles > 0 && farTriangles <= PERSON.triangles.far);
    const maximum = Math.max(...Object.values(PERSON_BONE));
    for (const geometry of [near, far]) {
      const positions = geometry.getAttribute('position'), bones = geometry.getAttribute('aBone');
      const normals = geometry.getAttribute('normal'), cloth = geometry.getAttribute('aCloth');
      assert.equal(bones.count, positions.count);
      assert.equal(cloth.count, positions.count);
      assert.ok(Array.from(normals.array).every(Number.isFinite));
      for (let i = 0; i < bones.count; i++) {
        assert.ok(bones.getX(i) >= 0 && bones.getX(i) <= maximum);
        assert.ok(bones.getY(i) >= 0 && bones.getY(i) <= maximum);
        assert.ok(bones.getZ(i) >= 0 && bones.getZ(i) <= 1);
      }
    }
  } finally {
    near.dispose();
    far.dispose();
  }
});
