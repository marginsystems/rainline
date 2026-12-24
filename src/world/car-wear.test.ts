import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CHASE_VIEW, metresPerPixel, NATIVE_HEIGHT_PIXELS } from '../render/pixel-footprint.ts';
import { BARE, coatFragment } from './car-coat.ts';
import { LIVERIES } from './car-livery.ts';
import { markAspect } from './car-marks.ts';
import { CAR_LOOK } from './car-model.ts';
import { createPaintShop } from './car-paint.ts';
import { CARBON, PLASTIC } from './car-rear.ts';
import { stradaPaint } from './car-seams.ts';
import { deeper, WEAR, worn } from './car-wear.ts';

const { fragmentShader } = THREE.ShaderLib.physical, { dust, film, grounded } = WEAR;
const WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.])/, WHEELS = { front: 1.325, rear: -1.325, radius: 0.36 } as const;

test('dust and rain fit every finish they lie on, bring no name twice and leave the finish below as it was', () => {
  const wet = { value: 0 };
  for (const base of [stradaPaint(createPaintShop(null).dressing), PLASTIC, BARE]) {
    const dressing = worn(base, wet, 0.5), source = coatFragment(fragmentShader, dressing), names = [...source.matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name]) => name);
    assert.ok(dressing.surface.startsWith(base.surface) && source.includes(dressing.surface), base.key);
    assert.ok(source.indexOf('material.clearcoat *= 1.0 - wearDust') > source.indexOf('#include <lights_physical_fragment>'), base.key);
    assert.equal(new Set(names).size, names.length, base.key);
    assert.equal(dressing.uniforms['uCarWet'], wet);
    for (const name of Object.keys(dressing.uniforms)) assert.ok(names.includes(name), name);
    assert.notEqual(dressing.key, worn(base, wet).key);
  }
});

test('no whole number slips into the shader, where it would turn the car black', () => {
  const { declare, surface, settled = '' } = worn(BARE, { value: 0 });
  assert.doesNotMatch(`${declare}${surface}${settled}${deeper(BARE, 1).surface}`, WHOLE_NUMBER);
  assert.match('step(2, x)', WHOLE_NUMBER);
});

test('dust lies low and behind the wheels, and thin enough that the car looks used and not dirty', () => {
  const { low, thrown, back, most } = dust, { paint, blacks } = CAR_LOOK.dusty;
  assert.ok(most * paint < 0.6 && low.height[1] <= 0.6 && back.height[1] < 0.9);
  assert.ok(most * blacks * Math.max(...dust.colour) < Math.min(...CAR_LOOK.blacks.Bumper.colour), 'the dust gives back less light than the black bumper below it');
  assert.ok(thrown.front[0] < WHEELS.front - WHEELS.radius && thrown.rear[0] < WHEELS.rear - WHEELS.radius);
});

test('dust keeps off the lettering, which hangs low enough to catch it', () => {
  const wet = { value: 0 }, clean = '* (1.0 - markClear);';
  assert.ok(LIVERIES.faultline.marks.some(({ mark, centre, width }) => centre[1] - width * markAspect(mark) / 2 < dust.low.height[1]));
  assert.ok(worn(stradaPaint(createPaintShop(null).dressing), wet).surface.includes(clean));
  assert.ok(!worn(PLASTIC, wet).surface.includes(clean));
});

test('whatever is fine is gone before it is smaller than a pixel', () => {
  const { patch, speck } = dust, { bead, run, wave } = film, nearest = metresPerPixel(CHASE_VIEW.nearMetres, CHASE_VIEW.widestFovDegrees, NATIVE_HEIGHT_PIXELS);
  assert.ok(patch.fade[1] <= Math.min(...patch.pitch) / patch.finer);
  assert.ok(speck.fade[1] < 1 && wave.fade[1] < Math.min(...wave.pitch) / 2);
  assert.ok(bead.pixels[0] > 1 && bead.pixels[1] > bead.pixels[0] && bead.size[1] < 0.5 && bead.share < 0.6);
  assert.ok(run.fade[1] < run.half * 2 && run.fade[0] < nearest);
});

test('a drop never flashes: the smaller it is on the screen, the wider it spreads the light of a lamp', () => {
  const { declare, settled = '' } = worn(BARE, { value: 0 });
  assert.match(declare, /wearLens = drop \* min\(2\.0 \/ wide, 1\.0\);/);
  assert.match(declare, /wearLens = max\(wearLens, drop \* min\(pixel \/ [\d.]+, 1\.0\)\);/);
  assert.ok(settled.includes(`material.clearcoatRoughness = max(material.clearcoatRoughness, wearLens * uCarWet * ${film.lens});`));
  assert.ok(film.lens > CAR_LOOK.lacquer.rough * 2);
});

test('the car darkens towards the road and never above its waist', () => {
  assert.ok(grounded.least > 0.4 && grounded.least < 1 && grounded.from < grounded.to && grounded.to < 0.8);
});

test('a deeper finish only darkens its colour', () => {
  const wing = deeper(CARBON, 0.5);
  assert.equal(wing.surface, `${CARBON.surface}\ndiffuseColor.rgb *= 0.5;`);
  assert.notEqual(wing.key, CARBON.key);
  assert.equal(wing.uniforms, CARBON.uniforms);
});
