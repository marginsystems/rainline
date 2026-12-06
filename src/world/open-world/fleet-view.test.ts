import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { decodeFleetFlags, FLEET_LOOK, lightbarPhase, showFilledBatches } from './fleet-view.ts';

const sample = (offset: number): number[] => Array.from({ length: 1000 }, (_, k) => lightbarPhase(k / 1000, offset));

test('lightbar flashes red then blue each cycle', () => {
  const values = sample(0);
  const half = values.length / 2;
  assert.ok(values.slice(0, half).some((v) => v > 0));
  assert.ok(values.slice(0, half).every((v) => v >= 0));
  assert.ok(values.slice(half).some((v) => v < 0));
  assert.ok(values.slice(half).every((v) => v <= 0));
});

test('lightbar fires the configured pulse count with gaps', () => {
  const values = sample(0).slice(0, 500);
  let pulses = 0;
  for (let k = 0; k < values.length; k++) if ((values[k] ?? 0) > 0 && (values[k - 1] ?? 0) === 0) pulses++;
  assert.equal(pulses, FLEET_LOOK.flashCount);
});

test('lightbar offset desynchronises cars and negative seconds stay valid', () => {
  assert.notDeepEqual(sample(0), sample(FLEET_LOOK.flashOffsetStep));
  assert.ok(Math.abs(lightbarPhase(-3.02, 0)) <= 1);
});

test('fleet flag decoder unpacks brake and boost bits cleanly', () => {
  assert.deepEqual(decodeFleetFlags(0), { braking: false, boosting: false });
  assert.deepEqual(decodeFleetFlags(1), { braking: true, boosting: false });
  assert.deepEqual(decodeFleetFlags(2), { braking: false, boosting: true });
  assert.deepEqual(decodeFleetFlags(3), { braking: true, boosting: true });
  assert.deepEqual(decodeFleetFlags(Number.NaN), { braking: false, boosting: false });
  assert.deepEqual(decodeFleetFlags(Number.POSITIVE_INFINITY), { braking: false, boosting: false });
});

test('empty fleet batches are hidden so the renderer skips them, and shown again once they hold cars', () => {
  const batch = (count: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    mesh.count = count;
    return mesh;
  };
  const empty = batch(0), full = batch(3);
  showFilledBatches([empty, full]);
  assert.equal(empty.visible, false);
  assert.equal(full.visible, true);
  empty.count = 1;
  full.count = 0;
  showFilledBatches([empty, full]);
  assert.equal(empty.visible, true);
  assert.equal(full.visible, false);
});
