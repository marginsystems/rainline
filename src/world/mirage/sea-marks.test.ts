import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { channelHalf, SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { LANDMARKS } from './landmarks.ts';
import { lineAway, seaLine } from './sea-line.ts';
import { hullHalf, lampHeight } from './sea-mark-shapes.ts';
import { buildSeaMarks, lampPlace, MARK_FRAGMENT, MARK_PARS, MARK_VERTEX, markKey, markLean, markMatrix, planMarks, SEA_MARKS } from './sea-marks.ts';

const track = buildTrack(MIRAGE_COAST), line = seaLine(track), marks = planMarks(track), of = (...kinds: readonly string[]) => marks.filter(({ kind }) => kinds.includes(kind));

test('the marks come in pairs, one left and one right of the way, and lead from the air down to the mouth of the ramp', () => {
  for (let i = 0; i < marks.length; i += 2) assert.ok(marks[i]?.along === marks[i + 1]?.along && marks[i]?.side === 1 && marks[i + 1]?.side === -1);
  const gates = of('cross').map(({ along }) => along), buoys = of('can', 'cone').map(({ along }) => along);
  assert.equal(gates.length, 2);
  assert.ok(Math.min(...gates) > SKY.crosses && Math.max(...gates) < SKY.splashes);
  assert.ok(buoys.length === 6 && Math.min(...buoys) > SKY.splashes);
  assert.ok(Math.max(...buoys) < SKY.slipFrom && Math.max(...buoys) > SKY.slipFrom - 25);
});

test('red cans stand on the left and green cones on the right, as at the mouth of a harbour', () => {
  assert.ok(of('can').every(({ side }) => side === 1) && of('cone').every(({ side }) => side === -1));
  const [red, green] = [SEA_MARKS.coat.can, SEA_MARKS.coat.cone];
  assert.ok(red[0] > red[1] * 4 && green[1] > green[0] * 3);
  for (const coat of Object.values(SEA_MARKS.coat)) assert.ok(Math.max(...coat) < 0.4);
});

test('a string of small floats ties the marks together and keeps clear of them', () => {
  const beads = of('bead'), left = beads.filter(({ side }) => side === 1);
  assert.ok(left.length > 15 && left.length < 40);
  assert.ok(Math.min(...beads.map(({ along }) => along)) > SKY.slipFrom - 90, 'the open bay stays free of floats');
  for (const bead of beads) for (const mark of of('cross', 'can', 'cone')) assert.ok(Math.hypot(bead.x - mark.x, bead.z - mark.z) > 3, `${bead.along} ${mark.along}`);
});

test('nothing solid stands in the channel, however far a mark leans', () => {
  const { roll, pitch } = SEA_MARKS.sway;
  for (const { kind, along, x, z } of marks) {
    const tall = kind === 'bead' ? 0.4 : lampHeight(kind), lean = (SEA_MARKS.lean + roll[0] + pitch[0]) * tall, room = lineAway(line, x, z, SKY.leaps, SKY.closes) - channelHalf(along);
    assert.ok(room > hullHalf(kind) + 0.2, `${kind} at ${along}: ${room}`);
    assert.ok(room > lean, `${kind} at ${along} leans ${lean} into ${room}`);
  }
});

test('the light of a mark stays in its lantern while the mark sways', () => {
  const place = new THREE.Vector3(), foot = new THREE.Vector3();
  let moved = 0;
  for (const mark of of('cross', 'can', 'cone')) {
    if (mark.kind === 'bead') continue;
    const high = lampHeight(mark.kind), [roll, pitch] = markLean(mark), at = [0, 0.7, 1.9, 3.3].map((seconds) => lampPlace(mark, seconds, place).clone());
    foot.set(mark.x, SEA_LEVEL, mark.z);
    for (const spot of at) assert.ok(Math.abs(spot.distanceTo(foot) - high) < 0.35);
    assert.ok(Math.hypot(roll, pitch) <= SEA_MARKS.lean && Math.hypot(roll, pitch) > SEA_MARKS.lean * 0.3);
    assert.ok(markKey(mark) >= 0 && markKey(mark) < 1);
    moved = Math.max(moved, (at[0] ?? place).distanceTo(at[2] ?? place));
  }
  assert.ok(moved > 0.05);
});

test('the marks are one of the landmarks and their shader text is whole', () => {
  assert.ok(LANDMARKS.includes(buildSeaMarks));
  for (const text of [MARK_VERTEX.declare, MARK_VERTEX.body, MARK_PARS, MARK_FRAGMENT]) assert.doesNotMatch(text, /undefined|NaN|\[object/);
  assert.equal(markMatrix({ x: 3, z: 4, yaw: 1 }).elements[13], -7);
});
