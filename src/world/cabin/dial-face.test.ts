import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPES } from '../../hud/icons.ts';
import { DIAL_FACE, DIAL_FACES, dialTicks, GLYPHS, glyphSheet, needleAngle } from './dial-face.ts';

test('a needle rests at one end and stops at the other', () => {
  assert.equal(needleAngle(0, 9), DIAL_FACE.sweep[0]);
  assert.equal(needleAngle(9, 9), DIAL_FACE.sweep[1]);
  assert.equal(needleAngle(40, 9), DIAL_FACE.sweep[1]);
  assert.ok(Math.abs(needleAngle(4.5, 9)) < 1e-9);
});

test('the rev counter has a number at every thousand and a red end', () => {
  const ticks = dialTicks(DIAL_FACES.main);
  assert.deepEqual(ticks.filter(({ main }) => main).map(({ name }) => name), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.ok(ticks.filter(({ hot }) => hot).every(({ value }) => value >= DIAL_FACES.main.red - 1e-6));
  assert.ok(ticks.some(({ hot }) => hot));
  ticks.forEach(({ angle }, i) => assert.ok(i === 0 || angle > (ticks[i - 1]?.angle ?? 0)));
});

test('the small gauges name both ends', () => {
  for (const face of [DIAL_FACES.boost, DIAL_FACES.heat]) {
    const named = dialTicks(face).filter(({ name }) => name);
    assert.equal(named[0]?.value, 0);
    assert.equal(named.at(-1)?.value, face.most);
  }
});

test('ten digits, the two craft signs and the labels share one sheet', () => {
  const { width, height, digitShare, cellShare, labelShare } = glyphSheet();
  assert.equal(width, GLYPHS.cell[0] * 12);
  assert.ok(height > 0 && digitShare > 0.6 && digitShare < 0.8);
  assert.ok(Math.abs(cellShare * width - GLYPHS.cell[0]) < 1e-9 && labelShare * GLYPHS.labels.length <= 1);
});

test('the craft signs are drawn from paths alone and stay inside their cell', () => {
  for (const sign of GLYPHS.signs) assert.ok(SHAPES[sign].length > 0 && SHAPES[sign].every(({ tag, attrs }) => tag === 'path' && attrs['d']), sign);
  assert.ok(GLYPHS.sign.wide < 1 && GLYPHS.cell[0] * GLYPHS.sign.wide <= GLYPHS.cell[1]);
});
