import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import type { ParticleSpawn } from './particles.ts';
import { createWaterSpray, SPRAY, sprayRate, type SprayingCar } from './water-spray.ts';

const WHEELS = [{ x: -0.9, z: -1.3 }, { x: 0.9, z: -1.3 }], BODY = { localToWorld: (x: number, y: number, z: number, out: Vector3) => out.set(x, y + 3, z) };

function second(car: Partial<SprayingCar>): ParticleSpawn[] {
  const puffs: ParticleSpawn[] = [], spray = createWaterSpray((puff) => puffs.push(puff));
  for (let i = 0; i < 60; i++) spray.emit({ vx: 0, vz: 50, wet: 0.5, slide: 0, daylight: 0, ...car }, WHEELS, BODY, 1 / 60);
  return puffs;
}

test('tyres throw water up behind a car on a soaked road, more the faster it goes, none on a dry road or at a crawl', () => {
  assert.deepEqual([second({ wet: 0 }).length, second({ vz: 5 }).length], [0, 0]);
  const slow = second({ vz: 25 }).length, fast = second({}).length;
  assert.ok(slow > 5 && fast > slow * 2 && Math.abs(fast - SPRAY.roll.rate) <= 1, `${slow} ${fast}`);
});

test('a slide on a soaked road throws a wider and higher sheet that travels with the car, as a thin dark mist behind the drops', () => {
  const rolling = second({ daylight: 1 }), sliding = second({ slide: 1 }), mean = (puffs: readonly ParticleSpawn[], read: (puff: ParticleSpawn) => number): number => puffs.reduce((sum, puff) => sum + read(puff), 0) / puffs.length;
  const water = (puffs: readonly ParticleSpawn[]): number => puffs.length * mean(puffs, ({ alpha, endSize }) => alpha * endSize ** 2);
  assert.ok(sliding.length > rolling.length * 1.5 && water(sliding) > water(rolling) * 5, `${water(sliding)} ${water(rolling)}`);
  assert.ok(mean(sliding, ({ endSize }) => endSize) > mean(rolling, ({ endSize }) => endSize) + 0.8 && mean(sliding, ({ vy }) => vy) > mean(rolling, ({ vy }) => vy) * 1.5);
  assert.ok(sliding.every(({ alpha, colour }) => alpha < 0.25 && colour[0] < (rolling[0]?.colour[0] ?? 0) && colour[2] < colour[0]));
  for (const { x, y, vz, vy } of sliding) assert.ok(Math.abs(x) === 0.9 && y === 3 + SPRAY.height && vy > 0 && vz > 50 * SPRAY.slide.carry[0] - SPRAY.slide.loose && vz < 50 * SPRAY.slide.carry[1] + SPRAY.slide.loose);
});

test('the spray of a rival stays low and small, so it lies on the road behind its wheels and never covers a whole car', () => {
  const puffs: ParticleSpawn[] = [], spray = createWaterSpray((puff) => puffs.push(puff), SPRAY.rival);
  for (const slide of [0, 1]) for (let i = 0; i < 60; i++) spray.emit({ vx: 0, vz: 50, wet: 0.5, slide, daylight: 0 }, WHEELS, BODY, 1 / 60);
  assert.ok(puffs.length > 200);
  const top = (at: number): number => Math.max(...puffs.map(({ y, vy, life, startSize, endSize }) => y - 3 + vy * life * at + (startSize + (endSize - startSize) * at) * 0.5));
  assert.ok(top(0.25) < 1.5 && SPRAY.rival.size < 0.7 && SPRAY.rival.rise < 0.7 && SPRAY.overRival < SPRAY.overCar, `${top(0.25)}`);
  assert.deepEqual(SPRAY.player, { size: 1, rise: 1 });
});

test('the night road counts as soaked although the shower is light', () => {
  assert.equal(sprayRate({ vx: 0, vz: 60, wet: 0.5, slide: 0 }), SPRAY.roll.rate);
  assert.ok(sprayRate({ vx: 0, vz: 60, wet: 0.2, slide: 0 }) < SPRAY.roll.rate * 0.6);
});

test('in the dark the spray is a dim mist in the red of the tail lamps and never stands out as pale blots', () => {
  const luma = ([red, green, blue]: readonly [number, number, number]): number => 0.2126 * red + 0.7152 * green + 0.0722 * blue, [night] = second({}), [day] = second({ daylight: 1 });
  assert.ok(night && day);
  assert.ok(luma(night.colour) < luma(day.colour) * 0.4 && night.colour[0] > night.colour[1] * 1.3 && night.colour[1] > night.colour[2], `${night.colour}`);
  assert.ok(day.colour[2] > day.colour[0]);
});
