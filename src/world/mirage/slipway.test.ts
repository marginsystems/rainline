import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { DECK_HALF, SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { HEAVE } from './heave.ts';
import { OPENINGS } from './openings.ts';
import { leadingMark, markPlanks, plankPaint, SLIPWAY } from './slipway.ts';
import { Steelwork } from './steelwork.ts';
import { besideMain, railOn, slipTo, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), ways = waysOf(main);

test('the sea ramp ends where the crash rail of the coast road begins again', () => {
  const last = slipTo(main), { station, lateral } = besideMain(main, last, -railOn(main, last, -1));
  assert.ok(station < OPENINGS.coast.until && OPENINGS.coast.until - station < 4, `${station}`);
  assert.ok(lateral < -12 && lateral > -13.2, `${lateral}`);
  assert.ok(ways.sky.toMain(SKY.closes) > OPENINGS.coast.from && ways.sky.toMain(SKY.closes) - OPENINGS.coast.from < 12);
  assert.ok(HEAVE.waves.slip.until - HEAVE.goes.metres - last > 80, `${last}`);
});

test('the leading boards stand at the mouth, beside the deck and not on it', () => {
  const { along, lateral, wide, tall } = SLIPWAY.mark;
  assert.ok(lateral - wide / 2 > DECK_HALF + 1.05 && tall > 6);
  assert.ok(along.every((past) => SKY.slipFrom + past < SKY.wheels - 10));
});

test('a leading mark is planks with gaps on steel, weathered, and wholly under water before the wave', () => {
  const { mark, hidden } = SLIPWAY, { plank, foot, tall, top } = mark, pitch = plank.tall + plank.gap, place = new THREE.Matrix4(), parts = { gear: new Steelwork(), pole: new Steelwork(), bolts: new Steelwork() };
  assert.ok(Math.abs(markPlanks() * pitch - plank.gap - tall) < 1e-9);
  const { planks, head } = leadingMark(ways.sky.track, SKY.slipFrom + mark.along[0], 1, false, parts), spots = planks?.getAttribute('position');
  assert.ok(planks && spots);
  for (let i = 0; i < spots.count; i++) {
    const into = (spots.getY(i) - SEA_LEVEL - foot) / pitch, past = (into - Math.floor(into + 0.05)) * pitch;
    assert.ok(past > -0.01 && past < plank.tall + 0.01, `${into}`);
  }
  const gear = parts.gear.geometry(place), all = [planks, gear, parts.pole.geometry(place), parts.bolts.geometry(place)];
  gear.computeBoundingBox();
  const highest = (gear.boundingBox?.max.y ?? 0) - SEA_LEVEL;
  assert.ok(Math.abs(highest - top) < 0.01 && head[1] - SEA_LEVEL < top && hidden > 0.5, `${highest}`);
  assert.ok(all.reduce((sum, one) => sum + (one.getIndex()?.count ?? 0) / 3, 0) < 8000);
});

test('the planks keep five clear bands under their weathering', () => {
  const { foot, plank, wide } = SLIPWAY.mark, pitch = plank.tall + plank.gap;
  let row = 0;
  plank.bands.forEach((rows, band) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let k = 0; k < rows; k++, row++) for (const low of [0.01, plank.tall - 0.01]) for (let aside = -wide / 2; aside <= wide / 2 + 1e-6; aside += plank.step) {
      const colour = plankPaint(aside, foot + row * pitch + low, band % 2);
      colour.forEach((part, i) => { sum[i] = (sum[i] ?? 0) + part; });
      assert.ok(colour.every((part) => part > 0.005 && part < 0.6), `${colour}`);
      count++;
    }
    const [red = 0, green = 0] = sum.map((part) => part / count);
    if (band % 2 === 0) assert.ok(red > 0.15 && red > green * 2, `${band} ${red} ${green}`);
    else assert.ok(red > 0.33 && red < green * 1.2, `${band} ${red} ${green}`);
  });
  assert.equal(row, markPlanks());
});
