import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { acrossMain, DIVIDER, dividerSpots, oldBarrier, onMain, wallOutline } from './divider.ts';
import { besideMain, railOn, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), ways = waysOf(main), spots = dividerSpots(main);

test('the divider follows the middle of the gore and runs on to the old barrier', () => {
  const { pieces } = DIVIDER.joins;
  spots.slice(0, -pieces).forEach(({ station, lateral, half, tall }) => {
    const gore = ways.gore(ways.sky.fromMain(station));
    assert.ok(Math.abs(gore.at - lateral) < 0.02 && half <= gore.half + 1e-6 && tall >= DIVIDER.tall[0] && tall <= DIVIDER.tall[1]);
  });
  const last = spots.at(-1), nose = spots.at(-1 - pieces);
  assert.ok(last && nose);
  assert.ok(Math.abs(nose.station - ways.sky.toMain(SKY.nose)) < 0.01);
  assert.ok(Math.abs(last.lateral - oldBarrier(main, last.station)) < 1e-9 && last.station - nose.station < 10);
  assert.ok(Math.abs((last.station - DIVIDER.joins.from) / DIVIDER.joins.metres % 1) < 1e-6);
  for (const { station, lateral, half } of spots.slice(-pieces)) {
    const along = ways.sky.fromMain(station), rail = besideMain(main, along, -railOn(main, along, -1)).lateral;
    assert.ok(lateral + half < rail + 0.02, `${station}: ${lateral + half} against ${rail}`);
  }
});

test('its foot is as wide as the gore, its top is narrow, and its ends face the driver', () => {
  const [first] = spots;
  assert.ok(first);
  const outline = wallOutline(first), across = outline.map(([x]) => x), up = outline.map(([, y]) => y);
  assert.deepEqual([Math.max(...across), Math.min(...across), Math.max(...up)], [first.half, -first.half, first.tall]);
  const [x, y, z] = onMain(main, first.station, first.lateral), found = locate(main, x, z, Math.round(first.station / main.spacing)), [ax, , az] = acrossMain(main, first.station);
  assert.ok(Math.abs(found.progress - first.station) < 0.02 && Math.abs(found.lateral - first.lateral) < 0.01 && y === 0);
  assert.ok(Math.abs(Math.hypot(ax, az) - 1) < 1e-9);
});
