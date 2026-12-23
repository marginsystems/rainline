import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, roadLift, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { beforeBoard, hangOn, LAUNCH_DAY, onLookout, planPoles, roadAt, ropeDrop } from './festa-plan.ts';
import { tileAt } from './place.ts';

const track = buildTrack(MIRAGE_COAST), HALF = 13;
const on = (station: number, lateral: number): readonly [number, number] => {
  const { x, z } = tileAt(track, { station, lateral, y: 0, size: [1, 1, 1] });
  return [x, z];
};

test('every pole stands outside the wall the car slides along, with room to the next one', () => {
  const { hill, bay, mast } = LAUNCH_DAY.poles, poles = planPoles();
  for (const lateral of [hill, bay, mast]) assert.ok(Math.abs(lateral) > WIDTH.wall + 0.4, String(lateral));
  poles.forEach((a, i) => { for (const b of poles.slice(i + 1)) assert.ok(a.side !== b.side || Math.abs(a.station - b.station) >= 8, `${a.station} and ${b.station}`); });
});

test('a rope sags between its masts and a cloth hangs along it', () => {
  const sag = 0.8, wide = 10, hang = hangOn(wide, HALF, sag);
  assert.ok(Math.abs(ropeDrop(-HALF, HALF, sag)) < 1e-9 && Math.abs(ropeDrop(HALF, HALF, sag)) < 1e-9 && Math.abs(ropeDrop(0, HALF, sag) - sag) < 1e-9);
  for (const x of [-5, -2, 0, 3, 5]) {
    const share = x / wide + 0.5;
    assert.ok(Math.abs(hang.end + hang.sag * 4 * share * (1 - share) - ropeDrop(x, HALF, sag)) < 1e-9, String(x));
  }
});

test('the hoarding looks at the road before the tunnel from outside the wall', () => {
  const { station, lateral, faces, size: [wide] } = LAUNCH_DAY.board, see = beforeBoard(track), [across, ahead] = see(...on(faces, 0)), own = see(...on(station, lateral));
  assert.ok(Math.abs(across) < 1e-6 && ahead > 80 && ahead < 140, `${across} ${ahead}`);
  assert.ok(Math.hypot(...own) < 1e-6);
  assert.ok(faces < station && station + wide < STATION.tunnelFrom && lateral - wide / 2 > WIDTH.wall + 2);
});

test('the lay-by is kept free between the road and its edge', () => {
  const { from, to } = LAUNCH_DAY.lookout;
  for (const station of [from, (from + to) / 2, to]) {
    assert.ok(onLookout(track, station, ...on(station, -15)));
    assert.ok(!onLookout(track, station, ...on(station, -10)) && !onLookout(track, station, ...on(station, 15)));
  }
  assert.ok(!onLookout(track, from - 20, ...on(from - 20, -15)));
});

test('the height of the road is the same one lap on', () => {
  assert.ok(Math.abs(roadAt(100) - roadLift(100)) < 1e-9);
  assert.ok(Math.abs(roadAt(-10) - roadAt(track.length - 10)) < 0.01);
});
