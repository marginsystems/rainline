import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR, createCar, followTrack, moveAlongTrack, type CarInput, type CarState } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { createCircuitDrive } from '../coastline/race.ts';
import { clamp, mod, wrapAngle } from '../math.ts';
import { buildTrack, frameAlong, sampleAt, type Track } from '../track.ts';
import { pastWall } from '../world/car-contact.ts';
import { carHull, overlapOf, type CarHull, type Pose } from '../world/car-hull.ts';
import { LANDING } from '../world/car-landing.ts';
import { COURSE_RELIEF, MIRAGE_COAST } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { craftKindAt, craftParts, createCraft, stepBoat, stepPlane } from './craft.ts';
import { craftHull } from './rival-way.ts';
import { createRivals, RIVALS, type Rivals } from './rivals.ts';
import { createRoadCalls } from './road-calls.ts';
import { RoadContacts } from './road-contacts.ts';
import { blankFrame, spotOf } from './road-place.ts';
import { createRoadTraffic, isClosed } from './road-traffic.ts';
import { createWays, flightHeight, SEA_LEVEL, SKY } from './sky-way.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, LIMIT = 110, DEEPEST = 0.0005, ON_ROAD = 0.01, RIGHT_ANGLE = 90;

interface Scene {
  readonly car: CarState;
  readonly field: Rivals;
  readonly contacts: RoadContacts;
}

function scene(at: number, speed: number, bodyY: number | null = null): Scene {
  const car = createCar(track), field = createRivals(track);
  moveAlongTrack(car, track, at);
  field.reset(car.distance, speed);
  for (const rival of field.rivals) if (rival.seat > 0) rival.distance = car.distance + 400 + rival.seat * 60;
  return { car, field, contacts: new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY, advance: ({ distance, lateral, speed: pace }, dt) => field.step({ distance, lateral, speed: pace }, null, dt) })) };
}

function roll({ car, contacts }: Scene): void {
  car.impact = 0;
  car.x += car.vx * STEP;
  car.z += car.vz * STEP;
  car.yaw += car.yawRate * STEP;
  contacts.step(car, STEP);
  followTrack(car, track, car.trackIndex);
  car.speed = Math.hypot(car.vx, car.vz);
}

function deepestOf({ car, field }: Scene): number {
  const cars: readonly (Pose & { readonly hull: CarHull })[] = [{ hull: carHull('player'), x: car.x, z: car.z, yaw: car.yaw }, ...field.rivals.map(({ body }) => body)];
  let deepest = 0;
  cars.forEach((a, i) => { for (const b of cars.slice(i + 1)) deepest = Math.max(deepest, overlapOf(a.hull, a, b.hull, b)?.depth ?? 0); });
  return deepest;
}

interface Blow {
  readonly along: number;
  readonly across: number;
  readonly faster: number;
  readonly aside: number;
}

