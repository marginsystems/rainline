import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exchangeMomentum, obbOverlap, VEHICLES } from './vehicle-contact.ts';

test('an equal-speed head-on impact conserves momentum and dissipates most energy', () => {
  const a = { x: 0, z: 0, vx: 0, vz: 9 }, b = { x: 0, z: 4, vx: 0, vz: -9 };
  const { coupe, sedan } = VEHICLES;
  const hit = obbOverlap(a.x, a.z, 0, coupe.halfWidth, coupe.halfLength, b.x, b.z, Math.PI, sedan.halfWidth, sedan.halfLength);
  assert.ok(hit);
  const initialMomentum = a.vz * coupe.mass + b.vz * sedan.mass;
  assert.equal(exchangeMomentum(a, b, coupe.mass, sedan.mass, hit), 18);
  assert.ok(Math.abs(a.vz) < 2 && Math.abs(b.vz) < 2);
  assert.ok(Math.abs(a.vz * coupe.mass + b.vz * sedan.mass - initialMomentum) < 1e-8);
  assert.ok(b.z - a.z >= coupe.halfLength + sedan.halfLength - 1e-6);
});

test('a rear-end collision moves both vehicles forward at new speeds', () => {
  const a = { x: 0, z: 0, vx: 0, vz: 16 }, b = { x: 0, z: 4, vx: 0, vz: 8 };
  const hit = { nx: 0, nz: -1, overlap: 0.3 };
  assert.equal(exchangeMomentum(a, b, VEHICLES.coupe.mass, VEHICLES.sedan.mass, hit), 8);
  assert.ok(a.vz > 8 && a.vz < 16);
  assert.ok(b.vz > 8 && b.vz < 16);
  const before = [a.vz, b.vz];
  assert.equal(exchangeMomentum(a, b, VEHICLES.coupe.mass, VEHICLES.sedan.mass, { ...hit, overlap: 0 }), 0);
  assert.deepEqual([a.vz, b.vz], before);
});
