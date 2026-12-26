import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { deckClock } from './deck-skin.ts';
import { goneShare, HEAVE, settledAt } from './heave.ts';
import type { LandmarkView } from './landmarks.ts';
import { raiseWave, solidly } from './wave-rise.ts';

const seen = (station: number, split: number): LandmarkView => ({ station, night: 1, route: { split } }) as unknown as LandmarkView;

test('a wave shows its sections from its trigger to its end and runs ahead of the leading car', () => {
  const wave = HEAVE.waves.deck, stations = [1260, 1300], clock = deckClock(), part = (z: number): THREE.BufferGeometry => new THREE.BoxGeometry().translate(0, 0, z);
  const rise = raiseWave({
    shared: BAKE_WORLD.shared, clock, wave, stations, specs: stations.map((at) => ({ pivot: [0, 0, at], across: [1, 0, 0], drop: 8, lock: settledAt(wave, at) })),
    layers: [{ name: 'slab', material: new THREE.MeshBasicMaterial(), parts: stations.map(part), dress: solidly }],
    followers: [{ share: 0.5, layers: [{ name: 'ram', material: new THREE.MeshBasicMaterial(), parts: stations.map(part) }] }],
    lamps: [{ at: [0, 1, 1260], colour: [1, 1, 1], metres: 1, lock: settledAt(wave, 1260) }],
  });
  const shown = (): string[] => {
    const names: string[] = [];
    rise.group.traverse((mesh) => { if (mesh instanceof THREE.Mesh && mesh.visible) names.push(mesh.name); });
    return names;
  };
  rise.update(seen(wave.trigger - 1, 0));
  assert.deepEqual(shown(), []);
  rise.update(seen(wave.trigger - 1, 60));
  assert.deepEqual(new Set(shown()), new Set(['slab', 'ram']));
  rise.update(seen(settledAt(wave, 1300) + 1, 0));
  assert.deepEqual(shown(), ['slab', 'ram']);
  assert.equal(rise.overlays?.length, 1);
  assert.ok(rise.group.children.every(({ position }) => position.y === 0));
  rise.update(seen(wave.until - 0.5, 0));
  assert.ok(goneShare(wave, wave.until - 0.5) > 0.99);
  assert.deepEqual(rise.group.children.map(({ position }) => position.y < 1 - HEAVE.goes.drop), [true, true, false]);
  rise.update(seen(wave.until, 0));
  assert.deepEqual(shown(), []);
});
