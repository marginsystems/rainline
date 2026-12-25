import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mod } from '../../../sim/math.ts';
import { COURSE_METRES, MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { BANK, bankProfile, COAST, plasterWall, wallFace } from './coast.ts';
import { LAND, terraced, vergeHeight } from './ground-plan.ts';
import { ROCK_WALL, wallTop } from './wall.ts';

test('the bank meets the land behind it all round the lap, also past the start line', () => {
  for (const [from, to] of BANK.spans) for (let station = from; station <= to; station += BANK.step) {
    const top = bankProfile(station).at(-1)?.y ?? NaN, land = wallTop(mod(station, COURSE_METRES)) - ROCK_WALL.lip;
    assert.ok(Math.abs(top - land) < 0.02, `station ${station.toFixed(0)}: the bank ends at ${top.toFixed(2)} m, the land begins at ${land.toFixed(2)} m`);
  }
});

test('the bank is as high past the start line as at the same place of the first lap', () => {
  for (let station = 0; station < 380; station += 7) if (!terraced(station)) assert.ok(Math.abs((bankProfile(COURSE_METRES + station).at(-1)?.y ?? NaN) - (bankProfile(station).at(-1)?.y ?? NaN)) < 1e-6, `station ${station}`);
});

test('the light of the plaster wall is stored just above the ground and often enough up to the coping, so no dark wedge climbs it', () => {
  const heights = wallFace().map(({ y }) => y), ground = vergeHeight(COAST.wall.lateral), above = heights.filter((y) => y > ground);
  assert.equal(heights.length - above.length, 1);
  assert.ok((above[0] ?? Infinity) - ground < 0.1);
  above.slice(1).forEach((y, i) => assert.ok(y > (above[i] ?? y) && y - (above[i] ?? 0) < 1, `${y} m`));
  assert.ok(Math.abs((heights.at(-1) ?? 0) - (LAND.terraceTop - COAST.wall.coping[1])) < 1e-9);
});

test('neighbouring pieces of the plaster wall share their points, and every point knows the height of the road beside it', () => {
  const wall = plasterWall(buildTrack(MIRAGE_COAST)), index = wall.getIndex(), foot = wall.getAttribute('aFoot'), along = wall.getAttribute('uv'), rows = Math.ceil((LAND.terracesTo - LAND.terracesFrom + 2) / COAST.wall.step), points = wallFace().length;
  assert.ok(index);
  const uses = new Map<number, number>();
  for (let i = 0; i < rows * (points - 1) * 6; i++) uses.set(index.getX(i), (uses.get(index.getX(i)) ?? 0) + 1);
  assert.equal(uses.size, (rows + 1) * points);
  for (let i = 0; i < foot.count; i += 37) assert.ok(Math.abs(foot.getX(i) - roadLift(along.getY(i))) < 1e-4);
});
