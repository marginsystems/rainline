import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothstep } from '../../../sim/math.ts';
import { FACADE } from './facade.ts';
import { FACADE_LIGHT } from './facade-light.ts';
import { beltEvery, heldGlow, plantFrom, RHYTHM, TOWER_GLSL, TOWER_KIND, TOWER_PLAN, TOWER_SKIN } from './facade-rhythm.ts';
import { STYLES } from './facade-styles.ts';

const SEEDS = Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200);

test('towers differ in the storeys between their belts and in the height of their plant floors', () => {
  const belts = new Set(SEEDS.map(beltEvery)), plants = new Set(SEEDS.map(plantFrom)), { belt, plant } = RHYTHM;
  assert.ok(belts.size === belt.every[1] && Math.min(...belts) === belt.every[0]);
  assert.ok(plants.size === plant.among && Math.min(...plants) === plant.from);
  assert.ok(belt.high[1] < STYLES.curtain.storey * (STYLES.curtain.sill + RHYTHM.sill[1]), 'a belt ends under the window above it');
});

test('a sill that moves up or down still leaves a window', () => {
  for (const { sill, head, office } of Object.values(STYLES)) if (office) for (const lift of RHYTHM.sill) assert.ok(sill + lift > 0 && head - sill - lift > 0.3);
  for (const name of ['stone', 'deco', 'homes', 'grid', 'brick'] as const) for (const narrow of RHYTHM.jamb) assert.ok(STYLES[name].jamb + narrow > 0.05 && 1 - (STYLES[name].jamb + narrow) * 2 > 0.25, name);
  assert.match(TOWER_KIND, /tower = beside < 0\.5 && !shop && !lobby && style != 6, glazed/, 'a gable and a house by the road keep their own measures');
  assert.match(TOWER_PLAN, /narrow = glazed \? 0\.0 :/, 'panes of a glass wall stay edge to edge');
});

test('lit rooms gather in places without making the whole tower brighter', () => {
  const { share, over } = RHYTHM.heap, steps = 1000;
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += share[0] + (share[1] - share[0]) * smoothstep(...over, (i + 0.5) / steps);
  assert.ok(Math.abs(sum / steps - 1) < 0.01, String(sum / steps));
  assert.ok(share[1] > share[0] * 8);
});

test('a tower gets darker and emptier towards its top, in its walls and its glass, while a room that is lit up there still stands out', () => {
  const { thin, sinks } = RHYTHM, { rise, left } = FACADE_LIGHT.tower;
  for (const [low, high] of [thin.share, thin.mirror]) assert.ok(low > 1 && high < low * 0.62);
  assert.ok(thin.level[1] < thin.level[0] * 0.85, 'fewer rooms are lit up there, but a lit one still stands out against the dark wall');
  assert.ok(rise[0] < 20 && rise[1] > 100 && left[0] < left[1] && left[1] < left[2] && left[2] < 0.7, 'the top is a cool dark blue');
  assert.ok(sinks.away[0] > 100 && sinks.away[1] > sinks.away[0] * 3 && sinks.lamps > sinks.wall * 1.4 && sinks.lamps < 2 && sinks.wall > 0.5);
});

test('a bright room is held back as a whole, so the things in it keep their contrast', () => {
  const { held, home } = FACADE, strength = home.gain;
  assert.ok(heldGlow(0.5, strength, held.far) > heldGlow(0.1, strength, held.far) * 3.5);
  assert.ok(heldGlow(0.6, strength, held.far) < 0.65 && heldGlow(3, strength, held.far) < 1 / RHYTHM.hold.peak);
});

test('no whole number slips into the text of the towers, and every fine pattern melts before it is finer than a pixel', () => {
  for (const text of [TOWER_GLSL, TOWER_KIND, TOWER_PLAN, TOWER_SKIN]) assert.deepEqual(text.replace(/int\([^;]*;/g, '').match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
  for (const [from, until] of [RHYTHM.plant.melts, RHYTHM.belt.melts, RHYTHM.flight.melts]) assert.ok(from < until);
  assert.ok(RHYTHM.plant.melts[1] <= 0.5, 'a slat is gone when two pixels cover it');
});