function strike({ along, across, faster, aside }: Blow) {
  const at = scene(300, 45), { car, field, contacts } = at, [rival] = field.rivals;
  if (!rival) throw new Error('No rival');
  const wait = { distance: car.distance - 60, lateral: 4, speed: 45 };
  for (let i = 0; i < 60; i++) {
    Object.assign(rival, { distance: car.distance, lateral: -2.5, aim: -2.5, latVel: 0, speed: 45, stagger: 0 });
    field.step(wait, null, STEP);
  }
  const { tx, tz, nx, nz, x, z } = sampleAt(track, car.trackIndex), ahead = along + rival.distance - car.distance, beside = rival.lateral + across;
  Object.assign(car, { x: x + nx * beside + tx * ahead, z: z + nz * beside + tz * ahead, vx: tx * (45 + faster) + nx * aside, vz: tz * (45 + faster) + nz * aside });
  followTrack(car, track, car.trackIndex);
  let seconds = 0, turned = 0, deepest = 0, past = -9, called = 0, hardest = 0, from = 0, back = 0, playerTurn = 0, impact = 0, playerSpeed = 0;
  while (seconds < 10 && (back === 0 || seconds < back + 1)) {
    if (from > 0 && seconds > from + 0.4) Object.assign(car, { vx: car.vx * 0.995, vz: car.vz * 0.995, yawRate: car.yawRate * 0.95 });
    roll(at);
    seconds += STEP;
    const { hits, spun } = contacts.take();
    for (const { player, force } of hits) if (player) hardest = Math.max(hardest, force);
    impact = Math.max(impact, car.impact);
    if (hardest > 0 && playerSpeed === 0) playerSpeed = car.speed;
    called += spun.length;
    deepest = Math.max(deepest, deepestOf(at));
    past = Math.max(past, pastWall(rival.body)?.over ?? past);
    playerTurn = Math.max(playerTurn, Math.abs(car.yawRate));
    turned = Math.max(turned, rival.loose?.most ?? 0);
    if (rival.loose && from === 0) from = seconds;
    if (!rival.loose && from > 0 && back === 0) back = seconds;
  }
  return { turned: turned * 180 / Math.PI, away: back - from, deepest, past, called, hardest, impact, playerTurn, playerSpeed, rival };
}

async function race(laps: number, every: number) {
  const car = createCar(track), drive = await createCircuitDrive(track), field = createRivals(track), read = createKeyboardDriver(track, { reactionSeconds: 0.2, pace: 0.78, drifts: false, tapSeconds: 0.25, tapPastMetres: 0, random: () => 0.5 });
  drive.reset(car);
  field.reset(car.distance, car.speed);
  const contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: drive.ride.bodyY, advance: ({ distance, lateral, speed }, dt) => field.step({ distance, lateral, speed }, null, dt) }));
  let seconds = 0, due = every, spins = 0, past = -9, longest = 0, deepest = 0, way = 1;
  const loose = [0, 0, 0];
  while (car.distance < track.length * laps && seconds < 80 * laps) {
    drive.step(car, read(car, STEP), track, STEP, 0, contacts);
    contacts.take();
    seconds += STEP;
    due -= STEP;
    if (due <= 0) {
      const rival = field.rivals[spins % field.rivals.length];
      due = every;
      if (rival && !rival.airborne) {
        way = -way;
        spins++;
        field.letLoose(rival, 1.3, true);
        rival.body.turn += way * 2.4;
        rival.body.vx += way * 3 * Math.cos(rival.body.yaw);
        rival.body.vz -= way * 3 * Math.sin(rival.body.yaw);
      }
    }
    for (const rival of field.rivals) {
      loose[rival.seat] = rival.loose ? (loose[rival.seat] ?? 0) + STEP : 0;
      longest = Math.max(longest, loose[rival.seat] ?? 0);
      past = Math.max(past, pastWall(rival.body)?.over ?? past);
    }
    for (const [i, a] of field.rivals.entries()) for (const b of field.rivals.slice(i + 1)) if (Math.abs(a.height - b.height) < 0.5) deepest = Math.max(deepest, overlapOf(a.body.hull, a.body, b.body.hull, b.body)?.depth ?? 0);
  }
  return { seconds, spins, past, longest, deepest, distance: car.distance / track.length, rivals: field.rivals.map(({ distance }) => distance / track.length) };
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('a rub at 1 m/s leaves the rival on its line', () => {
  for (const along of [0.2, -3.2]) {
    const { turned, called, hardest, deepest, playerTurn, impact, rival } = strike({ along, across: 2.22, faster: 0.5, aside: -1 });
    assert.ok(hardest > 0.5, `never touched at ${along}`);
    assert.deepEqual([turned, called, rival.harm.total], [0, 0, 0]);
    assert.ok(impact < CAR.damageFreeImpact, `${impact} m/s would mark the player's car`);
    assert.ok(deepest < DEEPEST && playerTurn < 0.2, `${deepest} ${playerTurn}`);
  }
});

