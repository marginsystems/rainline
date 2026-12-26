import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mod } from '../math.ts';
import { buildTrack } from '../track.ts';
import { carHull, overlapOf } from '../world/car-hull.ts';
import { MIRAGE_COAST } from './course.ts';
import { craftKindAt, craftParts, createCraft, FLOAT, FLY, freshParts } from './craft.ts';
import {
  bridgeLane, coastAt, craftHull, createTimetable, easingAt, footingOf, GATE, headsFor, isSplit, leash, LEASH, linesUp, paceToMeet, plainLeash, risingAt, RIVAL_WAY, sail, shakeAngle, shakeFrom, sightOf, skyLane, squeezed, waitingLane, widthAt, type Obstacle,
} from './rival-way.ts';
import { createRivals, RIVALS, type Rivals } from './rivals.ts';
import { ROAD_CONTACT } from './road-contacts.ts';
import { createWays, GORE, SKY, type WayName } from './sky-way.ts';
import { LEAD, SKY_WAVES } from './world.ts';

const track = buildTrack(MIRAGE_COAST), ways = createWays(track), STEP = 1 / 120, MODELS = ['ostro', 'libeccio', 'ponente'], LONGEST = 170, SEATS = [0, 1, 2] as const;
const fresh = (): Rivals => createRivals(track, track.relief, MODELS, () => ways);
const main = (along: number): number => ways.sky.toMain(along);

interface Trip {
  readonly pace: number;
  readonly way: WayName;
  readonly laps: number;
}

function cruise({ pace, way, laps }: Trip, seen: (rider: { readonly distance: number; readonly station: number; readonly way: WayName }, field: Rivals) => void): Rivals {
  const field = fresh(), rider: { distance: number; lateral: number; speed: number; way: WayName } = { distance: -14, lateral: 0, speed: 0, way: 'bridge' };
  field.reset(rider.distance, 0);
  while (rider.distance < laps * track.length) {
    rider.speed = Math.min(pace, rider.speed + 9 * STEP);
    rider.distance += rider.speed * STEP;
    const station = mod(rider.distance, track.length), choosing = station > GATE - 60 && station < main(SKY.nose);
    if (way === 'sky' && station >= GATE && station < main(SKY.nose)) rider.way = 'sky';
    if (station >= main(SKY.merges)) rider.way = 'bridge';
    rider.lateral = choosing && rider.way === 'bridge' ? (way === 'sky' ? 1.5 : -7) : 0;
    field.step(rider, null, STEP);
    seen({ distance: rider.distance, station, way: rider.way }, field);
  }
  return field;
}

test('the lanes of both ways keep a whole car clear of the divider from the gate to its nose', () => {
  const craft = createCraft();
  for (let along = GATE; along < SKY.nose; along += 0.5) {
    const { at, half } = ways.gore(along);
    for (const seat of SEATS) {
      const bridge = bridgeLane(ways, seat, main(along), RIVALS.grid[seat].jump), sky = skyLane(ways, seat, along, 55, craft);
      assert.ok(bridge && bridge.wanted <= bridge.high + 1e-9 && bridge.wanted >= bridge.low - 1e-9, `${seat} at ${along}`);
      assert.ok(at - half - bridge.wanted - RIVALS.halfWidth > 0.3, `bridge ${seat} at ${along}: ${bridge.wanted} beside ${at}`);
      assert.ok(sky.wanted + ways.aside(along) - at - half - RIVALS.halfWidth > 0.3, `sky ${seat} at ${along}: ${sky.wanted + ways.aside(along)} beside ${at}`);
    }
  }
});

test('the way into the fork opens in good time, and the lanes never jump', () => {
  const craft = createCraft();
  assert.ok(linesUp(SKY.parts - RIVAL_WAY.lines) && !linesUp(SKY.parts - RIVAL_WAY.lines - 1) && !linesUp(GATE));
  assert.ok(waitingLane(ways) < -3 && waitingLane(ways) > -7);
  assert.equal(bridgeLane(ways, 0, SKY.parts - RIVAL_WAY.settles - 1, 0), null);
  for (const seat of SEATS) {
    let last = skyLane(ways, seat, SKY.parts - RIVAL_WAY.settles, 60, craft).wanted;
    for (let along = SKY.parts - RIVAL_WAY.settles + 1; along < SKY.merges; along++) {
      craftParts(along, craft.parts);
      const { wanted, low, high } = skyLane(ways, seat, along, 60, craft);
      assert.ok(low < high && wanted >= low - 1e-9 && wanted <= high + 1e-9, `${seat} at ${along}`);
      assert.ok(Math.abs(wanted - last) < 1.2, `${seat} at ${along}: ${last} to ${wanted}`);
      last = wanted;
    }
  }
});

