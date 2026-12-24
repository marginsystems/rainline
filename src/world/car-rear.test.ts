import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BARE, coatFragment } from './car-coat.ts';
import { CARBON, CLEAR, LENS, PLASTIC, PLASTIC_BY_DAY, ROAD_LIGHT, roadLit, TAIL_LAMP, UNDERTRAY, WEAVE } from './car-rear.ts';

const { fragmentShader } = THREE.ShaderLib.physical;

test('every rear finish fits the physical shader under its own key', () => {
  const finishes = [CARBON, UNDERTRAY, LENS, CLEAR, PLASTIC];
  for (const finish of finishes) assert.ok(coatFragment(fragmentShader, finish).includes(finish.surface), finish.key);
  assert.equal(new Set(finishes.map(({ key }) => key)).size, finishes.length);
});

test('the bumper is darker in the sun than its lamplit plastic at night, so it never turns to grey foam', () => {
  assert.ok(PLASTIC_BY_DAY > 0.4 && PLASTIC_BY_DAY < 0.8);
  assert.equal(PLASTIC.surface, `diffuseColor.rgb *= mix(${PLASTIC_BY_DAY}, 1.0, uCarNight);`);
});

test('the road lights the black parts low on the car, most of all the bumper, and leaves the paint and the glass alone', () => {
  for (const [name, share] of Object.entries(ROAD_LIGHT)) assert.ok(share > 0 && share <= (ROAD_LIGHT['Bumper'] ?? 0) && roadLit(name, CLEAR).surface.includes('coatBounce = '), name);
  assert.ok(roadLit('Bumper', CLEAR, 0.5).surface.includes('coatBounce = 4.0 * '), 'a lighter black needs a smaller part of it');
  for (const name of ['Paint', 'Glass', 'Rim']) assert.equal(roadLit(name, BARE), BARE);
  assert.ok(!roadLit('Tyre', BARE).surface.includes('vRest.y') && roadLit('Bumper', BARE).surface.includes('vRest.y'));
});

test('the undertray keeps the weave but takes no red light from the lamps above it', () => {
  assert.equal(UNDERTRAY.surface, CARBON.surface);
  const spill = 'lampSpill(vRest,';
  assert.ok(coatFragment(fragmentShader, CARBON).includes(spill));
  assert.ok(!coatFragment(fragmentShader, UNDERTRAY).includes(spill));
});

test('the threads tilt the light in the car\'s own space, so the weave shines the same whichever way the car points', () => {
  for (const finish of [CARBON, UNDERTRAY]) {
    const source = coatFragment(fragmentShader, finish);
    assert.match(finish.surface, /normal = normalize\(normal \+ normalMatrix \* \(weaveOver/);
    assert.ok(!finish.surface.includes('viewMatrix') && source.split('uniform mat3 normalMatrix;').length === 2, finish.key);
  }
});

test('the weave is gone before it is finer than a pixel', () => {
  assert.ok(WEAVE.fadeFrom < WEAVE.fadeTo && WEAVE.fadeTo < 1);
});

test('the threads stop tilting the light while their colour still shows, so a thin edge never sparkles in dots', () => {
  assert.ok(WEAVE.tiltFrom < WEAVE.tiltTo && WEAVE.tiltTo <= WEAVE.fadeFrom);
  assert.ok(CARBON.surface.includes(`smoothstep(${WEAVE.tiltFrom}, ${WEAVE.tiltTo}, weaveFar)`));
  assert.ok(WEAVE.day > 0.2 && WEAVE.day < 0.6 && CARBON.surface.includes(`* mix(${WEAVE.day}, 1.0, uCarNight);`), 'in soft daylight the threads hardly differ, so a lip one pixel high is a line and not a row of dots');
});

test('braking makes the lamps clearly brighter and the core always leads the lens', () => {
  assert.ok(TAIL_LAMP.core + TAIL_LAMP.coreBrake > TAIL_LAMP.core * 1.8);
  assert.ok(TAIL_LAMP.core > TAIL_LAMP.lens + TAIL_LAMP.lensBrake);
  assert.ok(TAIL_LAMP.night > TAIL_LAMP.day);
});