test('6 m/s into the rear quarter at 45 m/s spins a rival past a right angle and it races again within about five seconds', () => {
  for (const side of [1, -1]) {
    const { turned, away, called, deepest, past, playerTurn, playerSpeed, rival } = strike({ along: -3.2, across: 2.22 * side, faster: 1, aside: -6 * side });
    assert.ok(turned > RIGHT_ANGLE, `${side}: turned ${turned} degrees`);
    assert.ok(away > 1 && away < 5.5, `${side}: away for ${away} s`);
    assert.equal(called, 1);
    assert.ok(deepest < DEEPEST && past < DEEPEST, `${side}: ${deepest} deep, ${past} past the rail`);
    assert.ok(playerTurn < 1.2 && playerSpeed > 43, `${side}: the player turns at ${playerTurn} and keeps ${playerSpeed}`);
    assert.ok(rival.speed > 8 && rival.harm.dents.length > 0);
  }
});

test('any hard hit spins a rival, a firm one from behind only shakes it, and no hit cripples the player', () => {
  const door = strike({ along: 0, across: 2.25, faster: 0, aside: -11 }), nose = strike({ along: -4.8, across: 0.5, faster: 18, aside: 0 }), nudge = strike({ along: -4.6, across: 0.3, faster: 5, aside: 0 });
  for (const { turned, away, called, impact, deepest, past } of [door, nose]) {
    assert.ok(turned > RIGHT_ANGLE && called === 1 && away < 6.5, `${turned} ${away}`);
    assert.ok(impact <= RIVALS.hitCap + 0.01, `${impact}`);
    assert.ok(deepest < DEEPEST && past < DEEPEST, `${deepest} ${past}`);
  }
  assert.ok(nose.playerSpeed < 63 - 7, `${nose.playerSpeed}`);
  assert.ok(nudge.turned < 40 && nudge.called === 0 && nudge.rival.speed > 45, `${nudge.turned} ${nudge.rival.speed}`);
});

test('a rival far below the player is not touched', () => {
  for (const [bodyY, meets] of [[null, true], [40, false]] as const) {
    const { car, field, contacts } = scene(300, 45, bodyY), [rival] = field.rivals;
    assert.ok(rival);
    Object.assign(rival, { distance: car.distance + 5.2, lateral: car.lateral, aim: car.lateral, speed: 20 });
    Object.assign(car, { vx: Math.sin(car.yaw) * 45, vz: Math.cos(car.yaw) * 45 });
    let met = false;
    for (let i = 0; i < 12; i++) {
      car.x += car.vx * STEP;
      car.z += car.vz * STEP;
      contacts.step(car, STEP);
      followTrack(car, track, car.trackIndex);
      met ||= contacts.take().bump !== null;
    }
    assert.equal(met, meets, `${bodyY}`);
  }
});

test('a player who comes down on a rival hits its roof, knocks it and never sinks into it', () => {
  for (const [model, ahead, faster] of [['ostro', 3.6, 7], ['libeccio', 2, 3], ['ponente', 0.4, 0]] as const) {
    const car = createCar(track), field = createRivals(track, undefined, [model]), [rival] = field.rivals;
    assert.ok(rival);
    moveAlongTrack(car, track, 300);
    field.reset(car.distance, 45);
    for (const other of field.rivals) if (other.seat > 0) other.distance = car.distance + 400 + other.seat * 60;
    Object.assign(rival, { distance: car.distance + ahead, lateral: car.lateral + 0.4, aim: car.lateral + 0.4, speed: 45 });
    Object.assign(car, { vx: Math.sin(car.yaw) * (45 + faster), vz: Math.cos(car.yaw) * (45 + faster) });
    const road = (): number => COURSE_RELIEF.height(mod(car.distance, track.length), car.lateral, 0);
    let height = road() + 1.5, climb = 0, deepest = 0, rested = 0, force = 0;
    const contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: height, advance: ({ distance, lateral, speed }, dt) => field.step({ distance, lateral, speed }, null, dt) }));
    for (let i = 0; i < 150; i++) {
      climb = height > road() ? climb - 16 * STEP : 0;
      height = Math.max(road(), height + climb * STEP);
      roll({ car, field, contacts });
      if (contacts.lift) {
        height = contacts.lift.y;
        climb = contacts.lift.climb;
        rested += 1;
      }
      for (const hit of contacts.take().hits) force = Math.max(force, hit.force);
      deepest = Math.max(deepest, Math.min(rival.body.low + rival.body.hull.tall * LANDING.highShare - height, overlapOf(carHull('player'), car, rival.body.hull, rival.body)?.depth ?? 0));
    }
    assert.ok(rested > 0 && force > 1.5, `${model}: on top for ${rested} steps, knock ${force}`);
    assert.ok(deepest < DEEPEST * 2, `${model}: ${deepest}`);
  }
});

