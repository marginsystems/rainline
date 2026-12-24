import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roofUnder, type Roof } from './lens-room.ts';

const LAP = 2600;
const car: Roof = { distance: 60, lateral: -4.4, speed: 18, halfWidth: 0.95, halfLength: 2.3, height: 1.5 };

test('the camera looks over a car it passes and has forgotten it a moment later', () => {
  assert.equal(roofUnder({ distance: 0, lateral: -4, speed: 40 }, [car], LAP), 0);
  assert.ok(roofUnder({ distance: 60, lateral: -4, speed: 40 }, [car], LAP) > car.height);
  assert.equal(roofUnder({ distance: 120, lateral: -4, speed: 40 }, [car], LAP), 0);
  assert.equal(roofUnder({ distance: 60, lateral: 0, speed: 40 }, [car], LAP), 0);
});

test('a car on the next lap stands in the way as well', () => {
  assert.ok(roofUnder({ distance: 60 + LAP, lateral: -4.4, speed: 40 }, [car], LAP) > car.height);
});

test('the height grows evenly, for a car that comes up fast and for one that drives alongside', () => {
  for (const closing of [2, 22, 60]) {
    let last = 0, quickest = 0;
    const from = 10 + closing * 3;
    for (let i = 0; i < 60 * 2 * from / closing; i++) {
      const top = roofUnder({ distance: 0, lateral: -4, speed: 40 }, [{ ...car, speed: 40 - closing, distance: from - i / 60 * closing }], LAP);
      quickest = Math.max(quickest, Math.abs(top - last));
      last = top;
    }
    assert.ok(quickest > 0.001 && quickest < 0.04, `${closing}: ${quickest}`);
  }
});
