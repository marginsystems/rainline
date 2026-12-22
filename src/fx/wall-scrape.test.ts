import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../../sim/car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { bodyContact, SCRAPE, WallScrape } from './wall-scrape.ts';

const track = buildTrack(MIDNIGHT_LOOP);
const dt = 1 / 120;

test('scrapes follow tangential motion, ignore crashes, and stop on separation', () => {
  const car = createCar(track);
  const scrape = new WallScrape();
  car.wallContact = true;
  car.vz = SCRAPE.fullSpeed;
  assert.equal(scrape.step(car, dt, 1.5), false);
  car.wallNx = 1;
  car.vx = 30;
  car.vz = 0;
  assert.equal(scrape.step(car, dt, 1.5), false);
  car.vz = SCRAPE.fullSpeed;
  car.impact = 2;
  assert.equal(scrape.step(car, dt, 1.5), false);
  car.impact = 0;
  let bursts = 0;
  for (let i = 0; i < 120; i++) if (scrape.step(car, dt, 1.5)) bursts++;
  assert.ok(bursts > 1 && bursts <= Math.ceil(1 / SCRAPE.fastInterval));
  car.wallNx = 0;
  assert.equal(scrape.step(car, 1, 1.5), false);
});

test('world contact follows the wall-facing panel on both sides of a rotated car', () => {
  const car = createCar(track);
  car.yaw = Math.PI / 2;
  const left = bodyContact(car, 0, -1), right = bodyContact(car, 0, 1);
  assert.ok(left.z < car.z && right.z > car.z);
  assert.ok(left.sideways > 0 && right.sideways < 0);
});
