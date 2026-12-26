import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { FORK_MARKS, goreSpread } from './fork-marks.ts';
import { LEAVING_LINE, leavingLines } from './old-lines.ts';
import { waysOf } from './way-deck.ts';

const track = buildTrack(MIRAGE_COAST), leaving = leavingLines(track), { gore } = waysOf(track), share = (station: number, lateral: number): number => leaving(station, lateral)[0];

test('the old lines that would cross the new way leave, all others stay', () => {
  for (const lateral of [FORK_MARKS.old, 2.3]) assert.equal(share(1290, lateral), 1, `${lateral}`);
  assert.equal(share(1262, -2.3), 1);
  for (const station of [0, 600, 1150, 1185, 1345, 1800, 2400]) for (const lateral of [6.6, 2.3, -2.3, -6.6]) assert.equal(share(station, lateral), 0, `${station} ${lateral}`);
  for (let station = 1190; station < 1345; station += 3) assert.equal(share(station, -6.6), 0, 'the right edge line belongs to the old way');
});

test('a line leaves exactly where the way of the bridge begins', () => {
  for (let along = 1262; along <= SKY.nose; along += 2) {
    const { station, at } = gore(along), line = at - goreSpread(track, along);
    for (const lateral of [2.3, -2.3]) if (station > 1252 && Math.abs(lateral - line) > 0.3) assert.equal(share(station, lateral), lateral > line ? 1 : 0, `${station} ${lateral} beside ${line}`);
  }
});

test('the edge line comes back where the new line of the bridge way meets it, and everything has left before the car arrives', () => {
  const meets = gore(SKY.nose).station + FORK_MARKS.gore.back;
  assert.equal(share(meets, FORK_MARKS.old), 0);
  assert.equal(share(meets - 6, FORK_MARKS.old), 1);
  for (let station = 1196; station < 1335; station += 5) {
    const lock = leaving(station, FORK_MARKS.old)[1];
    assert.ok(lock > FORK_MARKS.wave.trigger && lock < station, `${station} ${lock}`);
  }
  assert.ok(!/NaN|undefined/.test(LEAVING_LINE.body));
});
