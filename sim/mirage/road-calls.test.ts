import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAFT } from '../drafting.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { letGo } from './rival-loose.ts';
import { createRivals } from './rivals.ts';
import { createRoadCalls, missText, placeText, ROAD_CALLS, spunText, type CallView } from './road-calls.ts';
import { createRoadTraffic } from './road-traffic.ts';

const track = buildTrack(MIRAGE_COAST), field = createRivals(track), STEP = 1 / 120, QUIET = { ram: null, bump: null, spun: [], hits: [] };

function apart(...leads: readonly number[]): void {
  for (const rival of field.rivals) Object.assign(rival, { distance: 500 + (leads[rival.seat] ?? 0), lateral: 6 });
}

test('places and misses read the way people say them', () => {
  assert.deepEqual([1, 2, 3, 4].map(placeText), ['1st', '2nd', '3rd', '4th']);
  assert.equal(missText(1, false, 250), 'Near miss  +250');
  assert.equal(missText(3, true, 1200), 'Oncoming miss ×3  +1,200');
  assert.equal(spunText(1, 1200), 'Spun out  +1,200');
  assert.equal(spunText(2, 2400), 'Spun out ×2  +2,400');
});

test('a pass is called once, with the new place, and side by side does not flicker', () => {
  const calls = createRoadCalls(), said: string[] = [];
  apart(40, 20, 6);
  calls.reset(500, field.rivals);
  const step = (): void => {
    const { call } = calls.step({ distance: 500, lateral: 0, speed: 45, sunk: false, traffic: null, rivals: field.rivals, contacts: QUIET }, STEP);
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

test('no place is called out while the car is under water, but it counts, and a spun rival still pays', () => {
  const calls = createRoadCalls(), view = { distance: 500, lateral: 0, speed: 5, sunk: true, traffic: null, rivals: field.rivals, contacts: QUIET }, [rival] = field.rivals;
  assert.ok(rival);
  apart(40, 20, 6);
  calls.reset(500, field.rivals);
  apart(40, -30, -30);
  assert.deepEqual([calls.step(view, STEP).call, calls.place], [null, 2]);
  apart(40, 20, 6);
  assert.equal(calls.step({ ...view, sunk: false }, STEP).call?.text, 'Passed  down to 4th');
  assert.equal(calls.step({ ...view, contacts: { ...QUIET, spun: [rival] } }, STEP).points, ROAD_CALLS.spunPoints);
});

test('a near miss pays points once, and a hit outranks it', () => {
  const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(500), calls = createRoadCalls(), [vehicle, ...others] = traffic.vehicles;
  assert.ok(vehicle);
  for (const other of others) other.hidden = true;
  apart(300, 300, 300);
  calls.reset(500, field.rivals);
  Object.assign(vehicle, { hidden: false, distance: 500, lateral: 3, direction: 1, nearMissed: false });
  const view = { distance: 500, lateral: 0, speed: 45, sunk: false, traffic, rivals: field.rivals, contacts: QUIET };
  const first = calls.step(view, STEP), again = calls.step(view, STEP);
  assert.ok(first.points > 0 && first.call?.text.startsWith('Near miss'), first.call?.text);
  assert.deepEqual([again.points, again.call], [0, null]);
  const [rival] = field.rivals;
  assert.ok(rival);
  const hit = calls.step({ ...view, contacts: { ...QUIET, bump: { rival, closing: ROAD_CALLS.hitFrom + 1 } } }, STEP);
  assert.deepEqual(hit.call, { text: 'Contact', tone: 'bad' });
});

test('sitting behind a rival calls the slipstream once, and not while that rival is in the air', () => {
  const follow = (airborne: boolean): { readonly said: string[]; readonly draft: number } => {
    const calls = createRoadCalls(), said: string[] = [];
    apart(12, 200, 300);
    for (const rival of field.rivals) Object.assign(rival, { lateral: 0, airborne });
    calls.reset(500, field.rivals);
    for (let i = 0; i < 240; i++) {
      const { call } = calls.step({ distance: 500, lateral: 0, speed: 50, sunk: false, traffic: null, rivals: field.rivals, contacts: QUIET }, STEP);
      if (call) said.push(call.text);
    }
    return { said, draft: calls.draft };
  };
  const behind = follow(false);
  assert.deepEqual(behind.said, ['Slipstream']);
  assert.ok(behind.draft > ROAD_CALLS.draftFrom);
  assert.deepEqual(follow(true), { said: [], draft: 0 });
});

test('a rival the player spins is called with points, and its hit is not called a contact', () => {
  const calls = createRoadCalls(), [rival] = field.rivals;
  assert.ok(rival);
  apart(3, 200, 300);
  calls.reset(500, field.rivals);
  const view = { distance: 500, lateral: 0, speed: 45, sunk: false, traffic: null, rivals: field.rivals, contacts: QUIET };
  Object.assign(rival.body, { vx: 0, vz: 45 });
  rival.loose = letGo(1.4, true);
  const hit = calls.step({ ...view, contacts: { ...QUIET, bump: { rival, closing: ROAD_CALLS.hitFrom + 3 } } }, STEP);
  assert.deepEqual([hit.call, hit.points], [null, 0]);
  const spun = calls.step({ ...view, contacts: { ...QUIET, spun: [rival] } }, STEP);
  assert.deepEqual([spun.call, spun.points], [{ text: 'Spun out  +1,200', tone: 'best' }, ROAD_CALLS.spunPoints]);
  rival.loose = letGo(1.4, false);
  for (let i = 0; i < ROAD_CALLS.holdSeconds / STEP + 2; i++) calls.step(view, STEP);
  assert.equal(calls.step({ ...view, contacts: { ...QUIET, bump: { rival, closing: ROAD_CALLS.hitFrom + 3 } } }, STEP).call?.text, 'Contact');
  rival.loose = null;
});

test('a push that only shakes a rival is still called a contact', () => {
  const [rival] = field.rivals;
  assert.ok(rival);
  apart(3, 200, 300);
  Object.assign(rival.body, { vx: 0, vz: 45 });
  const calls = createRoadCalls();
  calls.reset(500, field.rivals);
  rival.loose = letGo(0.7, true);
  const push = calls.step({ distance: 500, lateral: 0, speed: 45, sunk: false, traffic: null, rivals: field.rivals, contacts: { ...QUIET, bump: { rival, closing: ROAD_CALLS.hitFrom + 3 } } }, STEP);
  rival.loose = null;
  assert.deepEqual(push.call, { text: 'Contact', tone: 'bad' });
});

test('places that change while the ways are apart count at once and are told together after the join', () => {
  const calls = createRoadCalls(), said: string[] = [], view = { distance: 500, lateral: 0, speed: 60, sunk: false, traffic: null, rivals: field.rivals, contacts: QUIET, way: 'sky', aloft: true } as const;
  const drive = (seconds: number, seen: CallView = view): void => {
    for (let i = 0; i < seconds / STEP; i++) {
      const { call } = calls.step(seen, STEP);
      if (call) said.push(call.text);
    }
  };
  for (const rival of field.rivals) rival.shift = null;
  apart(40, 20, 6);
  calls.reset(500, field.rivals);
  drive(0.5);
  apart(-9, -9, -9);
  drive(2);
  assert.deepEqual([calls.place, said], [1, []]);
  apart(40, -9, -9);
  drive(2);
  assert.deepEqual([calls.place, said], [2, []]);
  for (const rival of field.rivals) rival.shift = 0;
  drive(ROAD_CALLS.meets - 0.2, { ...view, way: 'bridge', aloft: false });
  assert.deepEqual(said, []);
  drive(1, { ...view, way: 'bridge', aloft: false });
  assert.deepEqual(said, ['Overtake  up to 2nd']);
  apart(40, 9, -9);
  drive(0.1, { ...view, way: 'bridge', aloft: false });
  assert.deepEqual(said.at(-1), 'Passed  down to 3rd');
});

test('a rival on the other way gives no slipstream, and neither does one in the air', () => {
  const calls = createRoadCalls(), view = { distance: 500, lateral: 6, speed: 60, sunk: false, traffic: null, rivals: field.rivals, contacts: QUIET };
  const best = (aloft: boolean, shift: number | null): number => {
    for (const rival of field.rivals) Object.assign(rival, { shift, airborne: false });
    apart(DRAFT.peakGap, 200, 300);
    calls.reset(500, field.rivals);
    let most = 0;
    for (let i = 0; i < 2 / STEP; i++) { calls.step({ ...view, aloft }, STEP); most = Math.max(most, calls.draft); }
    return most;
  };
  assert.ok(best(false, 0) > ROAD_CALLS.draftFrom);
  assert.equal(best(true, 0), 0);
  assert.equal(best(false, null), 0);
  for (const rival of field.rivals) rival.shift = 0;
});
