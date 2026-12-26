import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { DRAWBRIDGE, createDrawWatch, drawLit, drawPose, type DrawPose } from './draw-plan.ts';

const { wave, rises, deep, stands, falls, rebound, lamps } = DRAWBRIDGE, METRES = SKY.leaps - 1331;
const at = (lead: number): DrawPose => drawPose(lead, { up: 0, open: 0 });

test('the leaf comes out of the sea while nobody looks that way, stands over the bay and only then falls', () => {
  assert.equal(at(wave.trigger).up, -deep);
  assert.ok(deep > METRES * Math.sin(stands) + 10);
  assert.deepEqual([at(rises).up, at(rises).open, at(falls[0]).open], [-0, stands, stands]);
  assert.ok(rises < lamps.from && lamps.from + lamps.metres < falls[0] && falls[0] - rises > 100);
  for (let lead: number = wave.trigger; lead < rises; lead++) assert.ok(at(lead + 1).up >= at(lead).up && at(lead + 1).up - at(lead).up < 2);
});

test('it falls faster and faster, lands before the first car is on it and springs back only a hand', () => {
  const tips = Array.from({ length: falls[1] - falls[0] + 1 }, (_, i) => METRES * Math.sin(at(falls[0] + i).open)), steps = tips.slice(1).map((tip, i) => (tips[i] ?? 0) - tip);
  assert.ok(steps.every((step) => step > 0 && step < 1.2) && (steps.at(-1) ?? 0) > (steps[4] ?? 9) * 8);
  assert.ok(at(falls[1]).open < 1e-9);
  const springs = Array.from({ length: 200 }, (_, i) => METRES * at(falls[1] + (rebound.until - falls[1]) * i / 199).open);
  assert.ok(Math.max(...springs) > 0.08 && Math.max(...springs) < 0.25);
  for (let lead: number = rebound.until; lead < wave.until; lead += 5) assert.deepEqual(at(lead), { up: -0, open: 0 });
  assert.ok(rebound.until < 1331);
});

test('its lamps come on one after the other up to the tip before it moves', () => {
  assert.deepEqual([drawLit(-1), drawLit(0), drawLit(1), drawLit(2)], [lamps.from, lamps.from, lamps.from + lamps.metres, lamps.from + lamps.metres]);
  assert.ok(drawLit(0.4) < drawLit(0.6));
});

test('the fall and the landing are told once a lap, and never when the car is put somewhere else', () => {
  const watch = createDrawWatch(), told: string[] = [];
  for (let lap = 0; lap < 2; lap++) for (let lead = 1100; lead < 1400; lead += 0.8) told.push(watch(lead) ?? '');
  assert.deepEqual(told.filter(Boolean), ['falls', 'lands', 'falls', 'lands']);
  const hitch = createDrawWatch();
  assert.deepEqual([1130, 1170, 1210, 1250, 1290, 1330, 1370].map(hitch), [null, 'falls', null, null, null, 'lands', null]);
  const wobbling = createDrawWatch(), heard = Array.from({ length: 400 }, (_, i) => wobbling(1100 + i * 0.7 + (i % 2) * 1.6)).filter(Boolean);
  assert.deepEqual(heard, ['falls', 'lands']);
  const jumping = createDrawWatch();
  assert.deepEqual([1100, 1250, 1200, 1400, 1100].map(jumping), [null, null, null, null, null]);
});
