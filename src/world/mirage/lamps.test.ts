import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckHeight, MIRAGE_COAST, roadLift, STATION } from '../../../sim/mirage/course.ts';
import { tunnelShelter } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { BRIDGE } from './bridge-plan.ts';
import { CAR_LAMPS, createCarLamps, lampNear } from './lamps.ts';
import { tileAt } from './place.ts';

const NO_BLAZE = { uBlaze: { value: { r: 0 } }, uBlazeAt: { value: { x: 0, y: 0, z: 0 } } };

function shine(station: number, back: number, facing: 'up' | 'back'): number {
  return ([0, 1] as const).reduce<number>((sum, which) => {
    const { station: at, lateral, y, power } = lampNear(station, which), behind = station - back - at, up = y - 0.6, far = Math.hypot(behind, up, lateral);
    return sum + power * Math.max(0, (facing === 'up' ? up : behind) / far) / far ** CAR_LAMPS.decay;
  }, 0);
}

test('two lamps hand over without a step in the light on the roof', () => {
  for (let station = 420; station < STATION.spanTo + 130; station += 0.5) assert.ok(Math.abs(shine(station + 0.5, 0, 'up') - shine(station, 0, 'up')) < 0.45, `${station}`);
});

test('a lamp is dark before it takes over the next place', () => {
  for (let station = 860; station < 1200; station += 0.25) {
    const now = lampNear(station, 0), next = lampNear(station + 0.25, 0);
    if (now.station !== next.station) assert.ok(now.power < 2, `${station} ${now.power}`);
  }
});

test('the tail of the car is never black between two tunnel lamps', () => {
  const light = Array.from({ length: 400 }, (_, i) => shine(450 + i * 0.25, 2.1, 'back'));
  assert.ok(Math.min(...light) > Math.max(...light) * 0.4, `${Math.min(...light)} ${Math.max(...light)}`);
});

test('daylight needs no lamps', () => {
  assert.equal(lampNear(150, 0).power, 0);
  assert.equal(lampNear(STATION.spanTo + 360, 0).power, 0);
});

test('the bridge lamps light the car through the whole jump', () => {
  for (let station = STATION.rampTo; station < STATION.spanFrom + 20; station += 1) assert.ok(lampNear(station, 0).power + lampNear(station, 1).power > 20, `${station}`);
});

test('every lamp counts its height from what it stands on, and on the bridge the light hangs at the lamp heads', () => {
  const track = buildTrack(MIRAGE_COAST), lamps = createCarLamps(track, NO_BLAZE), { tunnel, street } = CAR_LAMPS, seen = new Set<string>();
  for (let station = 400; station < STATION.shoreFrom; station += 1) {
    lamps.update(station);
    lamps.group.children.forEach((lamp, i) => {
      const { station: at, stands, y } = lampNear(station, i === 0 ? 0 : 1), over = tunnelShelter(station) > 0 ? tunnel.lift : station < street.until ? street.lift : BRIDGE.lamps.height;
      seen.add(stands);
      assert.equal(y, over, `${station}`);
      assert.equal(stands, station < street.until ? 'road' : 'deck', `${station}`);
      assert.ok(Math.abs(lamp.position.y - y - (stands === 'road' ? roadLift(at) : deckHeight(at))) < 1e-9, `${station}`);
      if (stands === 'deck') assert.ok(Math.abs(lamp.position.y - tileAt(track, { station: at, lateral: 0, y: deckHeight(at) + y, size: [1, 1, 1] }).y) < 1e-9, `${station}`);
    });
  }
  assert.equal(seen.size, 2);
});