test('a car set down inside another one stops pushing into it and comes out again by one steady way', () => {
  for (const [ahead, side, faster] of [[3.6, 0, 11], [2.2, 0.3, 5], [0.5, 1.2, 0], [-3.4, 0, -8]] as const) {
    const at = scene(300, 45), { car, field, contacts } = at, [rival] = field.rivals, name = `${ahead} ahead, ${side} aside`;
    assert.ok(rival);
    Object.assign(rival, { distance: car.distance + ahead, lateral: car.lateral + side, aim: car.lateral + side, speed: 45 });
    Object.assign(car, { vx: Math.sin(car.yaw) * (45 + faster), vz: Math.cos(car.yaw) * (45 + faster) });
    let before = Infinity, force = 0;
    for (let i = 0; i < 60; i++) {
      roll(at);
      const deep = deepestOf(at);
      assert.ok(i > 0 || deep > 0.5, `${name}: ${deep}`);
      assert.ok(deep < before + 0.005, `${name}, step ${i}: from ${before} to ${deep}`);
      before = deep;
      for (const hit of contacts.take().hits) force = Math.max(force, hit.force);
    }
    assert.ok(before < DEEPEST, `${name}: still ${before} deep`);
    assert.ok(force > Math.abs(faster) * 0.1, `${name}: a knock of ${force}`);
  }
});

test('after two laps with a spin every four seconds all three rivals are still in the race', async () => {
  const { spins, past, longest, deepest, distance, rivals } = await race(2, 4);
  assert.ok(distance >= 2 && spins > 20, `${distance} laps, ${spins} spins`);
  assert.ok(past < DEEPEST && deepest < DEEPEST, `${past} past the rail, ${deepest} deep`);
  assert.ok(longest < 7, `a rival was loose for ${longest} s`);
  for (const lap of rivals) assert.ok(lap > 1.7, `a rival only made ${lap} laps`);
});

