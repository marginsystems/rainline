import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, resetToTrack, type CarState } from '../sim/car.ts';
import { createCircuitDrive } from '../sim/coastline/race.ts';
import { mod, wrapAngle } from '../sim/math.ts';
import { JUMP, MIRAGE_COAST, STATION } from '../sim/mirage/course.ts';
import { createCourseDrive } from '../sim/mirage/course-drive.ts';
import { PARADE } from '../sim/mirage/race-end.ts';
import { createRivals } from '../sim/mirage/rivals.ts';
import { RoadContacts } from '../sim/mirage/road-contacts.ts';
import { createRoadTraffic } from '../sim/mirage/road-traffic.ts';
import { buildTrack, sampleAt } from '../sim/track.ts';
import { vehicleBox } from '../sim/traffic.ts';
import { chooseCourse, COOL, createCoolDown, meeting, tailing, type Mover } from './cool-down.ts';
import { createLapDriver, type Other } from './lap-driver.ts';
import { seededRandom } from './world/random.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, BEFORE = 700;
const me: Mover = { distance: 0, lateral: COOL.home, speed: PARADE.speed, wish: PARADE.speed };
const slow: Other = { distance: 60, lateral: -4.45, speed: 18, halfWidth: 0.95, halfLength: 2.3 };

function putAt(car: CarState, metres: number, lateral: number, speed: number, turned = 0): void {
  moveAlongTrack(car, track, metres);
  const { nx, nz } = sampleAt(track, car.trackIndex), yaw = car.yaw + turned;
  Object.assign(car, { x: car.x + nx * lateral, z: car.z + nz * lateral, lateral, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, speed, forwardSpeed: speed });
}

async function finishRace(seed: number, seconds: number, damage = 0) {
  const car = createCar(track), drive = await createCircuitDrive(track), field = createRivals(track), road = createRoadTraffic(track, seededRandom(seed));
  putAt(car, track.length - BEFORE, -3, 48);
  drive.reset(car);
  field.reset(car.distance, car.speed);
  for (const rival of field.rivals) rival.distance += ([[0, 0, 0], [-60, -30, -95], [-50, 20, -30]][seed % 3] ?? [])[rival.seat] ?? 0;
  const traffic = road.fill(car.distance), goal = Math.ceil(car.distance / track.length) * track.length, seen = { hits: 0, walls: 0, rescued: 0, stuck: 0, pedal: 0, hard: 0, slowest: 999, ramp: 0, from: 0, nearest: 999, laps: 0 };
  const contacts = new RoadContacts(() => ({ track, traffic, rivals: field, bodyY: drive.ride.bodyY, advance: (rider, dt) => {
    field.step({ distance: rider.distance, lateral: rider.lateral, speed: rider.speed }, traffic, dt);
    road.step(traffic, rider.distance, rider.lateral, dt);
  } }));
  const others = (): Other[] => [
    ...traffic.vehicles.filter((vehicle) => !vehicle.hidden).map((vehicle) => ({ distance: vehicle.distance, lateral: vehicle.lateral, speed: vehicle.flying ? 0 : vehicle.pace * vehicle.direction, halfWidth: vehicleBox(vehicle).width / 2, halfLength: vehicleBox(vehicle).length / 2 })),
    ...field.rivals,
  ];
  const racer = createLapDriver(() => track, 1 + (seed % 5) * 0.12, () => IDLE_INPUT, others);
  for (let i = 0; i < 60 / STEP && car.distance < goal; i++) drive.step(car, racer(car, STEP), track, STEP, 0, contacts);
  contacts.take();
  car.damage = damage;
  field.retire(goal);
  road.close();
  const cool = createCoolDown(() => track, others, () => seen.stuck++);
  let last = { throttle: 0, brake: 0 };
  seen.from = car.speed;
  for (let i = 0; i < seconds / STEP; i++) {
    const input = cool(car, STEP);
    drive.step(car, input, track, STEP, 0, contacts);
    seen.hits += contacts.take().hits.filter(({ player }) => player).length;
    if (car.wallContact) seen.walls++;
    if (drive.ride.rescued) seen.rescued++;
    if (i > 0) seen.pedal = Math.max(seen.pedal, Math.abs(input.throttle - last.throttle), Math.abs(input.brake - last.brake));
    if (input.brake > 0.7) seen.hard += STEP;
    last = input;
    if (i * STEP > 20) {
      seen.slowest = Math.min(seen.slowest, car.speed);
      for (const rival of field.rivals) seen.nearest = Math.min(seen.nearest, Math.abs(rival.distance - car.distance));
    }
    if (Math.abs(mod(car.distance, track.length) - STATION.rampTo) < 1) seen.ramp = car.speed;
  }
  drive.dispose();
  return { ...seen, laps: (car.distance - goal) / track.length };
}

test('after the line the car laps on by itself, calmly, and never touches a wall, a rival or the street traffic', async () => {
  for (const seed of [2, 5, 13]) {
    const seen = await finishRace(seed, 75);
    assert.deepEqual([seen.hits, seen.walls, seen.rescued, seen.stuck], [0, 0, 0, 0], `${seed}: ${JSON.stringify(seen)}`);
    assert.ok(seen.from > 28 && seen.laps > 1 && seen.slowest > 25 && seen.ramp > JUMP.clears + 3, `${seed}: ${JSON.stringify(seen)}`);
    assert.ok(seen.pedal < 0.09 && seen.hard < 0.6 && seen.nearest > 5, `${seed}: ${JSON.stringify(seen)}`);
  }
});

