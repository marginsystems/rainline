import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { BRIDGE, bridgePlace, planBridge } from './bridge-plan.ts';
import { buildGussets, chordAxis, GUSSETS, gussetGeometry, planGussets } from './bridge-gussets.ts';

const SAME_WAY = { flat: 0.99, rim: 0.5 } as const;
const track = buildTrack(MIRAGE_COAST), plates = planGussets(), geometry = gussetGeometry(plates), { truss } = BRIDGE;

test('every joint of the truss is held by a plate on both faces, large where the falling members meet', () => {
  const joints = new Set(plates.map(({ node, side, low }) => `${node} ${side} ${low}`));
  assert.equal(plates.length, joints.size * 2);
  for (const { node, low, large } of plates) assert.equal(large, low ? node % 2 === 1 : node % 2 === 0);
  for (const end of [BRIDGE.trussFrom, BRIDGE.trussTo]) assert.ok(plates.some(({ station }) => Math.abs(station - end) < 1e-6));
});

test('the plates lie flat against the chords and never rise above them', () => {
  const spots = geometry.getAttribute('position'), face = truss.chord[0] / 2;
  for (let i = 0; i < spots.count; i++) {
    const out = Math.abs(Math.abs(spots.getX(i)) - truss.lateral);
    assert.ok(out > face && out < face + 0.05);
    assert.ok(spots.getY(i) < chordAxis(spots.getZ(i), false) + truss.chord[1] / 2 && spots.getY(i) > chordAxis(spots.getZ(i), true) - truss.chord[1] / 2);
  }
});

test('every side of a plate faces outward', () => {
  const spots = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), order = geometry.getIndex();
  assert.ok(order);
  for (let i = 0; i < order.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(spots, order.getX(i + k)));
    assert.ok(a && b && c);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3().fromBufferAttribute(normals, order.getX(i))) > 0, `triangle ${i / 3}`);
  }
});

test('a plate takes the stored light of the chord it covers, from a side that faces the same way', () => {
  const place = bridgePlace(track), chords = new THREE.Mesh(planBridge(track).under.geometry(place)), { mesh, borrow } = buildGussets(chords, new THREE.MeshStandardMaterial(), place);
  assert.equal(mesh.name, GUSSETS.name);
  assert.equal(borrow(), false, 'there is nothing to take before the light arrives');
  const facing = chords.geometry.getAttribute('normal'), values = new Uint8Array(facing.count * 4), seen = (i: number, from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number[] => [from.getX(i), from.getY(i), from.getZ(i)].map((way) => Math.round((way + 1) * 100));
  for (let i = 0; i < facing.count; i++) values.set([...seen(i, facing), 255], i * 4);
  for (const name of GUSSETS.channels) chords.geometry.setAttribute(name, new THREE.BufferAttribute(values.slice(), 4, true));
  assert.equal(borrow(), true);
  const taken = mesh.geometry.getAttribute(GUSSETS.channels[1]).array, ways = mesh.geometry.getAttribute('normal'), before = geometry.getAttribute('normal');
  for (let i = 0; i < ways.count; i++) {
    const same = [ways.getX(i), ways.getY(i), ways.getZ(i)].reduce((sum, way, k) => sum + way * ((taken[i * 4 + k] ?? 0) / 100 - 1), 0);
    assert.ok(same > (Math.abs(before.getX(i)) > 0.5 ? SAME_WAY.flat : SAME_WAY.rim), `corner ${i}: ${same}`);
  }
});