test('a keyboard driver finishes a lap among three rivals and two-way traffic', async () => {
  const car = createCar(track), drive = await createCircuitDrive(track), road = createRoadTraffic(track, seeded(3)), field = createRivals(track), calls = createRoadCalls();
  const read = createKeyboardDriver(track, { reactionSeconds: 0.2, pace: 0.78, drifts: false, tapSeconds: 0.25, tapPastMetres: 0, random: () => 0.5 });
  drive.reset(car);
  const traffic = road.fill(car.distance), contacts = new RoadContacts(() => ({
    track, traffic, rivals: field, bodyY: drive.ride.bodyY,
    advance: ({ distance, lateral, speed }, dt) => {
      field.step({ distance, lateral, speed }, traffic, dt);
      road.step(traffic, distance, lateral, dt);
    },
  }));
  field.reset(car.distance, car.speed);
  calls.reset(car.distance, field.rivals);
  assert.equal(calls.place, 4);
  const jumped = new Set<number>(), said: string[] = [];
  let seconds = 0, points = 0, hardest = 0, farthest = 0, near = 0;
  while (car.distance < track.length && seconds < LIMIT) {
    drive.step(car, read(car, STEP), track, STEP, 0, contacts);
    const taken = contacts.take(), result = calls.step({ distance: car.distance, lateral: car.lateral, speed: car.speed, sunk: drive.ride.sunk > 0, traffic, rivals: field.rivals, contacts: taken }, STEP);
    hardest = Math.max(hardest, taken.ram?.impact ?? 0, taken.bump?.closing ?? 0);
    points += result.points;
    if (result.call) said.push(result.call.text);
    seconds += STEP;
    for (const rival of field.rivals) {
      const station = mod(rival.distance, track.length);
      if (rival.airborne && station > 1408 && station < 1462) jumped.add(rival.seat);
      assert.ok(rival.sunk || rival.height > COURSE_RELIEF.height(station, rival.lateral, 0) - ON_ROAD, `rival ${rival.seat} at ${station} is ${rival.height} high`);
      assert.ok(rival.loose || rival.height > -1, `rival ${rival.seat} fell at ${station}`);
      farthest = Math.max(farthest, Math.abs(rival.distance - car.distance));
    }
    if (field.rivals.some((rival) => Math.abs(rival.distance - car.distance) < 60)) near += STEP;
    for (const vehicle of traffic.vehicles) if (!vehicle.hidden) assert.ok(!isClosed(vehicle.distance) || vehicle.flying, `traffic at ${vehicle.distance}`);
  }
  assert.ok(car.distance >= track.length, `stopped at ${car.distance} after ${seconds} s`);
  assert.equal(jumped.size, 3);
  assert.ok(near > seconds * 0.5, `a rival was close for ${near} of ${seconds} s`);
  assert.ok(farthest < 260, `a rival got ${farthest} m away`);
  assert.ok(sampleAt(track, car.trackIndex).s >= 0);
});

interface Meeting {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly gap: number;
  readonly side: number;
  readonly pushes: number;
  readonly speed: number;
  readonly faster: number;
}

function flyInto({ from, to, gap, side, pushes, speed, faster }: Meeting) {
  const ways = createWays(track), sky = ways.sky.track, field = createRivals(track, track.relief, ['ostro', 'libeccio', 'ponente'], () => ways), [, rival] = field.rivals, frame = blankFrame();
  if (!rival) throw new Error('No rival');
  const craft = createCraft(), car = createCar(track), place = { along: from, lateral: side > 0 ? -2 : 2, speed, drift: 0 }, input = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false };
  const contacts = new RoadContacts(() => ({ track, circuit: sky, traffic: null, rivals: field, bodyY: craft.y, craft, way: 'sky', advance: ({ distance, lateral, speed: pace }, dt) => field.step({ distance, lateral, speed: pace, way: 'sky' }, null, dt) }));
  field.reset(ways.sky.toMain(from), speed, 'sky');
  for (const other of field.rivals) if (other !== rival) Object.assign(other, { distance: ways.sky.toMain(from) - 260 - other.seat * 40, way: 'bridge', bound: null });
  Object.assign(rival, { distance: ways.sky.toMain(from + gap), along: from + gap, lateral: place.lateral + side, aim: place.lateral + side, speed: speed - faster, way: 'sky' });
  Object.assign(craft, { kind: craftKindAt(from), y: from < SKY.splashes ? flightHeight(from) : SEA_LEVEL });
  frameAlong(sky, from, frame);
  Object.assign(car, { x: frame.x + frame.nx * place.lateral, z: frame.z + frame.nz * place.lateral, yaw: Math.atan2(frame.tx, frame.tz) });
  let deepest = 0, jump = 0, turned = 0, hits = 0, steps = 0;
  while (place.along < to) {
    const before = { x: car.x, z: car.z }, was = { x: rival.body.x, z: rival.body.z, yaw: rival.body.yaw }, { curvature } = sampleAt(sky, Math.round(place.along));
    craft.kind = craftKindAt(place.along);
    craftParts(place.along, craft.parts);
    input.steer = Math.sign(rival.lateral - place.lateral) * pushes;
    if (craft.kind === 'plane') stepPlane(craft, place, curvature, input, faster > 5, STEP);
    else stepBoat(craft, place, curvature, Number.NEGATIVE_INFINITY, input, faster > 5, STEP);
    place.along += place.speed / Math.max(0.3, 1 - place.lateral * curvature) * STEP;
    place.lateral += place.drift * STEP;
    frameAlong(sky, place.along, frame);
    const x = frame.x + frame.nx * place.lateral, z = frame.z + frame.nz * place.lateral, turn = wrapAngle(Math.atan2(frame.tx, frame.tz) - car.yaw);
    Object.assign(car, { vx: (x - car.x) / STEP, vz: (z - car.z) / STEP, x, z, yaw: car.yaw + turn, yawRate: turn / STEP, speed: place.speed, trackIndex: Math.round(place.along), progress: place.along, lateral: place.lateral, distance: ways.sky.toMain(place.along) });
    const pace = Math.hypot(car.vx, car.vz);
    if (contacts.step(car, STEP)) {
      const spot = spotOf(sky, car.x, car.z, place.along);
      frameAlong(sky, spot.distance, frame);
      Object.assign(place, { along: spot.distance, lateral: spot.lateral, speed: Math.max(place.speed * 0.7, car.vx * frame.tx + car.vz * frame.tz), drift: car.vx * frame.nx + car.vz * frame.nz });
    }
    hits += contacts.take().hits.length;
    if (++steps < 4) continue;
    jump = Math.max(jump, Math.hypot(car.x - before.x, car.z - before.z) - pace * STEP, Math.hypot(rival.body.x - was.x, rival.body.z - was.z) - Math.max(rival.speed, 40) * STEP);
    turned = Math.max(turned, Math.abs(rival.body.yaw - was.yaw));
    deepest = Math.max(deepest, overlapOf(craftHull('player', craft.parts), car, rival.body.hull, rival.body)?.depth ?? 0);
  }
  return { deepest, jump, turned, hits, harm: car.damage, loose: rival.loose };
}

