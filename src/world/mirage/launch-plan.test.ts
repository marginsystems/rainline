import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_METRES, JUMP, STATION } from '../../../sim/mirage/course.ts';
import { mod } from '../../../sim/math.ts';
import { actOf, climbAt, clockAt, flightAt, LAUNCH_CLOCK, LAUNCH_STATION, missionOf, poseAt, stepLaunch, type LaunchState } from './launch-plan.ts';

function drive(speed: number, from: number, to: number, frame = 1 / 60, lap = 1, before: LaunchState | null = null): readonly LaunchState[] {
  const seen: LaunchState[] = [];
  let state = before;
  for (let station = from; station < to; station += speed * frame) {
    state = stepLaunch(state, { dt: frame, lap, station: mod(station, COURSE_METRES), speed });
    seen.push(state);
  }
  return seen;
}

const passing = (seen: readonly LaunchState[], station: number): LaunchState => {
  const found = seen.find((moment) => moment.station >= station);
  assert.ok(found);
  return found;
};

test('the first lap sees a launch, the second a landing and the third a launch again', () => {
  assert.deepEqual([missionOf(0, 2585), missionOf(1, 40), missionOf(1, 1300), missionOf(2, 40), missionOf(2, 1300), missionOf(3, 1300)], [0, 0, 1, 1, 2, 3]);
  assert.deepEqual([0, 1, 2, 3, 4].map(actOf), ['stand', 'launch', 'land', 'launch', 'land']);
});

test('the ship leaves the ground as the car leaves the ramp, for slow and for fast drivers', () => {
  for (const speed of [24, 34, 46, 54, 65, 74]) {
    const seen = drive(speed, 1000, 1700), up = seen.find((moment) => poseAt(moment).climb > 0), lit = seen.find((moment) => poseAt(moment).thrust > 0);
    assert.ok(up && lit);
    assert.ok(up.station >= STATION.rampTo, `${speed} m/s started at ${up.station}`);
    assert.ok(up.station < STATION.rampTo + speed * 0.35, `${speed} m/s waited until ${up.station}`);
    assert.ok(lit.station >= LAUNCH_STATION.igniteFrom - 1 || (STATION.rampTo - lit.station) / speed < 1.7, `${speed} m/s lit at ${lit.station}`);
    assert.ok(poseAt(passing(seen, STATION.rampTo)).thrust > 0.6);
  }
});

test('arms and water start near the bridge and never before it', () => {
  const seen = drive(50, 1000, 1700), before = poseAt(passing(seen, 1268)), swinging = poseAt(passing(seen, 1335));
  assert.deepEqual([before.arms, before.water, before.thrust, before.vapour], [0, 0, 0, 1]);
  assert.ok(swinging.arms > 0.3 && swinging.water > 0.3);
  assert.equal(before.walkway, 1);
  assert.equal(poseAt(passing(drive(50, 700, 1200), 990)).walkway, 0);
});

test('every driver who clears the gap sees the ship rise in the air, its nose pass the tower after the landing and the ship leave the picture by the end of the bridge', () => {
  for (const speed of [JUMP.clears, 54, 65, 74]) {
    const seen = drive(speed, 1000, 1760), airborne = poseAt(passing(seen, STATION.rampTo + JUMP.metres)), landed = poseAt(passing(seen, STATION.rampTo + JUMP.metres + 30)), end = poseAt(passing(seen, STATION.spanTo));
    assert.ok(airborne.climb > 20 && landed.climb > 36, `${speed} m/s climb ${airborne.climb} and ${landed.climb}`);
    assert.ok(end.climb > 180 && end.climb < 420, `${speed} m/s climb ${end.climb}`);
    assert.ok(flightAt(end.climb).lean > 0.12);
  }
});

test('no step of the launch is a jump, whatever the frame rate', () => {
  for (const [frame, most] of [[1 / 144, 0.04], [1 / 60, 0.1], [1 / 24, 0.24]] as const) {
    const seen = drive(56, 1000, 1700, frame);
    for (const [i, moment] of seen.entries()) {
      const before = seen[i - 1];
      if (!before || before.clock < LAUNCH_CLOCK.armsAt) continue;
      const a = poseAt(before), b = poseAt(moment);
      for (const pick of ['arms', 'walkway', 'thrust', 'water', 'vapour'] as const) assert.ok(Math.abs(a[pick] - b[pick]) < most, `${pick} ${a[pick]} ${b[pick]}`);
      assert.ok(moment.clock - before.clock <= frame * (1 + LAUNCH_CLOCK.hurry) + 1e-6);
    }
  }
});

