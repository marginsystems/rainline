import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { besideLine, clearOfLine, lineAway, SEA_ROOM, seaLine } from './sea-line.ts';

const main = buildTrack(MIRAGE_COAST), line = seaLine(main);

test('the line over the water is worked out once and measured from its middle', () => {
  assert.equal(seaLine(main), line);
  for (const lateral of [-20, 12]) {
    const { x, z } = besideLine(line, SKY.splashes + 40, lateral);
    assert.ok(Math.abs(lineAway(line, x, z, SKY.dives, SKY.closes) - Math.abs(lateral)) < 0.6);
  }
});

test('the kept room is wide where the craft comes down and floats, and open under the high flight', () => {
  const [, sea] = SEA_ROOM;
  assert.ok(sea && sea.from <= 1700 && sea.to >= SKY.wheels && sea.metres >= 34);
  const near = besideLine(line, SKY.splashes, 30), far = besideLine(line, SKY.splashes, 37), below = besideLine(line, (SKY.leaps + SKY.dives) / 2, 0);
  assert.ok(!clearOfLine(line, near.x, near.z) && clearOfLine(line, far.x, far.z) && clearOfLine(line, below.x, below.z));
});
