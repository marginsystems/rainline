import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { deckTop } from './deck-build.ts';
import { onMain } from './divider.ts';
import { apronLies, apronRows, buildApron, FORK_APRON, laneHeight, onAsphalt, shoreOf } from './fork-apron.ts';
import { HEAVE } from './heave.ts';
import { OPENINGS } from './openings.ts';
import { edgeCorners, roadOf } from './road-patch.ts';
import { acrossTo, DECK, nearestOn, rampSections, waysOf } from './way-deck.ts';

const { track } = BAKE_WORLD, { track: sky } = waysOf(track).sky, shore = shoreOf(track), { lane } = OPENINGS;

test('from the edge of the road to the first steel joint lies one surface and never a second one', () => {
  const apron = buildApron(track), sections = rampSections(track), ends = [sections[0]?.from ?? 0, SKY.leaps] as const, ray = new THREE.Raycaster(), from = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  assert.ok(apron);
  const decks = sections.slice(0, 6).map((section) => new THREE.Mesh(deckTop(sky, section, ends)));
  ray.layers.enableAll();
  let first = 0, last = 0;
  for (let station = lane.from + 0.6; station < lane.until + 6; station += 0.31) for (let lateral = DECK.road + 0.06; lateral < DECK.street.kerb; lateral += 0.23) {
    const [x, , z] = onMain(track, station, lateral), { progress } = nearestOn(sky, x, z, shore - 40, shore + 20);
    if (Math.abs(progress - shore) < 0.1) continue;
    ray.set(from.set(x, 1, z), down);
    const hits: readonly THREE.Intersection[] = ray.intersectObjects([apron, ...decks], false);
    assert.equal(hits.length, 1, `${station.toFixed(2)} ${lateral.toFixed(2)}`);
    assert.equal(hits[0]?.object === apron, progress < shore, `${station.toFixed(2)} ${lateral.toFixed(2)}`);
    if (progress < shore) first++;
    else last++;
  }
  assert.ok(first > 800 && last > 100, `${first} ${last}`);
});

test('the apron meets the road without a step, slips under its edge and is flat before the joint', () => {
  const road = roadOf(track);
  assert.ok(road);
  const rows = apronRows(track, edgeCorners(track, road, lane.from - 4, lane.until + 4)), inner = rows.slice(1, -1);
  assert.ok(inner.length > 12);
  for (const row of inner) {
    assert.equal(row.length, FORK_APRON.laterals.length);
    assert.ok(Math.abs(row[1]?.at[1] ?? 1) < 1e-6 && (row[0]?.at[1] ?? 0) < -0.004);
    const station = row[1]?.station ?? 0;
    for (const { at } of row.slice(1, -1)) assert.ok(station < lane.from + FORK_APRON.settles ? Math.abs(at[1]) < 0.031 : Math.abs(at[1]) < 1e-6, `${station}`);
  }
});

test('the apron waits under the old lane until that has sunk', () => {
  const { opens } = HEAVE.waves, low = apronLies(opens.trigger - 1, 0);
  assert.equal(low, -FORK_APRON.waits);
  for (let lateral: number = lane.lateral[0]; lateral < DECK.street.kerb; lateral += 0.1) assert.ok(low < laneHeight(lateral) - 0.02, `${lateral}`);
  assert.equal(Math.abs(apronLies(opens.trigger + 70, 0)), 0);
  assert.equal(Math.abs(apronLies(opens.trigger - 60, 130)), 0);
});

test('the new lines run on over the apron as far as the joint', () => {
  assert.ok(onAsphalt(track, shore - 5, acrossTo(track, shore - 5, 14), 0.1));
  assert.ok(!onAsphalt(track, shore - 5, acrossTo(track, shore - 5, 15.6), 0.1));
  assert.ok(!onAsphalt(track, shore + 0.1, acrossTo(track, shore + 0.1, 14), 0.1));
  assert.ok(onAsphalt(track, shore + 5, acrossTo(track, shore + 5, 12), 0.1));
});
