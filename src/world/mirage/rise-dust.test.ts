import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { nightShare, TURN } from '../../../sim/mirage/world.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { createMirageUniforms } from './finish.ts';
import { coarseLocator } from './ground-plan.ts';
import { LAND_LOOK, type LandNote } from './land.ts';
import type { LandmarkView } from './landmarks.ts';
import { puffAt } from './launch-puffs.ts';
import { SMOKE } from './launch-smoke.ts';
import { openPack } from './pack.ts';
import { breaksAt, buildRiseDust, createDustClock, planRiseDust, RISE_DUST, TAKES } from './rise-dust.ts';
import { RUMBLE } from './rumble.ts';
import { riseLift } from './turning.ts';

await MeshoptDecoder.ready;

const track = buildTrack(MIRAGE_COAST), clouds = planRiseDust(track), towers = clouds.slice(0, RISE_DUST.feet.length), street = clouds.slice(RISE_DUST.feet.length), FRAME = 1 / 60;
const view = (night: number, dt = FRAME): LandmarkView => ({ dt, lap: 1, station: 0, speed: 54, night, dusk: 0, shelter: 0, eye: new THREE.Vector3(), car: new THREE.Vector3() });

test('every cloud lies on the real hill, at the foot of a tower', () => {
  const file = readFileSync(`public/${LAND_LOOK.file}`), land = openPack<LandNote>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder), { half, cells, low, high } = land.note, packed = land.part('vertices');
  const { positions } = planCity(track).walls, WIDE = 14, NEAR = 9;
  for (const [x, ground, z, tall] of RISE_DUST.feet) {
    let nearest = Number.POSITIVE_INFINITY, level = 0, top = 0;
    for (let at = 0; at < packed.length; at += 4) {
      const metres = Math.hypot((packed[at] ?? 0) * half * 2 / cells - half - x, (packed[at + 2] ?? 0) * half * 2 / cells - half - z);
      if (metres < nearest) {
        nearest = metres;
        level = low + (packed[at + 1] ?? 0) / 65535 * (high - low);
      }
    }
    for (let at = 0; at < positions.length; at += 3) if (Math.hypot((positions[at] ?? 0) - x, (positions[at + 2] ?? 0) - z) < WIDE) top = Math.max(top, positions[at + 1] ?? 0);
    assert.ok(nearest < NEAR && Math.abs(level - ground) < 5, `${x}, ${z}: the hill is at ${level.toFixed(1)}, ${nearest.toFixed(1)} m away`);
    assert.ok(Math.abs(top - ground - tall) < 5, `${x}, ${z}: the tower is ${(top - ground).toFixed(1)} m tall`);
  }
});

test('the ground breaks open when the roof comes through, not before', () => {
  const [sooner] = RISE_DUST.burst.born;
  for (const [i, { at, breaks, puffs }] of towers.entries()) {
    const tall = RISE_DUST.feet[i]?.[3] ?? 0, station = TURN.nightFrom + breaks * (TURN.nightTo - TURN.nightFrom), eye = sampleAt(track, Math.round(station)), away = Math.hypot(at[0] - eye.x, at[2] - eye.z);
    assert.ok(-riseLift(breaks, away) < tall + 1 && -riseLift(breaks - 0.03, away) > tall - 1, `${at[0]}: ${riseLift(breaks, away)}`);
    assert.ok(breaks > 0.1 && breaks < 0.6 && puffs.length === RISE_DUST.burst.count + RISE_DUST.veil.count);
    assert.ok(puffs.every(({ born }) => born >= breaks * TAKES + sooner && born < breaks * TAKES + 1));
  }
  assert.equal(breaksAt(track, [0, 0, 0], 0), 1);
});

test('the dust never hides the lanes in front of the car', () => {
  const locate = coarseLocator(track), CAR = 3, LANES = 6;
  for (const { at, puffs } of clouds) for (const puff of puffs) for (let age = 0.1; age < puff.life; age += 0.2) {
    const place = puffAt(puff, puff.born + age, [...SMOKE.wind]);
    assert.ok(place);
    const [x, y, z] = place.at, { station, lateral } = locate(at[0] + x, at[2] + z), under = at[1] + y - place.size / 2 - roadLift(station);
    if (under < CAR) assert.ok(Math.abs(lateral) - place.size / 2 > LANES, `${at.map(Math.round).join(' ')} at ${age.toFixed(1)} s: ${lateral.toFixed(1)} m beside the road, ${place.size.toFixed(1)} m wide, ${under.toFixed(1)} m high`);
  }
  assert.ok(street.length > 5);
});

test('the dust keeps up with the towers at any speed and settles in its own time', () => {
  for (const pace of [18, 54, 90]) {
    const clock = createDustClock();
    let now: number | null = null, station: number = TURN.nightFrom - 20;
    for (; station < TURN.nightTo; station += pace * FRAME) now = clock(nightShare(station), FRAME);
    assert.ok(now !== null && Math.abs(now - TAKES) < 0.12, `${pace}: ${now}`);
    clock(1, FRAME);
    const before = clock(1, FRAME) ?? 0;
    assert.ok(Math.abs((clock(1, 0.5) ?? 0) - before - 0.5) < 1e-9);
  }
  const waiting = createDustClock();
  waiting(0, FRAME);
  const first = waiting(0.1, FRAME) ?? 0, later = waiting(0.1, 1) ?? 0;
  assert.ok(Math.abs(later - first - RISE_DUST.idle) < 1e-9);
  assert.equal(waiting(0, FRAME), null);
  assert.equal(waiting(1, FRAME), null);
});

test('a jump along the lap starts the dust again where the car lands', () => {
  const clock = createDustClock();
  assert.ok(Math.abs((clock(0.5, FRAME) ?? 0) - TAKES / 2) < 1e-9);
  for (let night = 0.5; night < 1; night += FRAME / TAKES) clock(night, FRAME);
  assert.ok((clock(1, 1) ?? 0) > TAKES);
  assert.ok(Math.abs((clock(0.4, FRAME) ?? 0) - TAKES * 0.4) < 1e-9);
  assert.equal(clock(1, FRAME), null);
  assert.equal(clock(0, FRAME), null);
});

test('nothing is drawn before the rise, after the dust has settled or after a restart', () => {
  const { group, update } = buildRiseDust({ track, shared: createMirageUniforms() }), shown = (): number => group.children.filter(({ visible }) => visible).length;
  assert.equal(group.children.length, clouds.length);
  update(view(0));
  assert.equal(shown(), 0);
  for (let night = 0; night < 1; night += FRAME / TAKES) update(view(night));
  assert.equal(shown(), clouds.length);
  update(view(1, 8));
  assert.equal(shown(), 0);
  update(view(0));
  update(view(RUMBLE.begins * 2));
  update(view(0));
  assert.equal(shown(), 0);
});
