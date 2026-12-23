import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { areaShare, GAUGE_FACE, GAUGE_SHEET } from './gauge-sheet.ts';

const areas = { DialMain: GAUGE_SHEET.main, DialLeft: GAUGE_SHEET.boost, DialRight: GAUGE_SHEET.heat, Screen: GAUGE_SHEET.screen } as const;

test('the faces lie where the model looks for them', () => {
  const looks = readFileSync('blender/cockpit_looks.py', 'utf8'), line = looks.split('\n').find((text) => text.startsWith('GAUGES ='));
  assert.ok(line);
  for (const [name, area] of Object.entries(areas)) {
    const numbers: string = new RegExp(`'${name}': \\(([^)]*)\\)`).exec(line)?.[1] ?? '';
    assert.deepEqual(numbers.split(',').map(Number), [...areaShare(area)], name);
  }
});

test('no face covers another one and all fit on the sheet', () => {
  const list = Object.values(areas), [wide, tall] = GAUGE_SHEET.size;
  list.forEach(([x, y, w, h], i) => {
    assert.ok(x >= 0 && y >= 0 && x + w <= wide && y + h <= tall);
    for (const [ox, oy, ow, oh] of list.slice(i + 1)) assert.ok(x + w <= ox || ox + ow <= x || y + h <= oy || oy + oh <= y);
  });
});

test('the shader reads the sheet once and never with a missing number', () => {
  assert.equal(GAUGE_FACE.split('textureGrad(').length, 2);
  assert.doesNotMatch(GAUGE_FACE, /NaN|undefined/);
});