test('a paused game holds the launch still and a slow car keeps the engines waiting', () => {
  const seen = drive(50, 1000, 1520), last = seen.at(-1);
  assert.ok(last);
  assert.deepEqual(stepLaunch(last, { dt: 0, lap: 1, station: last.station, speed: 0 }), { mission: last.mission, clock: last.clock, lap: 1, station: last.station });
  let state = passing(drive(50, 1000, 1400), 1395);
  for (let i = 0; i < 600; i++) state = stepLaunch(state, { dt: 1 / 60, lap: 1, station: 1396, speed: 0 });
  assert.equal(poseAt(state).climb, 0);
  assert.ok(poseAt(state).thrust > 0.9);
});

test('ships change only inside the tunnel, also when the lap counter is a frame late', () => {
  const ended = drive(50, 1000, 2595).at(-1);
  assert.ok(ended);
  assert.equal(ended.mission, 1);
  const late = stepLaunch(ended, { dt: 0.016, lap: 1, station: 0.4, speed: 50 }), over = stepLaunch(late, { dt: 0.016, lap: 2, station: 1.2, speed: 50 });
  assert.deepEqual([late.mission, over.mission], [1, 1]);
  const beach = drive(50, 2, 420, 1 / 60, 2, over).at(-1);
  assert.ok(beach);
  assert.equal(beach.mission, 1);
  const city = drive(50, 422, 700, 1 / 60, 2, beach).at(-1);
  assert.ok(city);
  assert.deepEqual([city.mission, poseAt(city).booster, poseAt(city).ship], [2, false, false]);
});

test('the booster comes down on its legs while the car flies', () => {
  for (const speed of [36, 50, 68]) {
    const seen = drive(speed, 540, 1750, 1 / 60, 2), down = seen.find((moment) => moment.clock > LAUNCH_CLOCK.landStart && poseAt(moment).height === 0), first = seen.find((moment) => poseAt(moment).booster);
    assert.ok(down && first);
    assert.ok(down.station > STATION.rampTo && down.station < STATION.spanTo, `${speed} m/s landed at ${down.station}`);
    const at = poseAt(down);
    assert.deepEqual([at.legs, at.aside, at.ship, at.booster], [1, 0, false, true]);
    assert.equal(first.clock, LAUNCH_CLOCK.landStart);
    for (const [i, moment] of seen.entries()) if (moment !== first && poseAt(moment).booster) assert.ok(Math.abs(poseAt(moment).height - poseAt(seen[i - 1] ?? moment).height) < 4.5, `${speed} m/s at ${moment.station}`);
  }
});

test('a start in the middle of a lap finds the launch where it belongs', () => {
  const far = stepLaunch(null, { dt: 0, lap: 1, station: 1800, speed: 50 });
  assert.ok(Math.abs(far.clock - (1800 - STATION.rampTo) / LAUNCH_CLOCK.usual) < 0.01);
  assert.equal(stepLaunch(far, { dt: 0.016, lap: 1, station: 900, speed: 40 }).clock, LAUNCH_CLOCK.idle);
  assert.equal(stepLaunch(far, { dt: 0.016, lap: 0, station: 2585, speed: 0 }).mission, 0);
  assert.equal(stepLaunch(null, { dt: 0, lap: 2, station: 1220, speed: 46 }).clock, (1220 - STATION.rampTo) / 46);
  assert.equal(stepLaunch(null, { dt: 0, lap: 2, station: 700, speed: 30 }).clock, LAUNCH_CLOCK.idle);
});

test('the climb never goes back and its clock can be read from the height', () => {
  for (let clock = 0; clock < 20; clock += 0.05) assert.ok(climbAt(clock + 0.05) >= climbAt(clock));
  for (const metres of [10, 80, 240, 900, 2400]) assert.ok(Math.abs(climbAt(clockAt(metres)) - metres) < 0.5);
  const path = [0, 100, 300, 800, 2000, 4000].map(flightAt);
  path.slice(1).forEach((point, i) => assert.ok(point.y > (path[i]?.y ?? 0)));
});