test('after the line the car flies and sails by itself too, and comes back to the road', async () => {
  const car = createCar(track), course = await createCourseDrive(track, true), kinds: string[] = [];
  putAt(car, 1100, 0, 40);
  course.reset(car);
  const cool = createCoolDown(() => course.circuit, () => [], () => { throw new Error('stuck'); }, () => track.length);
  for (let i = 0; i < 40 / STEP; i++) {
    course.step(car, cool(car, STEP), track, STEP, 0);
    const kind = course.ride.craft?.kind ?? 'car';
    if (kind !== kinds.at(-1)) kinds.push(kind);
    assert.ok(!car.wallContact && Math.abs(car.lateral) < 6, `${course.way.name} ${car.progress} ${car.lateral}`);
  }
  course.dispose();
  assert.deepEqual(kinds, ['car', 'plane', 'boat', 'car']);
  assert.equal(course.way.name, 'bridge');
});

test('a wrecked car still clears the broken bridge on its way round', async () => {
  const seen = await finishRace(3, 40, 1);
  assert.ok(seen.ramp > JUMP.clears + 3 && seen.rescued === 0 && seen.hits === 0, JSON.stringify(seen));
});

test('from any way over the line the car finds back into its lane', async () => {
  for (const [speed, turned, lateral, metres] of [[0, 0, -3, 0], [4, Math.PI, -3, 0], [40, Math.PI / 2, 0, 0], [30, -2.6, 0, 0], [25, 1.2, 9, 0], [2, Math.PI / 2, 10.5, 0], [2, -Math.PI / 2, -10.5, 0], [60, 0.7, -6, 0], [0, 0, 0, 1220]] as const) {
    const car = createCar(track), drive = await createCircuitDrive(track), said = `${speed} m/s, ${turned} turned, ${lateral} aside`;
    putAt(car, metres, lateral, speed, turned);
    drive.reset(car);
    const cool = createCoolDown(() => track, () => [], () => { throw new Error(`stuck: ${said}`); });
    let straight = Number.NaN;
    for (let i = 0; i < 16 / STEP; i++) {
      drive.step(car, cool(car, STEP), track, STEP, 0);
      const { tx, tz } = sampleAt(track, car.trackIndex);
      if (Number.isNaN(straight) && Math.abs(wrapAngle(car.yaw - Math.atan2(tx, tz))) < 0.3) straight = i * STEP;
    }
    drive.dispose();
    assert.ok(straight < 7, `${said}: straight after ${straight} s`);
    assert.ok(car.speed > 25 && Math.abs(car.lateral) < 8, `${said}: ${car.speed} m/s at ${car.lateral}`);
  }
});

test('a car that cannot move calls for help, and not every moment', () => {
  const car = createCar(track);
  let calls = 0;
  const cool = createCoolDown(() => track, () => [], () => calls++);
  for (let i = 0; i < 6 / STEP; i++) cool(car, STEP);
  assert.equal(calls, 1);
});

test('the driver goes home on a free road, and passes a slower car on the left with room for the camera', () => {
  assert.equal(chooseCourse({ ...me, lateral: 2 }, 2, COOL.home, COOL.reach, []).lane, COOL.home);
  const { lane, haste } = chooseCourse(me, COOL.home, COOL.home, COOL.reach, [slow]);
  assert.ok(lane - COOL.lens.right > slow.lateral + slow.halfWidth - COOL.step && haste === COOL.gentle, `${lane}`);
});

test('a rival of nearly the same speed is followed, not dodged', () => {
  const rival: Other = { ...slow, distance: 14, lateral: COOL.home, speed: 36 }, course = chooseCourse(me, COOL.home, COOL.home, COOL.reach, [rival]);
  assert.equal(course.lane, COOL.home);
  assert.ok(tailing(me, course, [rival]).speed < me.speed + 2);
});

test('the driver does not pull out in front of a car that comes up fast', () => {
  const fast: Other = { ...slow, distance: -60, lateral: 0, speed: 62 }, free = chooseCourse(me, COOL.home, COOL.home, COOL.reach, [slow]), busy = chooseCourse(me, COOL.home, COOL.home, COOL.reach, [slow, fast]);
  assert.ok(free.lane > -1.5 && meeting(me, free.lane, free.haste, fast, COOL.body).depth > 0, `${free.lane}`);
  assert.equal(meeting(me, busy.lane, busy.haste, fast, COOL.body).depth, 0, `${busy.lane}`);
});

test('with no way round it brakes for what stands on the road, and early', () => {
  const wall: Other[] = [-8, -4, 0, 4, 8].map((lateral) => ({ ...slow, distance: 70, lateral, speed: 0, halfWidth: 1.9 })), course = chooseCourse(me, COOL.home, COOL.home, COOL.reach, wall);
  assert.ok(tailing(me, course, wall).braking > COOL.follow.calm);
  assert.equal(tailing(me, course, []).braking, 0);
});