test('planes and boats the player pushes into are touched and never entered, without a jump, a spin or a dent', () => {
  for (const meeting of [
    { name: 'planes side by side', from: SKY.leaps + 85, to: SKY.dives - 30, gap: 0, side: 12, pushes: 1, speed: 71, faster: 0 },
    { name: 'a plane from behind', from: SKY.leaps + 65, to: SKY.dives, gap: 22, side: 0.4, pushes: 0.3, speed: 80, faster: 22 },
    { name: 'wings that unfold beside another car', from: SKY.leaps + 3, to: SKY.leaps + 145, gap: 0, side: 3, pushes: 1, speed: 60, faster: 0 },
    { name: 'over the splash', from: SKY.splashes - 50, to: SKY.splashes + 90, gap: 0, side: 8, pushes: 0.8, speed: 71, faster: 0 },
    { name: 'boats side by side', from: SKY.splashes + 20, to: SKY.slipFrom - 36, gap: 0, side: 6, pushes: 1, speed: 52, faster: 0 },
    { name: 'boats on the other side', from: SKY.splashes + 20, to: SKY.slipFrom - 36, gap: 2, side: -6, pushes: 1, speed: 52, faster: 0 },
    { name: 'a boat from behind', from: SKY.splashes + 10, to: SKY.slipFrom - 6, gap: 18, side: 0.2, pushes: 0.2, speed: 60, faster: 18 },
  ] satisfies readonly Meeting[]) {
    const { deepest, jump, turned, hits, harm, loose } = flyInto(meeting);
    assert.ok(hits > 0, `${meeting.name}: no touch`);
    assert.ok(deepest < 0.005, `${meeting.name}: ${deepest} deep`);
    assert.ok(jump < 0.1 && turned < 0.03, `${meeting.name}: jumps ${jump}, turns ${turned}`);
    assert.deepEqual([harm, loose], [0, null], meeting.name);
  }
});

