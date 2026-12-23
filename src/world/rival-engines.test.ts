import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../../sim/coastline/drive.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { createRivals } from '../../sim/mirage/rivals.ts';
import { buildTrack } from '../../sim/track.ts';
import { createRivalEngine, RIVAL_ENGINE } from './rival-engines.ts';
import { createRivalVoices } from './rival-voices.ts';

const track = buildTrack(MIRAGE_COAST), FRAME = 1 / 60, TOP = 60;

function bench() {
  const field = createRivals(track), [rival] = field.rivals, [voice] = createRivalVoices().engines, engine = createRivalEngine();
  assert.ok(rival && voice);
  const { body } = rival;
  const at = (speed: number): void => {
    body.vx = Math.sin(body.yaw) * speed;
    body.vz = Math.cos(body.yaw) * speed;
    engine.run(rival, voice, FRAME);
  };
  const settled = (speed: number): number => {
    for (let i = 0; i < 120; i++) at(speed);
    return voice.loud;
  };
  return { field, rival, voice, engine, at, settled };
}

test('an engine climbs through its gears as the car speeds up, without a jump in its sound', () => {
  const { voice, at } = bench(), steps = 600;
  let before = 0, loud = 0, shifts = 0, jump = 0, falling = false;
  for (let i = 0; i < steps; i++) {
    at(TOP * i / steps);
    if (voice.rate < before && !falling) shifts += 1;
    falling = voice.rate < before;
    jump = Math.max(jump, Math.abs(voice.loud - loud));
    before = voice.rate;
    loud = voice.loud;
  }
  assert.equal(shifts, CAR.gearTopSpeeds.filter((top) => top < TOP).length);
  assert.ok(jump < 0.1, `${jump}`);
  assert.ok(voice.rate > RIVAL_ENGINE.rate[0] && voice.rate <= RIVAL_ENGINE.rate[1]);
});

test('an engine is loud on the gas, quieter on the brakes, revs when the wheels spin and drowns in the sea', () => {
  const { field, rival, voice, engine, settled } = bench(), gas = settled(45), cruising = voice.rate;
  rival.braking = true;
  const brakes = settled(45);
  assert.ok(brakes < gas * 0.6 && brakes > 0, `${brakes} ${gas}`);
  assert.ok(settled(0) < gas * 0.6);
  rival.braking = false;
  field.letLoose(rival, 1.4, true);
  assert.ok(rival.loose);
  rival.loose.phase = 'gather';
  settled(4);
  assert.ok(voice.rate > cruising, `${voice.rate} ${cruising}`);
  rival.sunk = true;
  assert.ok(settled(4) < 0.001);
  rival.sunk = false;
  settled(45);
  engine.stop(voice);
  assert.equal(voice.loud, 0);
});

test('an engine that goes under on the gas only gets quieter, and comes back without a jump', () => {
  const { rival, voice, at, settled } = bench(), gas = settled(45);
  rival.sunk = true;
  let last = gas;
  for (let i = 0; i < 120; i++) {
    at(45);
    assert.ok(voice.loud <= last && last - voice.loud < gas * 0.35, `${i}: ${last} to ${voice.loud}`);
    last = voice.loud;
  }
  assert.ok(last < 0.001);
  rival.sunk = false;
  for (let i = 0; i < 120; i++) {
    at(45);
    assert.ok(voice.loud >= last && voice.loud - last < gas * 0.1, `${i}: ${last} to ${voice.loud}`);
    last = voice.loud;
  }
  assert.ok(Math.abs(last - gas) < 0.001);
});