test('cars see each other on the same way, and across the ways only where the road is one', () => {
  const sky = { way: 'sky', metres: SKY.leaps, lateral: 2 } as const, bridge = { way: 'bridge', metres: main(SKY.leaps), lateral: 1 } as const;
  assert.ok(isSplit(ways, sky) && isSplit(ways, bridge));
  assert.equal(sightOf(ways, bridge, sky), null);
  assert.equal(sightOf(ways, sky, bridge), null);
  assert.deepEqual(sightOf(ways, sky, { ...sky, metres: SKY.leaps + 12 }), { gap: 12, lateral: 2, lane: 2 });
  const joining = { way: 'sky', metres: SKY.closes + 60, lateral: 0.5 } as const, seen = sightOf(ways, { way: 'bridge', metres: main(SKY.closes + 50), lateral: 0 }, joining);
  assert.ok(seen && Math.abs(seen.gap - 10) < 0.5 && Math.abs(seen.lateral - 0.5 - ways.aside(SKY.closes + 60)) < 1e-9);
  const across = sightOf(ways, { way: 'bridge', metres: 3, lateral: 0 }, { way: 'bridge', metres: track.length - 5, lateral: 0 });
  assert.ok(across && Math.abs(across.gap + 8) < 1e-9);
});

test('the outline grows with the wings and the floats and is the plain car without them', () => {
  const parts = freshParts();
  assert.equal(craftHull('ostro', { wings: 0, hull: 0 }), carHull('ostro'));
  assert.equal(craftHull('ostro', { wings: 1, hull: 0 }), craftHull('ostro', { wings: 0.999, hull: 0 }));
  assert.ok(Math.abs(craftHull('ostro', { wings: 1, hull: 0 }).halfWidth - RIVAL_WAY.wing.half) < 1e-9);
  assert.ok(craftHull('ostro', { wings: 0, hull: 1 }).halfWidth >= RIVAL_WAY.float.half);
  let last = 0;
  for (let along = SKY.climbs; along < SKY.leaps + 80; along++) {
    const wide = craftHull('ponente', craftParts(along, parts)).halfWidth;
    assert.ok(wide >= last - 1e-9 && wide >= widthAt(along) - 0.12, `${along}: ${wide}`);
    last = wide;
  }
});

test('the leash lets go of nobody and waits for a stopped player', () => {
  const fork = SKY.parts - 40;
  let last = Number.POSITIVE_INFINITY;
  for (let ahead = -300; ahead < 400; ahead += 5) {
    const share = leash(ahead, 0, fork, false);
    assert.ok(share <= last + 1e-9 && share >= LEASH.far.slowest - 1e-9 && share <= LEASH.fastest, `${ahead}: ${share}`);
    last = share;
  }
  assert.equal(leash(24, 24, 200, false), 1);
  assert.deepEqual([plainLeash(24, 24), plainLeash(400, 0), plainLeash(-400, 0)], [1, LEASH.plain.slowest, LEASH.fastest]);
  assert.ok(leash(70, 0, fork, false) < leash(70, 0, 200, false));
  assert.ok(leash(20, 0, fork, true) < leash(20, 0, fork, false));
  assert.ok(easingAt(200) > easingAt(40) && coastAt(200) > coastAt(40) && risingAt(0.4) > risingAt(1));
});

test('a squeezed rival falls back behind a car beside it and goes past one that is behind', () => {
  const lane = { wanted: -7, low: -9, high: -6, firm: 0.5 }, beside = (gap: number): Obstacle => ({ keen: true, gap, lateral: -7, lane: -7, speed: 50, halfWidth: 1.1, halfLength: 2.25 });
  assert.equal(squeezed({ lateral: -7 }, SKY.parts - 20, lane, [beside(0)], 55), 55);
  assert.ok(squeezed({ lateral: -3 }, SKY.parts - 20, lane, [beside(0)], 55) < 50);
  assert.ok(squeezed({ lateral: -3 }, SKY.parts - 20, lane, [beside(-4)], 50) > 50);
  assert.equal(squeezed({ lateral: -3 }, SKY.parts - 20, lane, [beside(9)], 55), 55);
});

