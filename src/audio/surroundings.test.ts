import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JOINTS, MOUTHS, PASSES } from '../course-feel.ts';
import { createRoadEvents, engineInAir, SURROUND, surroundMix, type CourseSound, type PlannedShot, type RoadShot } from './surroundings.ts';

const GROUND = { flying: false, seconds: 0, share: 0, landed: 0 } as const, AIR = { flying: true, seconds: 0.8, share: 1, landed: 0 } as const;
const at = (station: number, more: Partial<CourseSound> = {}): CourseSound => ({ station, lateral: 0, air: GROUND, cabin: false, pace: 1, ...more });

test('tyres roar dry by day, hiss wet at night, hum on the bridge, and all stop in the air', () => {
  const day = surroundMix(at(150), 50, 0, true), night = surroundMix(at(900), 50, 0.5, true), bridge = surroundMix(at(1560), 50, 0, true), flying = surroundMix(at(1440, { air: AIR }), 58, 0, true);
  assert.ok(day.dry > night.dry && night.wet > day.wet * 4 && day.hum === 0);
  assert.ok(bridge.hum > 0.2);
  assert.deepEqual([flying.dry, flying.wet, flying.hum], [0, 0, 0]);
  assert.ok(flying.gust > surroundMix(at(1440), 58, 0, true).gust * 1.4);
});

test('wind and wall rush rise with speed and are still at a stop', () => {
  let last = -1;
  for (const speed of [0, 15, 30, 45, 60]) {
    const { gust } = surroundMix(at(150), speed, 0, true);
    assert.ok(gust > last);
    last = gust;
  }
  const still = surroundMix(at(1560, { lateral: 5 }), 0, 0, true);
  assert.deepEqual([still.gust, still.rushLeft, still.dry, still.hum], [0, 0, 0, 0]);
  const near = surroundMix(at(1560, { lateral: 5.4 }), 55, 0, true);
  assert.ok(near.rushLeft > near.rushRight);
});

test('inside the cabin the outside is duller and softer, and only there rain taps the roof', () => {
  const outside = surroundMix(at(900), 50, 0.5, true), inside = surroundMix(at(900, { cabin: true }), 50, 0.5, true);
  assert.ok(inside.gust < outside.gust && inside.wet < outside.wet && inside.outsideHz < 2000 && inside.engineHz < outside.engineHz);
  assert.equal(outside.roof, 0);
  assert.ok(inside.roof > 0.1);
  assert.equal(surroundMix(at(150, { cabin: true }), 50, 0, true).roof, 0);
});

test('the engine flares as the wheels leave the road, then falls back behind the wind', () => {
  assert.deepEqual(engineInAir(0, 1, 1), { revs: 0, loud: 1, pitch: 1 });
  const early = engineInAir(0.25, 1, 1), late = engineInAir(1.5, 1, 1);
  assert.ok(early.revs > 0.1 && late.revs < early.revs && late.loud < 0.6);
  assert.equal(engineInAir(0.4, 0, 1).revs, 0);
  assert.ok(engineInAir(1, 1, 0.5).pitch < 0.9);
});

function drive(from: number, to: number, speed: number, frame: number, air = GROUND as CourseSound['air']): PlannedShot[] {
  const events = createRoadEvents(), shots: PlannedShot[] = [];
  for (let station = from; station < to; station += speed * frame) events.step(at(station, { air }), speed, (shot) => shots.push(shot));
  return shots;
}
const count = (shots: readonly PlannedShot[], wanted: RoadShot): number => shots.filter(({ shot }) => shot === wanted).length;

test('each joint is struck once by each axle and each post passes once, at any frame rate', () => {
  for (const frame of [1 / 120, 1 / 60, 1 / 30, 0.1]) {
    const shots = drive(1480, 1700, 58, frame), joints = JOINTS.filter((joint) => joint > 1490 && joint < 1690).length;
    assert.ok(Math.abs(count(shots, 'joint') - joints * 2) <= 2, `${frame} ${count(shots, 'joint')} ${joints}`);
    const passes = PASSES.filter(({ station }) => station > 1500 && station < 1690).length;
    assert.ok(Math.abs(count(shots, 'whoosh') - passes) <= 6, `${frame} ${count(shots, 'whoosh')} ${passes}`);
    assert.ok(shots.every(({ wait, gain, rate }) => wait >= 0 && wait < 0.5 && gain >= 0 && gain < 1.4 && rate > 0.3));
  }
  const [mouthIn = 0, mouthOut = 0] = MOUTHS;
  assert.equal(count(drive(mouthIn - 20, mouthOut + 20, 50, 1 / 60), 'mouth'), 2);
});

test('no joint is struck in the air, and a respawn strikes nothing', () => {
  assert.equal(count(drive(1480, 1700, 58, 1 / 60, AIR), 'joint'), 0);
  const events = createRoadEvents(), shots: PlannedShot[] = [];
  for (const station of [100, 900, 1600]) events.step(at(station), 40, (shot) => shots.push(shot));
  assert.equal(shots.length, 0);
});

test('a landing is one thud, louder for a harder hit', () => {
  const thud = (landed: number): readonly PlannedShot[] => { const shots: PlannedShot[] = []; createRoadEvents().step(at(150, { air: { ...GROUND, landed } }), 50, (shot) => shots.push(shot)); return shots; };
  assert.equal(thud(0).length, 0);
  assert.equal(thud(1).length, 1);
  assert.ok((thud(1)[0]?.gain ?? 0) > (thud(0.3)[0]?.gain ?? 0) * 2 && (thud(1)[0]?.gain ?? 0) <= SURROUND.shots.landing);
});
