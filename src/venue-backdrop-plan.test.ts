import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backdropKeyFor, compileWhileShown, prewarmBackdropOrder, usesCarVehicle, usesCoastReflections } from './venue-backdrop-plan.ts';

test('coast highway and beaver run share the same cached coast backdrop', () => {
  assert.equal(backdropKeyFor('world'), 'world');
  assert.equal(backdropKeyFor('coast'), 'coast');
  assert.equal(backdropKeyFor('beaver'), 'coast');
  assert.equal(backdropKeyFor('city'), 'city');
  assert.equal(backdropKeyFor('mirage'), 'mirage');
});

test('all car venues share the persistent car and only night circuit drops coast fallback reflections', () => {
  assert.equal(usesCarVehicle('world'), true);
  assert.equal(usesCarVehicle('coast'), true);
  assert.equal(usesCarVehicle('city'), true);
  assert.equal(usesCarVehicle('beaver'), false);
  assert.equal(usesCoastReflections('world'), true);
  assert.equal(usesCoastReflections('coast'), true);
  assert.equal(usesCoastReflections('city'), false);
  assert.equal(usesCarVehicle('mirage'), true);
  assert.equal(usesCoastReflections('mirage'), false);
});

test('prewarmBackdropOrder queues only the other unique backdrops', () => {
  assert.deepEqual(prewarmBackdropOrder('world'), ['coast', 'city', 'mirage']);
  assert.deepEqual(prewarmBackdropOrder('coast'), ['city', 'world', 'mirage']);
  assert.deepEqual(prewarmBackdropOrder('beaver'), ['city', 'world', 'mirage']);
  assert.deepEqual(prewarmBackdropOrder('city'), ['coast', 'world', 'mirage']);
  assert.deepEqual(prewarmBackdropOrder('mirage'), ['coast', 'city', 'world']);
});

test('compileWhileShown compiles every part visible and then restores each part as it was', () => {
  const parts = [{ visible: false }, { visible: true }, { visible: false }];
  const seen: boolean[][] = [];
  compileWhileShown(parts, () => { seen.push(parts.map((part) => part.visible)); });
  assert.deepEqual(seen, [[true, true, true], [true, true, true], [true, true, true]]);
  assert.deepEqual(parts.map((part) => part.visible), [false, true, false]);
});
