import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { LAND } from './ground-plan.ts';
import { TERRACE_WALL, terraceWallOutline, terraceWalls, terraceWallSteps } from './terrace-wall.ts';
import { terraceProfile, VINEYARD } from './vineyard.ts';

const ENDS = [[TERRACE_WALL.stations[0], LAND.terracesFrom - 1], [TERRACE_WALL.stations[1], LAND.terracesTo + 1]] as const;

test('a stepped wall covers the open side of the vineyard at both ends, from the road to the last row', () => {
  for (const [station, edge] of ENDS) {
    const steps = terraceWallSteps(station);
    assert.equal(steps.length, VINEYARD.steps + 1);
    steps.slice(1).forEach((step, i) => assert.equal(step.from, steps[i]?.to));
    for (const { lateral, y } of terraceProfile(edge)) {
      const step = steps.find(({ from, to }) => lateral >= from && lateral <= to) ?? steps[steps.length - 1];
      assert.ok(step && y < step.top + TERRACE_WALL.slab.high, `${station}: earth at ${lateral.toFixed(1)} m stands ${y.toFixed(2)} high`);
    }
  }
});

test('the wall climbs with the rows and stays close above them', () => {
  for (const [station, edge] of ENDS) {
    const steps = terraceWallSteps(station), profile = terraceProfile(edge);
    steps.slice(1).forEach(({ from, to, top }, i) => {
      assert.ok(top > (steps[i]?.top ?? 0), `step ${i}`);
      const highest = Math.max(...profile.filter(({ lateral }) => lateral >= from && lateral <= to).map(({ y }) => y));
      assert.ok(top - highest < 0.8, `step ${i} stands ${(top - highest).toFixed(2)} over the earth`);
    });
  }
});

test('the wall touches the first and the last row and begins at the foot of the plaster wall', () => {
  for (const [station, edge] of ENDS) assert.ok(Math.abs(station - edge) < TERRACE_WALL.thick / 2);
  const [first, second] = terraceWallOutline(TERRACE_WALL.stations[0]);
  assert.deepEqual(first, { lateral: TERRACE_WALL.from, y: TERRACE_WALL.foot });
  assert.ok(second && second.lateral > 45);
});

test('both walls are one piece that stands on the road and has stones of one size', () => {
  const metres = 2.1, made = terraceWalls(buildTrack(MIRAGE_COAST), metres), position = made.getAttribute('position'), uv = made.getAttribute('uv');
  made.computeBoundingBox();
  assert.ok(Math.abs((made.boundingBox?.min.y ?? 0) - (Math.min(...TERRACE_WALL.stations.map(roadLift)) + TERRACE_WALL.foot)) < 1e-3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    const area = b.fromBufferAttribute(position, i + 1).sub(a.fromBufferAttribute(position, i)).cross(c.fromBufferAttribute(position, i + 2).sub(a)).length();
    const [[u, v], [ux, vx], [uy, vy]] = [0, 1, 2].map((k) => [uv.getX(i + k), uv.getY(i + k)]) as [[number, number], [number, number], [number, number]], skin = Math.abs((ux - u) * (vy - v) - (vx - v) * (uy - u)) * metres * metres;
    assert.ok(Math.abs(area - skin) < 1e-3 * Math.max(1, area), `triangle ${i / 3}`);
  }
});
