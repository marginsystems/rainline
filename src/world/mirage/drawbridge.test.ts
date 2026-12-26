import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LEAD } from '../../../sim/mirage/world.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { deckClock } from './deck-skin.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { SPLASH } from './drawbridge-spray.ts';
import { buildDrawbridge } from './drawbridge.ts';
import type { Landmark, LandmarkView } from './landmarks.ts';

const { falls: [starts, lands], voices, jolt } = DRAWBRIDGE, STEP = 1 / 60;
const seen = (station: number, speed: number, split = 0): LandmarkView => ({ station, night: 1, dt: STEP, speed, route: { split }, eye: new THREE.Vector3(0, 2, station) }) as unknown as LandmarkView;
const slab = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(18, 1, 80).translate(0, 0, 40), new THREE.MeshBasicMaterial());
const made = (): Landmark => buildDrawbridge({
  shared: BAKE_WORLD.shared, clock: deckClock(), pivot: [0, 0, 0], across: [1, 0, 0], centre: [0, 4, 40], rests: [[-8.8, 1, 20], [8.8, 1, 20]],
  deck: slab(), steel: slab(), lenses: slab(), piers: slab(), lamps: [{ at: [8, 1, 70], colour: [1, 1, 1], metres: 1, lock: DRAWBRIDGE.lamps.from }], beacons: [{ at: [9, 1, 0], colour: [1, 0.3, 0], metres: 1, lock: DRAWBRIDGE.lamps.from, beat: 0 }],
});

interface Drive {
  readonly shakes: readonly { readonly at: number; readonly jolt: number }[];
  readonly wet: number;
}

function drive(landmark: Landmark, from: number, until: number, speed: number, split = 0): Drive {
  const shakes: { at: number; jolt: number }[] = [], spray = landmark.group.getObjectByName(SPLASH.name)?.children ?? [];
  let wet = 0;
  for (let station = from; station < until; station += speed * STEP) {
    landmark.update(seen(station, speed, split));
    if (landmark.jolt) shakes.push({ at: station, jolt: landmark.jolt });
    if (spray.some(({ visible }) => visible)) wet += STEP;
  }
  return { shakes, wet };
}

test('the fall, the landing and its water are heard once each, and the fall fits the pace of the car', () => {
  const landmark = made(), [falling, landing, water] = landmark.voices ?? [];
  assert.ok(falling && landing && water && water.rate === voices.water.rate);
  drive(landmark, starts - 40, starts + 40, 46);
  assert.deepEqual([falling.takes, landing.takes, water.takes], [1, 0, 0]);
  assert.ok(Math.abs(falling.rate - 46 / voices.pace) < 1e-9);
  drive(landmark, starts + 40.5, lands + 60, 46);
  assert.deepEqual([falling.takes, landing.takes, water.takes], [1, 1, 1]);
  landmark.update(seen(starts - 40, 46));
  assert.deepEqual([falling.takes, landing.takes, water.takes], [1, 1, 1]);
});

test('the landing shakes the picture for one frame, harder for the car that leads, and throws up water that falls back', () => {
  const alone = drive(made(), lands - 30, lands + 400, 50), behind = drive(made(), lands - 30 - LEAD.reach, lands + 100, 50, LEAD.reach);
  assert.deepEqual([alone.shakes.length, behind.shakes.length], [1, 1]);
  assert.ok(Math.abs((alone.shakes[0]?.at ?? 0) - lands) < 1);
  assert.ok(alone.shakes[0]?.jolt === jolt.near && Math.abs((behind.shakes[0]?.jolt ?? 0) - jolt.far) < 1e-9);
  assert.ok(alone.wet > 2 && alone.wet < DRAWBRIDGE.spray, `${alone.wet}`);
});

test('a car behind the leaders, whose lead wobbles between two frames, still gets the whole spray', () => {
  const landmark = made(), spray = landmark.group.getObjectByName(SPLASH.name)?.children ?? [];
  let wet = 0, shakes = 0;
  for (let i = 0; i < 420; i++) {
    landmark.update(seen(lands - 90 + i * 0.75, 45, 60 + (i % 2) * -1.4));
    if (landmark.jolt) shakes++;
    if (spray.some(({ visible }) => visible)) wet += STEP;
  }
  assert.equal(shakes, 1);
  assert.ok(wet > 2, `${wet}`);
});

test('nothing of it is drawn before it rises or after the wave has ended, and a reset leaves no water behind', () => {
  const landmark = made(), { wave } = DRAWBRIDGE, shown = (): boolean => landmark.group.getObjectByName('drawbridge')?.visible ?? true;
  landmark.update(seen(wave.trigger - 1, 50));
  assert.equal(shown(), false);
  drive(landmark, lands - 10, lands + 30, 50);
  assert.equal(shown(), true);
  landmark.update(seen(900, 0));
  assert.ok(landmark.group.getObjectByName(SPLASH.name)?.children.every(({ visible }) => !visible));
  landmark.update(seen(wave.until, 50));
  assert.equal(shown(), false);
});
