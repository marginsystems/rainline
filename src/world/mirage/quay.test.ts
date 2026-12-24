import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { HARBOUR, harbourPlace, quayTop, quayWall } from './harbour.ts';
import { LAND } from './ground-plan.ts';
import { glslNumber } from './glsl.ts';
import { archEdge, QUAY, QUAY_PARS, quayFragment } from './quay.ts';

const wall = quayWall(buildTrack(MIRAGE_COAST));

test('the arches stand between the water and the top of the quay with stone around them', () => {
  const { arch, coping } = QUAY, tall = quayTop(0) - LAND.seaLevel;
  assert.ok(arch.sill > 0 && arch.spring + arch.half + arch.ring + coping.deep < tall, `${arch.spring + arch.half} ${tall}`);
  assert.ok(arch.half + arch.ring < arch.every / 2);
  assert.ok(archEdge(0, arch.spring) < 0 && archEdge(0, arch.sill - 0.1) > 0 && archEdge(arch.every / 2, arch.spring) > 0 && archEdge(0, arch.spring + arch.half + 0.1) > 0);
});

test('the wall counts its arches from its end beside the road and looks out to sea', () => {
  const { place } = harbourPlace(buildTrack(MIRAGE_COAST)), [x, z] = place(HARBOUR.lateral[0], 0);
  assert.ok(Math.abs(x * wall.along[0] + z * wall.along[1] - wall.start) < 1e-6);
  assert.ok(Math.abs(Math.hypot(...wall.along) - 1) < 1e-6 && Math.abs(Math.hypot(...wall.inland) - 1) < 1e-6);
  assert.ok(Math.abs(wall.along[0] * wall.inland[0] + wall.along[1] * wall.inland[1]) < 1e-6);
});

test('across the bay the stones melt into one tone that is as bright as the wall up close', () => {
  const { joint, melt } = QUAY;
  assert.ok(melt.to - melt.from > 0.1 && melt.joint > joint && melt.joint < 1);
  assert.match(quayFragment(wall), /float quayFar = smoothstep\(/);
});

test('the shader of the wall holds plain numbers only', () => {
  for (const source of [QUAY_PARS, quayFragment(wall)]) assert.doesNotMatch(source, /undefined|NaN|Infinity|\[object/);
});

test('at night the street in front of every terrace lights its wall from the foot up', () => {
  const source = quayFragment(wall);
  assert.equal(wall.terraces.length, HARBOUR.rows.length - 1);
  wall.terraces.forEach(({ foot, top }, i) => {
    const below = i === 0 ? wall.top : wall.terraces[i - 1]?.top ?? 0;
    assert.ok(top - foot > 4 && Math.abs(foot - below) < 0.5, `${i}: ${foot} to ${top}, the one below ends at ${below}`);
    assert.ok(source.includes(`vMirage.y < ${glslNumber(top + QUAY.above)} ? ${glslNumber(foot)}`));
  });
  assert.match(source, /uTurn \* \(vec3/);
});
