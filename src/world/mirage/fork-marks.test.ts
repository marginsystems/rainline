import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { shoreOf } from './fork-apron.ts';
import { FORK_MARKS, forkMarks } from './fork-marks.ts';
import { DECK, nearestOn, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), ways = waysOf(main), shore = shoreOf(main);

test('the new markings lie face up on the road and keep off the divider', () => {
  const marks = forkMarks(main), position = marks.getAttribute('position'), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  assert.ok(position.count > 600 && position.count % 6 === 0);
  let aside = 0;
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    assert.ok(b.cross(c).y >= -1e-9, `${i}`);
    const { progress, lateral } = nearestOn(main, a.x, a.z, FORK_MARKS.edge.from - 20, SKY.nose + 40), along = ways.sky.fromMain(progress);
    assert.ok(Math.abs(lateral) < DECK.road + 0.05 || (along < shore && lateral > 0 && lateral < DECK.street.kerb + 0.05), `${progress} ${lateral}`);
    if (lateral > DECK.road + 1) aside++;
    if (along < FORK_MARKS.hatch.ends || along > SKY.nose) continue;
    const { at, half } = ways.gore(along);
    assert.ok(Math.abs(lateral - at) > half - 0.12, `${along}: ${lateral - at}`);
  }
  assert.ok(aside > 6, `${aside} corners on the asphalt before the joint`);
});

test('the paint comes with the wave, from the car outwards', () => {
  const marks = forkMarks(main), locks = [...marks.getAttribute('aLock').array];
  assert.ok(Math.min(...locks) >= FORK_MARKS.wave.trigger && Math.max(...locks) < FORK_MARKS.wave.trigger + 120);
});