test('the times to the join fall evenly on both ways, and a pace brings both there together', () => {
  const times = createTimetable(ways, fresh().line);
  for (const way of ['sky', 'bridge'] as const) {
    let last = Number.POSITIVE_INFINITY;
    for (let along = SKY.parts - 60; along < SKY.closes; along += 4) {
      const left = times.toJoin(way, way === 'sky' ? along : main(along), 1);
      assert.ok(left < last && (last === Number.POSITIVE_INFINITY || last - left < 0.2), `${way} at ${along}: ${left}`);
      last = left;
    }
    assert.ok(last < 0.2, `${way}: ${last}`);
  }
  const sky = times.toJoin('sky', SKY.parts, 1), bridge = times.toJoin('bridge', main(SKY.parts), 1);
  assert.ok(sky > 12 && sky < 18 && Math.abs(sky - bridge) < 2, `${sky} ${bridge}`);
  assert.equal(paceToMeet(10, 10, 0), 1);
  assert.ok(paceToMeet(10, 8, 0) > 1 && paceToMeet(10, 10, 0.4) > 1);
});

test('a flown rival holds its lane and its pace in the air and on the sea', () => {
  for (const { from, to, speed } of [{ from: SKY.leaps + 60, to: SKY.dives, speed: FLY.speed }, { from: SKY.splashes + 90, to: SKY.slipFrom - 20, speed: FLOAT.speed }]) {
    for (const pace of [0.85, 1, 1.1]) {
      const craft = createCraft(), place = { along: from, lateral: 0, speed, drift: 0 };
      Object.assign(craft, { y: from < SKY.splashes ? 24 : -6.7 });
      while (place.along < to) sail({ craft, place }, ways.sky.track, { aim: 6, pace, rolls: false }, STEP);
      assert.equal(craft.kind, craftKindAt(to - 1));
      assert.ok(Math.abs(place.lateral - 6) < 1.2, `${from} at ${pace}: ${place.lateral}`);
      assert.ok(Math.abs(place.speed / speed - pace) < 0.1, `${from} at ${pace}: ${place.speed}`);
    }
  }
});

test('a bump shakes a flown rival for a moment and dies away', () => {
  const shake = { strength: 0, seconds: 9 };
  assert.ok(Math.abs(shakeAngle(shake)) < 1e-9);
  shakeFrom(shake, 3, 1);
  let most = 0;
  for (; shake.seconds < 2; shake.seconds += STEP) most = Math.max(most, Math.abs(shakeAngle(shake)));
  assert.ok(most > 0.02 && most < 0.12 && Math.abs(shakeAngle(shake)) < 0.001, `${most}`);
});

test('three laps at 60 and 40 metres a second: both ways are taken, everything moves without a jump, and nobody touches the divider', () => {
  for (const pace of [60, 40]) {
    for (const way of ['sky', 'bridge'] as const) {
      const taken = new Set<string>(), tag = `${pace} ${way}`;
      let last: { x: number; z: number; yaw: number; height: number; speed: number; returns: number }[] = [], most = 0, fork = 0, lead = Number.NaN, seenAt = 0;
      const field = cruise({ pace, way, laps: 3 }, (rider, { rivals, lead: ahead }) => {
        const leads = rivals.map(({ distance }) => distance - rider.distance), lap = Math.floor(rider.distance / track.length);
        if (rider.station > 1100 && rider.station < 2300) most = Math.max(most, ...leads);
        if (seenAt < GATE && rider.station >= GATE) fork = Math.max(fork, ...leads);
        seenAt = rider.station;
        if (Number.isFinite(lead)) assert.ok(Math.abs(ahead - lead) < 120 * STEP, `${tag}: the lead jumps from ${lead} to ${ahead} at ${rider.station}`);
        lead = ahead;
        for (const [seat, rival] of rivals.entries()) {
          const { body, height, pitch, bank, roll, along, craft } = rival, before = last[seat], where = `${tag}: rival ${seat} on the ${rival.way} at ${along.toFixed(0)}`;
          assert.ok([body.x, body.z, body.yaw, height, pitch, bank, roll, rival.speed, craft.y, craft.lead, craft.splash].every(Number.isFinite), where);
          if (before && before.returns === rival.returns) {
            const fast = Math.max(before.speed, rival.speed, Math.hypot(body.vx, body.vz));
            assert.ok(Math.hypot(body.x - before.x, body.z - before.z) < fast * STEP + 0.05, `${where} jumps ${Math.hypot(body.x - before.x, body.z - before.z)}`);
            assert.ok(Math.abs(height - before.height) < 0.3, `${where} jumps ${height - before.height} up`);
            assert.ok(Math.abs(body.yaw - before.yaw) < 0.03, `${where} snaps by ${body.yaw - before.yaw}`);
          }
          assert.ok(rival.way === 'sky' ? craft.kind === craftKindAt(along) || craft.kind === craftKindAt(along - rival.speed * STEP * 2) : craft.kind === 'car', `${where} is a ${craft.kind}`);
          const over = rival.way === 'sky' ? along : ways.sky.fromMain(mod(rival.distance, track.length));
          if (over < GATE || over >= SKY.nose) continue;
          taken.add(`${lap} ${rival.way} ${seat}`);
          const { at, half } = ways.gore(over), across = rival.lateral + (rival.way === 'sky' ? ways.aside(over) : 0);
          if (over >= SKY.parts) assert.ok(Math.abs(across - at) - half - RIVALS.halfWidth > 0.2, `${where} is ${Math.abs(across - at) - half - RIVALS.halfWidth} beside the divider`);
        }
        last = rivals.map(({ body: { x, z, yaw }, height, speed, returns }) => ({ x, z, yaw, height, speed, returns }));
      });
      for (const lap of [0, 1, 2]) for (const [seat, chosen] of ['bridge', 'sky', way].entries()) assert.ok(taken.has(`${lap} ${chosen} ${seat}`) && !taken.has(`${lap} ${chosen === 'sky' ? 'bridge' : 'sky'} ${seat}`), `${tag}: lap ${lap}, seat ${seat}: ${[...taken].join(', ')}`);
      assert.ok(fork > 5 && fork < 110, `${tag}: first car ${fork} ahead at the fork`);
      assert.ok(most < LONGEST, `${tag}: ${most} ahead`);
      assert.ok(field.rivals.every(({ returns }) => returns === 1), `${tag}: somebody was lost`);
    }
  }
});

