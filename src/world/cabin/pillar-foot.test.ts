import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { CABIN } from '../../camera/cabin-view.ts';
import { readModel } from '../../render/models.ts';
import { COCKPIT, meshesByLook } from '../cockpit.ts';
import { lengthenPillars, PILLAR_FOOT } from './pillar-foot.ts';

const SEEN = { beside: 0.01, nearer: 0.35, clear: 0.01 };

test('from the seat both pillars of the windscreen run down behind the dashboard instead of ending in the air', async () => {
  const { scene } = await readModel(new Uint8Array(readFileSync(`public/${COCKPIT.url}`)).buffer, ''), trim = meshesByLook(scene).get('Trim')?.find((mesh) => mesh.parent?.name === 'Cabin');
  assert.ok(trim);
  const places = trim.geometry.getAttribute('position'), read = (): THREE.Vector3[] => Array.from({ length: places.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(places, i));
  const before = read(), moved = lengthenPillars(places), after = read(), stands = after.map((spot, i) => spot.equals(before[i] ?? spot));
  assert.equal(stands.filter((still) => !still).length, moved);
  const [x, y, z] = CABIN.eye, [seatX, seatY, seatZ] = CABIN.seat, eye = new THREE.Vector3(seatX - x, y - seatY, seatZ - z);
  const sight = after.map((spot) => {
    const way = spot.clone().sub(eye);
    return { aside: Math.atan2(way.x, -way.z), up: Math.atan2(way.y, Math.hypot(way.x, way.z)), far: way.length() };
  });
  const feet = [true, false].map((left) => sight.filter((_, i) => !stands[i] && (after[i]?.x ?? 0) < PILLAR_FOOT.middle === left));
  assert.ok(moved > 0 && feet.every(({ length }) => length === moved / 2));
  for (const foot of feet) {
    const from = Math.min(...foot.map(({ aside }) => aside)) - SEEN.beside, to = Math.max(...foot.map(({ aside }) => aside)) + SEEN.beside, near = Math.min(...foot.map(({ far }) => far)) - SEEN.nearer;
    const dash = sight.filter(({ aside, up, far }, i) => stands[i] && aside > from && aside < to && up < 0 && far < near).map(({ up }) => up), top = Math.max(...foot.map(({ up }) => up));
    assert.ok(dash.length > 0 && top < Math.max(...dash) - SEEN.clear, `the foot at ${top} shows above the dashboard at ${Math.max(...dash)}`);
  }
});
