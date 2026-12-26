import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDLE_INPUT } from '../car.ts';
import { clearParts, CRAFT_PARTS, craftKindAt, craftParts, craftRoom, createCraft, FLOAT, FLY, freshParts, glide, heldDrift, isAloft, seaRide, stepBoat, stepPlane, type CraftPlace } from './craft.ts';
import { flightHeight, SEA_LEVEL, SKY } from './sky-way.ts';

const STEP = 1 / 120, FULL = { ...IDLE_INPUT, throttle: 1 }, NO_FLOOR = Number.NEGATIVE_INFINITY;
const placeAt = (along: number, speed: number): CraftPlace => ({ along, lateral: 0, speed, drift: 0 });

test('wheels are away and wings out in the air, the hull is down before the water, and on the road nothing is left out', () => {
  const parts = freshParts();
  for (const along of [SKY.leaps - 3, SKY.wheels + 54]) assert.deepEqual(craftParts(along, parts), freshParts(), `${along}`);
  assert.deepEqual(craftParts(SKY.leaps + 70, parts), { ...freshParts(), wheels: 1, tail: 1, wings: 1, jet: 1 });
  assert.deepEqual(craftParts(SKY.splashes, parts), { ...freshParts(), wheels: 1, tail: 1, jet: 1, hull: 1 });
  assert.deepEqual(clearParts(parts), freshParts());
  assert.ok(CRAFT_PARTS.wheels.back[1] < SKY.wheels, 'the wheels are out before they touch the ramp');
  assert.deepEqual([SKY.leaps - 1, SKY.leaps, SKY.splashes, SKY.wheels].map(craftKindAt), ['car', 'plane', 'boat', 'car']);
  assert.deepEqual([isAloft(null), isAloft({ kind: 'car' }), isAloft({ kind: 'boat' })], [false, false, true]);
});

test('a plane keeps to its path in the sky, faster with the boost and slower on the brake', () => {
  const after = (input: typeof FULL, boosting: boolean): CraftPlace => {
    const craft = createCraft(), place = placeAt(SKY.leaps + 60, FLY.speed);
    craft.y = flightHeight(place.along);
    while (place.along < SKY.splashes - 60) {
      craftParts(place.along, craft.parts);
      stepPlane(craft, place, 0, input, boosting, STEP);
      glide(place, 0, STEP);
      assert.ok(Math.abs(craft.y - flightHeight(place.along)) < 2, `${place.along}: ${craft.y}`);
    }
    return place;
  };
  const plain = after(FULL, false), boosted = after(FULL, true), braked = after({ ...IDLE_INPUT, brake: 1 }, false);
  assert.ok(boosted.speed > plain.speed + 5 && braked.speed < plain.speed - 5, `${boosted.speed} ${plain.speed} ${braked.speed}`);
});

test('a hard landing throws up one splash and takes most of the fall, a gentle one throws none', () => {
  const drop = (fall: number): { readonly splash: number; readonly rises: number; readonly low: number } => {
    const craft = createCraft(), place = placeAt(SKY.splashes + 40, FLOAT.speed);
    craft.y = SEA_LEVEL + 1;
    craft.climb = -fall;
    let rises = 0, splash = 0, low = 0;
    for (let i = 0; i < 240; i++) {
      const before = craft.splash;
      stepBoat(craft, place, 0, NO_FLOOR, FULL, false, STEP);
      if (craft.splash > before + 1) rises++;
      splash = Math.max(splash, craft.splash);
      low = Math.min(low, craft.y - SEA_LEVEL);
    }
    assert.ok(craft.afloat > 0.8 && Math.abs(craft.y - seaRide(place.speed)) < 0.3, `${craft.y}`);
    return { splash, rises, low };
  };
  const hard = drop(10), gentle = drop(0);
  assert.ok(hard.splash > 8 && hard.rises === 1 && hard.low > -1.6, JSON.stringify(hard));
  assert.ok(gentle.splash < 5 && gentle.splash < hard.splash / 2, JSON.stringify(gentle));
});

test('wings need more room than a hull, and nobody drifts out of the channel', () => {
  const along = SKY.leaps + 100, narrow = craftRoom(along, 1), wide = craftRoom(along, 0);
  assert.ok(Math.abs(wide - narrow - (FLY.wingRoom - FLY.bodyRoom)) < 1e-9 && narrow > 0);
  assert.equal(heldDrift(9, narrow, narrow, FLY.turnBack), 0);
  assert.ok(heldDrift(9, narrow + 1, narrow, FLY.turnBack) < 0 && heldDrift(-9, -narrow - 1, narrow, FLY.turnBack) > 0);
  assert.equal(heldDrift(3, 0, narrow, FLY.turnBack), 3);
});

test('the inside of a bend is the shorter way', () => {
  const inside = placeAt(0, 60), outside = placeAt(0, 60);
  inside.lateral = 10;
  outside.lateral = -10;
  for (const place of [inside, outside]) glide(place, 1 / 170, STEP);
  assert.ok(inside.along > 60 * STEP && outside.along < 60 * STEP);
});