test('the second way opens in front of the first car that takes it, and what is already moving never jumps', () => {
  for (const [pace, way] of [[60, 'sky'], [60, 'bridge'], [38, 'sky'], [38, 'bridge']] as const) {
    let last = Number.NaN, opened = 0;
    cruise({ pace, way, laps: 2 }, ({ distance, station }, { rivals, split }) => {
      const front = distance + Math.min(split, LEAD.reach), at = mod(front, track.length);
      assert.ok(split >= 0);
      if (front - last > 120 * STEP) assert.ok(at < SKY_WAVES.fork.trigger, `${pace} ${way}: the wave jumps ${front - last} to ${at}`);
      assert.ok(!(front < last - 1e-6) || station < SKY_WAVES.fork.trigger, `${pace} ${way}: the wave falls back to ${at}`);
      last = front;
      for (const { way: taken, along, distance: far, seat } of rivals) {
        if (taken !== 'sky' || far - distance > LEAD.reach) continue;
        opened = Math.max(opened, far - distance);
        assert.ok(front >= far - 1e-6, `${pace} ${way}: rival ${seat} is at ${along}, the wave at ${front - far}`);
      }
    });
    assert.ok(opened > 5, `${pace} ${way}: ${opened}`);
  }
});

test('a rival far in front takes the bridge, so the road still splits before the eyes of the player', () => {
  assert.deepEqual([headsFor('sky', RIVAL_WAY.shows), headsFor('player', 20), headsFor('sky', -300)], ['sky', 'player', 'sky']);
  assert.deepEqual([headsFor('sky', RIVAL_WAY.shows + 1), headsFor('player', 400), headsFor('bridge', 400)], ['bridge', 'bridge', 'bridge']);
  assert.ok(SKY.parts - RIVAL_WAY.picks < SKY_WAVES.fork.trigger && RIVAL_WAY.picks > RIVAL_WAY.settles);
  const field = fresh(), rider = { distance: main(SKY.parts) - 420, lateral: 0, speed: 30, way: 'bridge' as const }, chosen = new Set<string>();
  field.reset(rider.distance, 30, 'bridge');
  for (const rival of field.rivals) {
    rival.distance = rival.along = rider.distance + RIVAL_WAY.shows + 60 + rival.seat * 30;
    rival.speed = 55;
  }
  for (let time = 0; time < 16; time += STEP) {
    rider.distance += rider.speed * STEP;
    field.step(rider, null, STEP);
    for (const { seat, way, distance } of field.rivals) if (distance > main(SKY.nose)) chosen.add(`${seat} ${way}`);
    assert.ok(field.split < 1e-6, `the wave is ${field.split} ahead`);
  }
  assert.deepEqual([...chosen].sort(), ['0 bridge', '1 bridge', '2 bridge']);
});

