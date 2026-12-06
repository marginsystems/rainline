import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR_TUNES } from '../tuning.ts';
import { cityGrip } from './drive.ts';
import { creditDrift, emptyGarageProgress, garageTune, parseGarageProgress, selectGarageUpgrade, serializeGarageProgress } from './garage-upgrades.ts';

test('banked drift points buy a part once and a purchased part can be refitted for free', () => {
  const empty = emptyGarageProgress();
  assert.equal(selectGarageUpgrade(empty, 'dampers'), empty);
  assert.equal(creditDrift(empty, Number.NaN), empty);
  const earned = creditDrift(empty, 483);
  assert.equal(earned.cash, 120);
  const bought = selectGarageUpgrade(earned, 'dampers');
  assert.deepEqual(bought, { cash: 0, owned: ['dampers'], fitted: ['dampers'] });
  const removed = selectGarageUpgrade(bought, 'dampers');
  assert.deepEqual(removed, { cash: 0, owned: ['dampers'], fitted: [] });
  assert.deepEqual(selectGarageUpgrade(removed, 'dampers'), bought);
  assert.deepEqual(parseGarageProgress(serializeGarageProgress(bought)), bought);
});

test('the carbon-fiber spoiler is a saved appearance upgrade and retains the stock tune', () => {
  const saved = parseGarageProgress('{"version":1,"cash":220,"owned":["dampers"],"fitted":["dampers"]}');
  const fitted = selectGarageUpgrade(saved, 'carbon-spoiler');
  assert.deepEqual(fitted, { cash: 0, owned: ['dampers', 'carbon-spoiler'], fitted: ['dampers', 'carbon-spoiler'] });
  assert.deepEqual(parseGarageProgress(serializeGarageProgress(fitted)), fitted);
  const painted = selectGarageUpgrade(fitted, 'carbon-spoiler');
  assert.deepEqual(painted, { cash: 0, owned: ['dampers', 'carbon-spoiler'], fitted: ['dampers'] });
  assert.equal(garageTune(CAR_TUNES.street, fitted), CAR_TUNES.street);
});

test('invalid storage never installs an unowned part or keeps invalid cash', () => {
  assert.deepEqual(parseGarageProgress('not json'), emptyGarageProgress());
  assert.deepEqual(parseGarageProgress('{"version":4,"cash":15}'), emptyGarageProgress());
  assert.deepEqual(parseGarageProgress('{"version":1,"cash":-5,"owned":["ecu","ecu","unknown"],"fitted":["tyres","ecu"]}'),
    { cash: 0, owned: ['ecu'], fitted: ['ecu'] });
});

test('the fitted ECU changes acceleration and the road tyre bonus applies only on roads', () => {
  for (const tune of Object.values(CAR_TUNES)) {
    assert.equal(garageTune(tune, emptyGarageProgress()), tune);
    const upgraded = garageTune(tune, { cash: 0, owned: ['tyres', 'ecu'], fitted: ['tyres', 'ecu'] });
    assert.ok(upgraded.accelScale > tune.accelScale);
    assert.equal(upgraded.gripScale, tune.gripScale);
    assert.equal(upgraded.slideGripScale, tune.slideGripScale);
    assert.equal(upgraded.roadTyres, true);
    assert.equal(cityGrip('sand', 1, upgraded.roadTyres).tyreAcceleration, cityGrip('sand', 1).tyreAcceleration);
    assert.ok(cityGrip('road', 1, upgraded.roadTyres).tyreAcceleration > cityGrip('road', 1).tyreAcceleration);
  }
});
