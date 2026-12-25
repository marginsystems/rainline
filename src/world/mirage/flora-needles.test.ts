import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLORA, LEAF_LIGHT } from './flora.ts';
import { needleMean, NEEDLES, NEEDLE_GLSL } from './flora-needles.ts';

const WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.\]])/g;

test('the shader text holds no whole numbers, which a browser refuses beside a decimal', () => {
  for (const text of [NEEDLE_GLSL.cut, NEEDLE_GLSL.tone]) assert.deepEqual(text.match(WHOLE_NUMBER), null, text);
});

test('a far pine keeps its size and its brightness, because the needles average out to nothing', () => {
  assert.equal(needleMean(NEEDLES.edge), 1);
  assert.equal(needleMean(NEEDLES.tone), 1);
  assert.ok(NEEDLES.calm[0] < NEEDLES.calm[1] && NEEDLES.calm[1] < FLORA.species.umbrella.reach[2]);
});

test('the needles stick to the leaf and never to the screen or the clock', () => {
  assert.ok(NEEDLE_GLSL.cut.includes('floor(vMapUv / needleWide)'));
  assert.doesNotMatch(NEEDLE_GLSL.cut + NEEDLE_GLSL.tone, /uTime|gl_FragCoord|instanceMatrix/);
});

test('a needle is wider than two pixels, so it does not sparkle', () => {
  assert.ok(NEEDLES.pixels > 2);
});

test('umbrella pines carry needles, and the sun lifts their cushions out of the shade', () => {
  const { umbrella } = FLORA.species;
  assert.equal(umbrella.needles, true);
  assert.ok(LEAF_LIGHT[umbrella.light].cap[1] > LEAF_LIGHT.green.cap[1] * 1.5);
  assert.ok(LEAF_LIGHT[umbrella.light].lift > LEAF_LIGHT.green.lift && LEAF_LIGHT.needle.lift < 1.8, 'the shaded side of a cushion is dark green, not black');
  assert.ok(Math.max(...umbrella.tint) / Math.min(...umbrella.tint) < 1.12, 'a pine is a quiet green, never a lime');
});

test('at its rim a crown breaks up into needles, in the middle it stays closed, and far away nothing is thinned', () => {
  const { edge, rim } = NEEDLES;
  assert.ok(needleMean(rim.edge) < needleMean(edge) && needleMean(rim.edge) > 0.5, 'loose, not bald');
  assert.ok(rim.from > 0.4 && rim.from < rim.to && rim.to <= 1);
  assert.ok(NEEDLE_GLSL.cut.includes('* needleHeld;') && NEEDLE_GLSL.cut.includes('abs(dot(normalize(vNormal), normalize(vViewPosition)))'));
});

test('needles stand in bunches with a light top and a dark gap below, as bright on the whole, and the bunches melt before they are finer than two pixels', () => {
  const { bunch } = NEEDLES;
  assert.equal(needleMean(bunch.shade), 1);
  assert.ok(bunch.metres > 0.3 && bunch.fine[0] < bunch.fine[1] && bunch.fine[1] < 1);
  assert.ok(bunch.hole[0] < 1 && bunch.hole[1] > 1 && bunch.above < bunch.metres);
  assert.ok(NEEDLE_GLSL.cut.includes('fwidth(vMirage)'));
});