test('the group is together again where the ways join', () => {
  for (const way of ['sky', 'bridge'] as const) {
    let before: number = track.length;
    const gaps: number[] = [];
    cruise({ pace: 55, way, laps: 2 }, (rider, { rivals }) => {
      const joins = main(SKY.closes);
      if (before < joins && rider.station >= joins) gaps.push(...rivals.map(({ distance }) => Math.abs(distance - rider.distance)));
      before = rider.station;
    });
    assert.ok(gaps.length === 6 && gaps.every((gap) => gap < 45), `${way}: ${gaps.map((gap) => gap.toFixed(0)).join(' ')}`);
  }
});

test('nobody comes back inside the fork or onto the sky way, and after the race everybody takes the bridge', () => {
  const field = fresh(), rider = { distance: main(SKY.nose) - 60, lateral: 0, speed: 50, way: 'bridge' } as const;
  field.reset(rider.distance, 50, 'bridge');
  for (const rival of field.rivals) {
    const { returns } = rival;
    rival.distance = rider.distance - RIVALS.lostBehind - 40 - rival.seat * 40;
    rival.way = 'bridge';
    field.step(rider, null, STEP);
    const station = mod(rival.distance, track.length);
    assert.ok(rival.returns > returns && rival.way === 'bridge' && (station < SKY.parts - RIVAL_WAY.settles || station > main(SKY.nose)), `${rival.seat} at ${station}`);
  }
  const parade = fresh(), driver = { distance: SKY.parts - 320, lateral: 0, speed: 45 };
  parade.reset(driver.distance, 45);
  parade.retire(driver.distance + 20);
  while (driver.distance < SKY.parts + 260) {
    driver.distance += driver.speed * STEP;
    parade.step(driver, null, STEP);
    for (const rival of parade.rivals) if (mod(rival.distance, track.length) > GATE) assert.equal(rival.way, 'bridge');
  }
});

test('a race that starts again on the sky way finds everybody in the right craft', () => {
  for (const along of [SKY.leaps + 80, SKY.splashes + 60, SKY.wheels + 20]) {
    const field = fresh();
    field.reset(main(along), 60, 'sky');
    for (const rival of field.rivals) {
      assert.equal(rival.way, rival.seat === 0 ? 'bridge' : 'sky', `${rival.seat} at ${along}`);
      assert.equal(rival.craft.kind, rival.way === 'sky' ? craftKindAt(rival.along) : 'car');
    }
    const heights = field.rivals.map(({ height }) => height);
    field.step({ distance: main(along), lateral: 0, speed: 60, way: 'sky' }, null, STEP);
    for (const [seat, rival] of field.rivals.entries()) assert.ok(Math.abs(rival.height - (heights[seat] ?? 0)) < 0.5, `${seat} at ${along}: ${heights[seat]} to ${rival.height}`);
  }
});

test('a race that starts again stands the field where a fresh one would stand, whatever the wings did before', () => {
  for (const along of [SKY.leaps + 4, SKY.leaps + 80, SKY.splashes + 60, SKY.wheels - 12]) {
    const flown = fresh(), unused = fresh(), places = (field: Rivals): number[] => field.rivals.map(({ lateral }) => lateral);
    for (const { craft } of flown.rivals) Object.assign(craft.parts, { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 1 });
    for (const field of [flown, unused]) field.reset(main(along), 60, 'sky');
    assert.deepEqual(places(flown), places(unused), `${along}`);
  }
});

test('planes and boats of the field keep clear of each other over whole laps', () => {
  for (const pace of [46, 58]) {
    cruise({ pace, way: 'sky', laps: 2 }, (_, { rivals }) => {
      for (const [i, a] of rivals.entries()) {
        for (const b of rivals.slice(i + 1)) {
          if (Math.abs(a.height - b.height) >= ROAD_CONTACT.craft.near) continue;
          const depth = overlapOf(a.body.hull, a.body, b.body.hull, b.body)?.depth ?? 0;
          assert.ok(depth < 0.02, `${pace}: rivals ${a.seat} and ${b.seat} by ${depth} at ${a.along}`);
        }
      }
    });
  }
  assert.ok(GORE.early > 0);
});

test('a car on the second way has that way under its wheels, and every other one has the road', () => {
  const place = { along: 1500, distance: 1496 };
  assert.deepEqual(footingOf({ ...place, way: 'sky' }, track, ways), { track: ways.sky.track, metres: 1500 });
  assert.deepEqual(footingOf({ ...place, way: 'bridge' }, track, ways), { track, metres: 1496 });
  assert.deepEqual(footingOf({ ...place, way: 'sky' }, track, null), { track, metres: 1496 });
});
