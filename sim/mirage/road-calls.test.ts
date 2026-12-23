import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createRivals } from './rivals.ts';
import { createRoadCalls, missText, placeText, ROAD_CALLS } from './road-calls.ts';
import { createRoadTraffic } from './road-traffic.ts';

const track = buildTrack(MIRAGE_COAST), field = createRivals(track), STEP = 1 / 120, QUIET = { ram: null, bump: null };

function apart(...leads: readonly number[]): void {
  for (const rival of field.rivals) Object.assign(rival, { distance: 500 + (leads[rival.seat] ?? 0), lateral: 6 });
}

test('places and misses read the way people say them', () => {
  assert.deepEqual([1, 2, 3, 4].map(placeText), ['1st', '2nd', '3rd', '4th']);
  assert.equal(missText(1, false, 250), 'Near miss  +250');
  assert.equal(missText(3, true, 1200), 'Oncoming miss ×3  +1,200');
});

test('a pass is called once, with the new place, and side by side does not flicker', () => {
  const calls = createRoadCalls(), said: string[] = [];
  apart(40, 20, 6);
  calls.reset(500, field.rivals);
  const step = (): void => {
    const { call } = calls.step({ distance: 500, lateral: 0, speed: 45, traffic: null, rivals: field.rivals, contacts: QUIET }, STEP);
    if (call) said.push(call.text);
  };
  assert.equal(calls.place, 4);
  for (const lead of [1, -1, 1, -1]) { apart(40, 20, lead); step(); }
  assert.deepEqual([calls.place, said.length], [4, 0]);
  apart(40, 20, -4);
  step();
  assert.deepEqual([calls.place, said], [3, ['Overtake  up to 3rd']]);
  apart(40, 20, 4);
  step();
  assert.deepEqual([calls.place, said.at(-1)], [4, 'Passed  down to 4th']);
  apart(-9, -9, -9);
  step();
  assert.deepEqual([calls.place, said.at(-1)], [1, 'Overtake  in the lead']);
});

test('a near miss pays points once, and a hit outranks it', () => {
  const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(500), calls = createRoadCalls(), [vehicle, ...others] = traffic.vehicles;
  assert.ok(vehicle);
  for (const other of others) other.hidden = true;
  apart(300, 300, 300);
  calls.reset(500, field.rivals);
  Object.assign(vehicle, { hidden: false, distance: 500, lateral: 3, direction: 1, nearMissed: false });
  const view = { distance: 500, lateral: 0, speed: 45, traffic, rivals: field.rivals, contacts: QUIET };
  const first = calls.step(view, STEP), again = calls.step(view, STEP);
  assert.ok(first.points > 0 && first.call?.text.startsWith('Near miss'), first.call?.text);
  assert.deepEqual([again.points, again.call], [0, null]);
  const [rival] = field.rivals;
  assert.ok(rival);
  const hit = calls.step({ ...view, contacts: { ram: null, bump: { rival, closing: ROAD_CALLS.hitFrom + 1 } } }, STEP);
  assert.deepEqual(hit.call, { text: 'Contact', tone: 'bad' });
});

test('sitting behind a rival calls the slipstream once, and not while that rival is in the air', () => {
  const follow = (airborne: boolean): { readonly said: string[]; readonly draft: number } => {
    const calls = createRoadCalls(), said: string[] = [];
    apart(12, 200, 300);
    for (const rival of field.rivals) Object.assign(rival, { lateral: 0, airborne });
    calls.reset(500, field.rivals);
    for (let i = 0; i < 240; i++) {
      const { call } = calls.step({ distance: 500, lateral: 0, speed: 50, traffic: null, rivals: field.rivals, contacts: QUIET }, STEP);
      if (call) said.push(call.text);
    }
    return { said, draft: calls.draft };
  };
  const behind = follow(false);
  assert.deepEqual(behind.said, ['Slipstream']);
  assert.ok(behind.draft > ROAD_CALLS.draftFrom);
  assert.deepEqual(follow(true), { said: [], draft: 0 });
});
