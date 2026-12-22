import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coatFragment } from './car-coat.ts';
import { CARBON, CLEAR, LENS, PLATE, plateDressing, TAIL_LAMP, WEAVE } from './car-rear.ts';

const { fragmentShader } = THREE.ShaderLib.physical;

test('every rear finish fits the physical shader under its own key', () => {
  const finishes = [CARBON, LENS, CLEAR, plateDressing(new THREE.Texture())];
  for (const finish of finishes) assert.ok(coatFragment(fragmentShader, finish).includes(finish.surface), finish.key);
  assert.equal(new Set(finishes.map(({ key }) => key)).size, finishes.length);
});

test('the weave is gone before it is finer than a pixel', () => {
  assert.ok(WEAVE.fadeFrom < WEAVE.fadeTo && WEAVE.fadeTo < 1);
});

test('braking makes the lamps clearly brighter and the core always leads the lens', () => {
  assert.ok(TAIL_LAMP.core + TAIL_LAMP.coreBrake > TAIL_LAMP.core * 1.8);
  assert.ok(TAIL_LAMP.core > TAIL_LAMP.lens + TAIL_LAMP.lensBrake);
});

test('the plate keeps the shape of its picture', () => {
  assert.ok(Math.abs(PLATE.size[0] / PLATE.size[1] - PLATE.pixels[0] / PLATE.pixels[1]) < 0.02);
});
