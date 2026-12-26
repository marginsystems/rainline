import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { flownHigh, flownOut, SPRAY_FRAGMENT_GLSL, SPRAY_SHEET, SPRAY_VERTEX_GLSL, sprayMoment, spraySheet, sprayWindow } from './drawbridge-spray-sheet.ts';

const builder = readFileSync('blender/drawbridge_spray.py', 'utf8');
const written = (name: string): number => Number(new RegExp(`^${name} = ([\\d.]+)$`, 'm').exec(builder)?.[1]);

test('the game reads the picture with the numbers it was computed with', () => {
  const { gravity, drag, columns, frames, first, curve, margin, below, starts, hangs, cover, light, bursts } = SPRAY_SHEET;
  assert.deepEqual(['GRAVITY', 'DRAG', 'COLUMNS', 'FRAMES', 'FIRST', 'CURVE', 'MARGIN', 'BELOW', 'STARTS', 'HANGS', 'LIGHT'].map(written), [gravity, drag, columns, frames, first, curve, margin, below, starts, hangs, light]);
  assert.ok(builder.includes(`COVER = (${cover.from}, ${cover.to})`));
  const thrown = [...builder.matchAll(/Burst\(seed=\d+, drops=[\d_]+, last=([\d.]+), fast=([\d.]+), wide=([\d.]+), deep=[\d.]+, foot=\(([\d.]+),/g)].map(([, ...numbers]) => numbers.map(Number));
  assert.deepEqual(thrown, bursts.map(({ lasts, fast, wide, foot }) => [lasts, fast, wide, foot]));
});

test('every frame has a place on the sheet and shows the water from just below its surface to the highest drop', () => {
  for (const burst of SPRAY_SHEET.bursts) {
    let last = 0;
    for (let frame = 0; frame < SPRAY_SHEET.frames; frame++) {
      const now = sprayMoment(burst, frame), { reach, tall, fall, low } = sprayWindow(burst, now);
      assert.ok(now > last && now <= burst.lasts + 1e-9);
      assert.ok(low * tall - fall <= 1e-9 && tall - fall >= flownHigh(burst.fast, now) && reach >= burst.foot + burst.wide * flownOut(now) - 1e-9);
      assert.ok(low < 0.95 && tall - fall > 0);
      last = now;
    }
  }
});

test('the picture is asked for once and hides the water until it is there', () => {
  const asked: { url: string; tone: number }[] = [], texture = spraySheet((_, url, tone) => { asked.push({ url, tone }); });
  assert.deepEqual(asked, [{ url: SPRAY_SHEET.file, tone: SPRAY_SHEET.empty }]);
  assert.ok((SPRAY_SHEET.empty & 255) / 255 <= SPRAY_SHEET.cover.from && !texture.flipY);
});

test('its shader parts divide by nothing that can be zero and write every number as a decimal', () => {
  for (const text of [SPRAY_VERTEX_GLSL, SPRAY_FRAGMENT_GLSL.replaceAll('textureSize(tSpray, 0)', '')]) {
    assert.doesNotMatch(text, /pow\((?!max\()/);
    assert.doesNotMatch(text, /sqrt\((?!max\()/);
    assert.doesNotMatch(text, /NaN|undefined|e-\d/);
    assert.doesNotMatch(text, /[ (,*+/-]\d+(?![\d.]|\w)/);
  }
});
