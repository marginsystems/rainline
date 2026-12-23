import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coatFragment } from './car-coat.ts';
import { CARBON, CLEAR, LENS, TAIL_LAMP, UNDERTRAY, WEAVE } from './car-rear.ts';

const { fragmentShader } = THREE.ShaderLib.physical;

test('every rear finish fits the physical shader under its own key', () => {
  const finishes = [CARBON, UNDERTRAY, LENS, CLEAR];
  for (const finish of finishes) assert.ok(coatFragment(fragmentShader, finish).includes(finish.surface), finish.key);
  assert.equal(new Set(finishes.map(({ key }) => key)).size, finishes.length);
});

test('the undertray keeps the weave but takes no red light from the lamps above it', () => {
  assert.equal(UNDERTRAY.surface, CARBON.surface);
  const spill = 'lampSpill(vRest,';
  assert.ok(coatFragment(fragmentShader, CARBON).includes(spill));
  assert.ok(!coatFragment(fragmentShader, UNDERTRAY).includes(spill));
});

test('the weave is gone before it is finer than a pixel', () => {
  assert.ok(WEAVE.fadeFrom < WEAVE.fadeTo && WEAVE.fadeTo < 1);
});

test('the threads stop tilting the light while their colour still shows, so a thin edge never sparkles in dots', () => {
  assert.ok(WEAVE.tiltFrom < WEAVE.tiltTo && WEAVE.tiltTo <= WEAVE.fadeFrom);
  assert.ok(CARBON.surface.includes(`smoothstep(${WEAVE.tiltFrom}, ${WEAVE.tiltTo}, weaveFar)`));
});

test('braking makes the lamps clearly brighter and the core always leads the lens', () => {
  assert.ok(TAIL_LAMP.core + TAIL_LAMP.coreBrake > TAIL_LAMP.core * 1.8);
  assert.ok(TAIL_LAMP.core > TAIL_LAMP.lens + TAIL_LAMP.lensBrake);
});
