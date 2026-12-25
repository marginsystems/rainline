import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../sim/track.ts';
import { ROAD_WEAR } from '../world/mirage/road-wear.ts';
import { createRoadHaze, hazeShare, ROAD_HAZE, vergeShare, type HazeFrame } from './road-haze.ts';
import { TYRE_SMOKE, type TyrePuff } from './tyre-smoke.ts';

const track = buildTrack(MIRAGE_COAST), STATION = 150, DAY: HazeFrame = { dt: 1 / 60, daylight: 1, wet: 0, grounded: true };

function dustOf(lateral: number, speed: number, frame: HazeFrame = DAY, seconds = 4): TyrePuff[] {
  const at = sampleAt(track, STATION), puffs: TyrePuff[] = [], haze = createRoadHaze();
  const car = { x: at.x + at.nx * lateral, z: at.z + at.nz * lateral, yaw: Math.atan2(at.tx, at.tz), vx: at.tx * speed, vz: at.tz * speed, speed, lateral, trackIndex: STATION, onRoad: true };
  for (let time = 0; time < seconds; time += frame.dt) haze.emit(car, track, frame, { puff: (puff) => { puffs.push(puff); } });
  return puffs;
}

test('road dust is there only at speed, by day, on a dry road and with the wheels on the ground', () => {
  assert.equal(hazeShare(ROAD_HAZE.speed[0], 1, 0), 0);
  assert.equal(hazeShare(ROAD_HAZE.speed[1], 1, 0), 1);
  for (const still of [{ ...DAY, daylight: 0 }, { ...DAY, wet: 0.5 }, { ...DAY, grounded: false }]) assert.equal(dustOf(0, 60, still).length, 0);
  assert.equal(dustOf(0, 20).length, 0);
});

test('all four tyres throw a few thin puffs, never a fog', () => {
  const seconds = 4, puffs = dustOf(0, 60, DAY, seconds), alive = puffs.length / seconds * TYRE_SMOKE.dust.life[1];
  assert.ok(puffs.length >= 4 * ROAD_HAZE.rate * seconds - 8 && alive < 20, `${puffs.length}`);
  assert.ok(puffs.every(({ haze, thick, car }) => haze && car === 0 && thick * TYRE_SMOKE.dust.alpha[1] < 0.2));
  const at = sampleAt(track, STATION), sides = new Set(puffs.map(({ x, z }) => `${(x - at.x) * at.nx + (z - at.z) * at.nz > 0} ${(x - at.x) * at.tx + (z - at.z) * at.tz > -1}`));
  assert.equal(sides.size, 4);
});

test('a wheel on the dry verge throws more dust than the three on the asphalt', () => {
  const middle = dustOf(0, 60).length, edge = dustOf(8.2, 60);
  assert.ok(edge.length > middle * 1.4 && Math.max(...edge.map(({ thick }) => thick)) > ROAD_HAZE.thick * 1.5);
  assert.equal(vergeShare(ROAD_HAZE.verge.from[0]), 0);
  const sand = ROAD_WEAR.dust.reach.map((metres) => ROAD_WEAR.verge.from + metres);
  assert.ok(ROAD_HAZE.verge.from[0] >= (sand[0] ?? 0) && ROAD_HAZE.verge.from[1] < (sand[1] ?? 0), 'dust flies where the sand on the asphalt begins');
});