test('a plane high above a boat or a car does not touch it', () => {
  const ways = createWays(track), field = createRivals(track, track.relief, [], () => ways), [, rival] = field.rivals, craft = createCraft(), car = createCar(track), along = SKY.leaps + 150, contacts = new RoadContacts(() => ({ track, circuit: ways.sky.track, traffic: null, rivals: field, bodyY: craft.y, craft, way: 'sky' }));
  assert.ok(rival);
  field.reset(ways.sky.toMain(along), 60, 'sky');
  field.step({ distance: ways.sky.toMain(along), lateral: 0, speed: 60, way: 'sky' }, null, STEP);
  Object.assign(craft, { kind: 'plane', y: rival.height + 6 });
  craftParts(along, craft.parts);
  Object.assign(car, { x: rival.body.x, z: rival.body.z, yaw: rival.body.yaw, vx: rival.body.vx, vz: rival.body.vz, trackIndex: Math.round(rival.along), progress: rival.along, lateral: rival.lateral });
  assert.equal(contacts.step(car, STEP), false);
  craft.y = rival.height + 0.5;
  assert.equal(contacts.step(car, STEP), true);
});

test('a keyboard driver flies and boats in the company of the rivals, never inside one, and meets them all at the join', async () => {
  const drive = await createCourseDrive(track, true), car = createCar(track), field = createRivals(track, track.relief, ['ostro', 'libeccio', 'ponente'], () => drive.ways), pilots = new Map<Track, (car: CarState, dt: number) => CarInput>(), speed = 52, lane = 2.5;
  const contacts = new RoadContacts(() => ({
    track, circuit: drive.circuit, traffic: null, rivals: field, bodyY: drive.ride.bodyY, craft: drive.ride.craft, way: drive.way.name,
    advance: ({ distance, lateral, speed: pace }, dt) => field.step({ distance, lateral, speed: pace, way: drive.way.name }, null, dt),
  }));
  moveAlongTrack(car, track, 1000);
  drive.enter(car, 'bridge');
  Object.assign(car, { vx: Math.sin(car.yaw) * speed, vz: Math.cos(car.yaw) * speed, speed, forwardSpeed: speed });
  drive.reset(car);
  field.reset(car.distance, speed, 'bridge');
  let seconds = 0, flown = 0, near = 0, deepest = 0;
  while (mod(car.distance, track.length) < 2136 && seconds < 40) {
    const station = mod(car.distance, track.length), read = pilots.get(drive.circuit) ?? createKeyboardDriver(drive.circuit, { reactionSeconds: 0.15, pace: 0.95, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: () => 0.5 }), input = read(car, STEP), turning = station > 1165 && drive.way.name === 'bridge';
    pilots.set(drive.circuit, read);
    drive.step(car, turning ? { ...input, steer: clamp((lane - car.lateral) * 0.35 + input.steer * 0.3, -1, 1) } : input, track, STEP, 0, contacts);
    contacts.take();
    seconds += STEP;
    const { craft, bodyY } = drive.ride, sails = craft !== null && craft !== undefined && craft.kind !== 'car', hull = sails ? craftHull('player', craft.parts) : carHull('player');
    for (const { body, height } of field.rivals) if (Math.abs(height - bodyY) < 1.2) deepest = Math.max(deepest, overlapOf(hull, car, body.hull, body)?.depth ?? 0);
    if (!sails) continue;
    flown++;
    if (field.rivals.some(({ way, distance }) => way === 'sky' && Math.abs(distance - car.distance) < 60)) near++;
  }
  const gaps = field.rivals.map(({ distance }) => distance - car.distance), way = drive.way.name;
  drive.dispose();
  assert.ok(way === 'sky' && flown * STEP > 8, `${way}: ${flown * STEP} s flown, ${seconds} s in all`);
  assert.ok(near > flown * 0.8, `company for ${near} of ${flown} steps`);
  assert.ok(deepest < DEEPEST, `${deepest} deep`);
  assert.ok(gaps.every((gap) => Math.abs(gap) < 60), `at the join: ${gaps.map((gap) => gap.toFixed(0)).join(' ')}`);
});
