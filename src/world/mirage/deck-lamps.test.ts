import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildDeckLamps, DECK_LAMPS } from './deck-lamps.ts';
import { deckClock } from './deck-skin.ts';

test('a lamp rides on its section while that moves and is back in its place afterwards', () => {
  const { points, carry } = buildDeckLamps([{ at: [1, 2, 3], colour: [1, 1, 1], metres: 1, lock: 1200, section: 0 }, { at: [4, 5, 6], colour: [1, 1, 1], metres: 1, lock: 1200 }], deckClock()), places = points.geometry.getAttribute('position'), version = (): number => (places instanceof THREE.BufferAttribute ? places.version : Number.NaN);
  carry(() => false);
  assert.equal(version(), 0);
  carry((section, spot) => { spot.y -= 5 + section; return true; });
  assert.deepEqual([...places.array], [1, -3, 3, 4, 5, 6]);
  carry(() => false);
  assert.deepEqual([...places.array], [1, 2, 3, 4, 5, 6]);
  assert.equal(version(), 2);
  carry(() => false);
  assert.equal(version(), 2);
});

test('the lamps wait dark until their wave runs and know when their section locks', () => {
  const clock = deckClock(), { points, update } = buildDeckLamps([{ at: [1, 2, 3], colour: [1, 0.7, 0.4], metres: 1.2, lock: 1200 }, { at: [4, 5, 6], colour: [1, 0.4, 0.1], metres: 1, lock: 1210, beat: 0.5, beam: 2.5 }], clock);
  update(1, 0, DECK_LAMPS.tall);
  assert.equal(points.visible, false);
  clock.uStation.value = 1150;
  update(1, 3, 1080);
  assert.equal(points.visible, true);
  assert.deepEqual([...points.geometry.getAttribute('aGlow').array].map((value) => Number(value.toFixed(3))), [1.2, 1200, -1, 1, 1, 1210, 0.5, 2.5]);
  const { material } = points;
  assert.ok(material instanceof THREE.ShaderMaterial);
  assert.deepEqual(['uNight', 'uSeconds', 'uTall'].map((name) => material.uniforms[name]?.value), [1, 3, 1080]);
  assert.equal(material.uniforms.uStation, clock.uStation);
});
