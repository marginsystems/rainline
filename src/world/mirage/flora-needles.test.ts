import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COAT_GLSL } from './flora-coat.ts';
import { LEVEL_GLSL } from './flora-levels.ts';
import { FLORA, LEAF_LIGHT, speciesNames } from './flora.ts';
import { needleEven, needleMean, NEEDLES, NEEDLE_GLSL } from './flora-needles.ts';

const WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.\]])/g;

test('the shader text holds no whole numbers, which a browser refuses beside a decimal', () => {
  for (const text of [NEEDLE_GLSL.cut, NEEDLE_GLSL.tone]) assert.deepEqual(text.match(WHOLE_NUMBER), null, text);
});

test('a far pine keeps its brightness, because the needles average out to nothing', () => {
  assert.equal(needleMean(NEEDLES.tone), 1);
  assert.ok(NEEDLES.calm[0] < NEEDLES.calm[1] && NEEDLES.calm[1] < Math.min(FLORA.species.umbrella.reach[2], FLORA.species.olive.reach[2]));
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
  assert.deepEqual(speciesNames().filter((name) => 'needles' in FLORA.species[name]).sort(), Object.keys(NEEDLES.crisp.even).sort(), 'each has the mean of its own picture');
  assert.ok(LEAF_LIGHT[umbrella.light].cap[1] > LEAF_LIGHT.green.cap[1] * 1.5);
  assert.ok(LEAF_LIGHT[umbrella.light].lift > LEAF_LIGHT.green.lift && LEAF_LIGHT.needle.lift < 1.8, 'the shaded side of a cushion is dark green, not black');
  const [red, green, blue] = umbrella.tint;
  assert.ok(green / red > 1.05 && green / red < 1.2 && blue > green * 0.95, 'a pine is a quiet green, never a lime');
});

test('an olive with a frayed edge has a darker tint of its own, so the olives of the night town keep theirs', () => {
  const { fine, tint } = FLORA.species.olive;
  assert.ok(fine.every((part, i) => part < (tint[i] ?? 0) * 0.9));
});

test('the edge of a card frays into needles, its middle stays closed, and far away it is cut in one smooth line', () => {
  const { blur, soft, cut, bunch } = NEEDLES.fray;
  assert.ok(blur > 0.5 && blur < 3 && soft > 0.3 && soft < 1, 'the blurred picture decides, the sharp one adds the needles');
  assert.ok(cut[0] > 0.1 && cut[1] < 0.95 && Math.abs(needleMean(cut) - 0.5) < 0.05, 'an opaque leaf is never holed, a clear one never drawn, and half stays half');
  assert.ok(bunch >= 0 && bunch < 0.5);
  assert.ok(NEEDLE_GLSL.held.includes('needleBare = diffuseColor.a') && NEEDLE_GLSL.cut.includes('mix(needleBare, needleSoft.a, '));
});

test('the frayed edge keeps the cut of its distance version, so a crown covers as much sky from near and from far', () => {
  assert.ok(LEVEL_GLSL.cut('tone').includes('vec4 cutting = ') && LEVEL_GLSL.cut('tone').includes('float cutBlur = '));
  assert.ok(NEEDLE_GLSL.cut.includes('/ (mix(cutting.x, cutting.y, cutBlur) * '));
});

test('neighbouring pines differ in density by their lot, and all are equally dense before the needles are too fine to see', () => {
  const [dense, airy] = NEEDLES.airy;
  assert.ok(dense > 0.85 && dense < 1 && airy > 1.15 && airy < 1.4);
  assert.ok(NEEDLE_GLSL.cut.includes('vCoat.w), needleHeld)') && COAT_GLSL.pars.includes('varying vec4 vCoat'));
});

test('the contrast between needles adds no light: it is measured against what the blurred picture holds at that size, and fades out', () => {
  const { gain, to, even } = NEEDLES.crisp, { x, y } = needleEven('umbrella').value, mean = (texels: number): number => x - y * texels;
  assert.deepEqual([needleEven('olive').value.toArray(), needleEven('agave').value.toArray()], [[...even.olive], [1, 0]]);
  for (const [texels, found] of [[4, 0.941], [5.31, 0.86], [5.99, 0.802], [6.5, 0.764], [7.23, 0.721]] as const) assert.ok(Math.abs(mean(texels) - found) < 0.015, `${texels} ${mean(texels)}`);
  assert.ok(gain > 1 && gain < 3 && Math.abs((to[0] + to[1]) / 2 - 1.1) < 0.05 && to[0] > 0.3);
  assert.ok(NEEDLE_GLSL.cut.includes('* needleHeld, ') && NEEDLE_GLSL.tone.includes('needleCrisp'));
});

test('needles stand in bunches with a light top and a dark gap below, as bright on the whole, and the bunches melt before they are finer than two pixels', () => {
  const { bunch } = NEEDLES;
  assert.equal(needleMean(bunch.shade), 1);
  assert.ok(bunch.metres > 0.3 && bunch.fine[0] < bunch.fine[1] && bunch.fine[1] < 1);
  assert.ok(bunch.above < bunch.metres);
  assert.ok(NEEDLE_GLSL.cut.includes('fwidth(vMirage)'));
});
