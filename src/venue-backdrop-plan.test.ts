import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backdropKeyFor, prewarmBackdropOrder, usesCarVehicle, usesCoastReflections } from './venue-backdrop-plan.ts';

test('coast highway and beaver run share the same cached coast backdrop', () => {
  assert.equal(backdropKeyFor('world'), 'world');
  assert.equal(backdropKeyFor('coast'), 'coast');
  assert.equal(backdropKeyFor('beaver'), 'coast');
  assert.equal(backdropKeyFor('city'), 'city');
});

test('all car venues share the persistent car and only night circuit drops coast fallback reflections', () => {
  assert.equal(usesCarVehicle('world'), true);
  assert.equal(usesCarVehicle('coast'), true);
  assert.equal(usesCarVehicle('city'), true);
  assert.equal(usesCarVehicle('beaver'), false);
  assert.equal(usesCoastReflections('world'), true);
  assert.equal(usesCoastReflections('coast'), true);
  assert.equal(usesCoastReflections('city'), false);
});

test('prewarmBackdropOrder queues only the other unique backdrops', () => {
  assert.deepEqual(prewarmBackdropOrder('world'), ['coast', 'city']);
  assert.deepEqual(prewarmBackdropOrder('coast'), ['city', 'world']);
  assert.deepEqual(prewarmBackdropOrder('beaver'), ['city', 'world']);
  assert.deepEqual(prewarmBackdropOrder('city'), ['coast', 'world']);
});
