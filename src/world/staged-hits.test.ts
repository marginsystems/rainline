import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, followTrack, moveAlongTrack } from '../../sim/car.ts';
import { wrapAngle } from '../../sim/math.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { createRivals } from '../../sim/mirage/rivals.ts';
import { RoadContacts } from '../../sim/mirage/road-contacts.ts';
import { buildTrack, sampleAt } from '../../sim/track.ts';
import { STAGED_HITS, STAGED_LOOKS, type StagedKind } from '../capture-mode.ts';
import { createStagedHits, STAGED } from './staged-hits.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, PACE = 42;

function film(kind: StagedKind, after: number, seconds: number, seat = 0, lost = 0) {
  const car = createCar(track), field = createRivals(track), staged = createStagedHits({ kind, seat, after, every: 0 }), rival = field.rivals[seat];
  assert.ok(rival);
  moveAlongTrack(car, track, 1880);
  field.reset(car.distance, PACE);
  rival.distance -= lost;
  const contacts = new RoadContacts(() => ({
    track, traffic: null, rivals: field, bodyY: null,
    advance: (player, dt) => {
      staged.step(field, player, dt);
      field.step({ distance: player.distance, lateral: player.lateral, speed: player.speed }, null, dt);
    },
  }));
  let time = 0, hitAt = 0, force = 0, turned = 0, closest = 99, flew = false;
  while (time < seconds) {
    if (hitAt === 0) {
      const { tx, tz, nx, nz } = sampleAt(track, car.trackIndex), aside = -car.lateral * 1.5;
      Object.assign(car, { yaw: car.yaw + wrapAngle(Math.atan2(tx, tz) - car.yaw) * 0.2, yawRate: 0, vx: tx * PACE + nx * aside, vz: tz * PACE + nz * aside });
    }
    car.x += car.vx * STEP;
    car.z += car.vz * STEP;
    car.yaw += car.yawRate * STEP;
    contacts.step(car, STEP);
    followTrack(car, track, car.trackIndex);
    car.speed = Math.hypot(car.vx, car.vz);
    time += STEP;
    const taken = contacts.take();
    staged.seen(taken);
    if (taken.bump && taken.bump.rival === rival && hitAt === 0) hitAt = time;
    force = Math.max(force, taken.bump?.closing ?? 0);
    turned = Math.max(turned, rival.loose?.most ?? 0);
    if (time < after + STAGED.settleSeconds - 2 * STEP) flew ||= rival.airborne;
    if (time < after) closest = Math.min(closest, Math.abs(rival.distance - car.distance));
  }
  return { hitAt, force, turned, closest, flew, along: rival.distance - car.distance };
}

test('each staged hit lands about a second after its cue, and only the hard ones spin the rival', () => {
  for (const kind of STAGED_HITS) {
    const { hitAt, force, turned } = film(kind, 0.5, 4);
    assert.ok(hitAt > 0.5 + STAGED.settleSeconds && hitAt < 0.5 + STAGED.settleSeconds + 1, `${kind} at ${hitAt}`);
    assert.ok(force > 0.5, `${kind} ${force}`);
    assert.equal(turned > 1.4, kind !== 'rub', `${kind} turned ${turned}`);
  }
});

test('a rival that was left far behind is put in place without flying over the hills', () => {
  for (const kind of STAGED_HITS) {
    const { hitAt, flew } = film(kind, 0.5, 3, 0, 140);
    assert.ok(hitAt > 0.5 + STAGED.settleSeconds && !flew, `${kind} at ${hitAt}`);
  }
});

test('nothing is moved before the cue', () => {
  assert.ok(film('quarter', 2, 1.5).closest > 5);
});

test('each of the three rivals can be brought ahead of the player or beside, without a hit', () => {
  for (const seat of [0, 1, 2]) {
    for (const kind of STAGED_LOOKS) {
      const { hitAt, along } = film(kind, 0.5, 2.5, seat);
      assert.equal(hitAt, 0, `${kind} ${seat}`);
      assert.ok(Math.abs(along - STAGED.moves[kind].along) < 0.6, `${kind} ${seat}: ${along}`);
    }
  }
});
