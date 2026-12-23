import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPAN } from '../../../sim/mirage/course.ts';
import { BRIDGE, cableHeight } from './bridge-plan.ts';
import { CABLE_LIGHTS, planCableLights } from './cable-lights.ts';

test('the cable lights hang between the deck and the main cable, clear of the cars', () => {
  const lights = planCableLights(), lamps = lights.filter((light) => !light.pearl);
  assert.ok(lamps.length > 1200, String(lamps.length));
  for (const { station, y } of lamps) {
    assert.ok(y < cableHeight(station));
    assert.ok(y > CABLE_LIGHTS.foot - BRIDGE.beam.drop - SPAN.height);
  }
});

test('both main cables carry the same string of lamps', () => {
  const pearls = planCableLights().filter((light) => light.pearl);
  assert.equal(pearls.filter((light) => light.side === 1).length, pearls.filter((light) => light.side === -1).length);
  assert.ok(pearls.every((light) => light.station > BRIDGE.anchors[0] && light.station < BRIDGE.anchors[1]));
});
