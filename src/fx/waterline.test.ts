import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCraft, craftParts, FLOAT, stepBoat } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL, SKY } from '../../sim/mirage/sky-way.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { cutsAt, lineIndex, WATERLINE, WATERLINE_GLSL } from './waterline.ts';

const { sponson, keel } = WATERLINE.lines, PLANING = FLOAT.rides[1], TRIM = -FLOAT.bow;

test('at its planing height the hull runs on the rear half of its sponsons and on most of its keel', () => {
  const tips = cutsAt(sponson, PLANING, TRIM, 0, 1), belly = cutsAt(keel, PLANING, TRIM, 0, 1);
  assert.ok(tips > sponson.tail + 1.5 && tips < 1.2, `${tips}`);
  assert.ok(belly > 0.6 && belly < 1.8, `${belly}`);
  assert.ok(WATERLINE.piles > 0 && WATERLINE.piles < 0.08);
});

test('the place where the hull cuts the water is where its lowest line meets the water that piles up before it', () => {
  const place = new THREE.Vector3(), turned = new THREE.Euler(0, 0, 0, 'YXZ');
  for (const line of [sponson, keel]) for (const high of [-0.02, 0.06, 0.14, 0.22]) for (const pitch of [-0.13, -0.09, -0.05]) for (const roll of [-0.05, 0, 0.05]) for (const side of [-1, 1]) {
    const at = cutsAt(line, high, pitch, roll, side), bent = line.deep + Math.max(0, at - line.knee) * line.rise;
    if (at <= line.tail || at >= line.nose) continue;
    place.set(line.aside * side, line.deep, at).applyEuler(turned.set(pitch, 0, roll));
    assert.ok(Math.abs(high + place.y + (bent - line.deep) - WATERLINE.piles) < 1e-9, `${high} ${pitch} ${roll} ${place.y}`);
  }
});

test('the hull cuts the water further forward the deeper it lies, further back the higher it skips, and never beyond its ends', () => {
  for (const line of [sponson, keel]) {
    let before = Infinity;
    for (let high = -0.5; high < 0.7; high += 0.02) {
      const at = cutsAt(line, high, TRIM, 0, 1);
      assert.ok(at <= before && at >= line.tail && at <= line.nose);
      before = at;
    }
    assert.equal(cutsAt(line, -0.5, TRIM, 0, 1), line.nose);
    assert.equal(cutsAt(line, 0.7, TRIM, 0, 1), line.tail);
    assert.ok(Number.isFinite(cutsAt(line, 0.1, 0, 0, 1)) && Number.isFinite(cutsAt(line, 0.1, 0.2, 0, 1)));
  }
  assert.ok(cutsAt(sponson, PLANING, TRIM, 0.08, 1) < cutsAt(sponson, PLANING, TRIM, 0.08, -1));
});

test('at full speed the boat runs over the flat sea the player sees: keel in, sponsons on it, bow and sills clear, and never still', () => {
  const [, bowUp, bowOut] = CRAFT_PLACES.bow, sill = 0.13, dt = 1 / 120;
  for (const boosting of [false, true]) for (const lateral of [-12, 0, 12]) {
    const craft = createCraft(), place = { along: SKY.splashes + 20, lateral, speed: boosting ? FLOAT.boost : FLOAT.speed, drift: 0 }, pitches: number[] = [];
    Object.assign(craft, { kind: 'boat', y: SEA_LEVEL + PLANING, afloat: 1, pitch: TRIM });
    while (place.along < SKY.slipFrom) {
      craftParts(place.along, craft.parts);
      stepBoat(craft, place, 0, Number.NEGATIVE_INFINITY, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: boosting }, boosting, dt);
      place.along += place.speed * dt;
      const high = craft.y - SEA_LEVEL, lift = -Math.sin(craft.pitch), at = `${lateral} ${place.along.toFixed(0)} ${high.toFixed(2)}`;
      pitches.push(craft.pitch);
      assert.ok(high + keel.deep + keel.tail * lift < -0.05, `the keel leaves the water ${at}`);
      assert.ok(high + sponson.deep > -0.17 && high + sponson.deep < 0.15, `sponsons ${at}`);
      assert.ok(high + sill + keel.tail * lift > -0.06 && high + bowUp + bowOut * lift > 0.3, `sills and bow ${at}`);
    }
    const swing = (Math.max(...pitches) - Math.min(...pitches)) * 180 / Math.PI;
    assert.ok(swing > 1.2 && swing < 3, `${swing}`);
  }
});

test('the shader knows the same lines', () => {
  assert.deepEqual([lineIndex('sponson'), lineIndex('keel')], [0, 1]);
  assert.match(WATERLINE_GLSL, /cutsAt/);
  assert.doesNotMatch(WATERLINE_GLSL, /undefined|NaN|\[object/);
});
