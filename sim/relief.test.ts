import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from './car.ts';
import { Fixtures } from './coastline/fixtures.ts';
import { createCircuitDrive } from './coastline/race.ts';
import { VEHICLE_PHYS } from './coastline/spec.ts';
import { JUMP, MIRAGE_COAST, SPAN, STATION, VOID, WIDTH } from './mirage/course.ts';
import { deckStruck, gradeOf, guideAlongRails, launch, railOffset, rescueAt } from './relief.ts';
import { buildTrack, sampleAt } from './track.ts';

const track = buildTrack(MIRAGE_COAST), relief = track.relief;
const DT = 1 / 120;

test('the rails narrow onto the bridge and open again on the shore', () => {
  assert.ok(relief);
  assert.equal(railOffset(track, relief, 200), WIDTH.wall);
  for (const station of [STATION.rampFrom, 1600, STATION.shoreFrom]) assert.equal(railOffset(track, relief, station), SPAN.halfWidth);
  assert.equal(railOffset(track, relief, STATION.shoreFrom + 60), WIDTH.wall);
});

test('the grade under a car ignores the drop beyond the edge of a deck', () => {
  const near = (grade: number, wanted: number): void => assert.ok(Math.abs(grade - wanted) < 1e-9, `${grade} instead of ${wanted}`);
  near(gradeOf(1, 1.1, 1.3, 1), 0.15);
  near(gradeOf(1, 1.1, VOID, 1), 0.1);
  near(gradeOf(VOID, 1.1, 1.3, 1), 0.2);
  near(gradeOf(VOID, 1.1, VOID, 1), 0);
});

test('a rail pushes the car back inside and takes away only the outward speed', () => {
  assert.ok(relief);
  const index = 200, at = sampleAt(track, index);
  const x = at.x + at.nx * 13, z = at.z + at.nz * 13, vx = at.tx * 50 + at.nx * 6, vz = at.tz * 50 + at.nz * 6;
  const guided = guideAlongRails(track, relief, index, x, z, vx, vz, 0.95);
  assert.ok(guided);
  assert.ok(Math.abs((guided.x - at.x) * at.nx + (guided.z - at.z) * at.nz - (WIDTH.wall - 0.95)) < 1e-6);
  assert.ok(Math.abs(guided.vx * at.tx + guided.vz * at.tz - 50) < 1e-6);
  assert.ok(guided.vx * at.nx + guided.vz * at.nz <= 0);
  assert.equal(guideAlongRails(track, relief, index, at.x, at.z, vx, vz, 0.95), null);
});

test('where a rail fits snugly the corner of a turned car meets it, and a nose that points at it is led along', () => {
  assert.ok(relief);
  const snug = { ...relief, snug: [0, 1000] as const }, index = 200, at = sampleAt(track, index), ahead = Math.atan2(at.tx, at.tz), halfWidth = 0.98, halfLength = 2.25;
  const guide = (lateral: number, turned: number): ReturnType<typeof guideAlongRails> => guideAlongRails(track, snug, index, at.x + at.nx * lateral, at.z + at.nz * lateral, at.tx * 50, at.tz * 50, halfWidth, { yaw: ahead + turned, halfLength });
  const out = ({ x, z }: { x: number; z: number }): number => (x - at.x) * at.nx + (z - at.z) * at.nz;
  for (const turned of [0, 0.1, 0.25, -0.25]) {
    const guided = guide(WIDTH.wall, turned);
    assert.ok(guided);
    assert.ok(Math.abs(out(guided) + halfWidth * Math.cos(turned) + halfLength * Math.abs(Math.sin(turned)) - WIDTH.wall) < 1e-6, String(turned));
    assert.ok(Math.abs(guided.yaw - (turned > 0 ? ahead : ahead + turned)) < 1e-9);
  }
  const beside = guide(WIDTH.wall - halfWidth - 0.2, 0.01), apart = guide(WIDTH.wall - halfWidth - 1, 0.01);
  assert.ok(beside && Math.abs(out(beside) - (WIDTH.wall - halfWidth - 0.2)) < 1e-9 && beside.closing === 0);
  assert.equal(apart, null);
});

test('the jump helps a little: less weight than on the road, never a glide', () => {
  assert.ok(relief);
  for (const speed of [30, 45, 55, 65, 78]) {
    const flight = launch(relief, STATION.rampTo, speed, 2.9, speed * 0.153, VEHICLE_PHYS.earthGravity);
    assert.ok(flight && flight.climb <= JUMP.climb && flight.gravityScale >= 1 && flight.gravityScale < VEHICLE_PHYS.gravityScale, String(speed));
  }
  assert.equal(launch(relief, 900, 50, 0, 3, VEHICLE_PHYS.earthGravity), null);
});

test('only a nose that meets the edge of the deck too low is stopped by it', () => {
  assert.ok(relief);
  const edge = STATION.spanFrom;
  assert.equal(deckStruck(relief, edge - 0.3, edge + 0.2, SPAN.height - JUMP.step + 0.01), null);
  assert.equal(deckStruck(relief, edge + 0.2, edge + 0.7, SPAN.height - 2), null);
  assert.ok(deckStruck(relief, edge - 0.3, edge + 0.2, SPAN.height - 2));
});

test('only a car in the water under the open deck is rescued', () => {
  assert.ok(relief);
  assert.equal(rescueAt(relief, 1600, 4.3, 4.3), null);
  assert.equal(rescueAt(relief, 1440, -3, -60), null);
  assert.ok(rescueAt(relief, 1440, -6.6, -60));
  assert.equal(rescueAt(relief, 300, -7, 0), null);
});

class Held extends Fixtures {
  override step(): boolean { return true; }
}

test('two short dips under the open deck do not add up to one long one', async () => {
  const car = createCar(track), drive = await createCircuitDrive(track), hold = new Held([]);
  const dip = (y: number, seconds: number): void => {
    hold.lift = { y, climb: 0 };
    for (let i = 0; i < seconds / DT; i++) drive.step(car, IDLE_INPUT, track, DT, 0, hold);
  };
  try {
    moveAlongTrack(car, track, STATION.rampTo + 20);
    drive.reset(car);
    dip(-7, 0.4);
    assert.ok(drive.ride.sunk > 0.3 && !drive.ride.grounded, `${drive.ride.sunk}`);
    dip(-3, 0.1);
    assert.equal(drive.ride.sunk, 0);
    dip(-7, 0.4);
    assert.ok(drive.ride.sunk > 0.3 && car.progress > STATION.rampTo, `${drive.ride.sunk} at ${car.progress}`);
    dip(-7, 0.3);
    assert.ok(car.progress < STATION.rampTo, `${car.progress}`);
  } finally {
    drive.dispose();
  }
});

async function leap(speed: number, lateral = 0, boost = false) {
  const car = createCar(track), drive = await createCircuitDrive(track);
  try {
    moveAlongTrack(car, track, STATION.rampFrom - 4);
    const at = sampleAt(track, car.trackIndex);
    car.x += at.nx * lateral;
    car.z += at.nz * lateral;
    car.vx = Math.sin(car.yaw) * speed;
    car.vz = Math.cos(car.yaw) * speed;
    car.speed = car.forwardSpeed = speed;
    drive.reset(car);
    let seconds = 0, lip = 0, landed = 0, furthest = 0, sunk = 0, hit = 0, damage = 0;
    for (let i = 0; i < 120 * 12 && !landed && !drive.ride.rescued; i++) {
      drive.step(car, { ...IDLE_INPUT, throttle: 1, boost }, track, DT, 0);
      if (drive.ride.rescued) break;
      if (drive.ride.flight) {
        lip ||= car.speed;
        seconds += DT;
        furthest = Math.max(furthest, car.progress);
        hit = Math.max(hit, car.impact);
        damage = car.damage;
        sunk = Math.max(sunk, drive.ride.sunk);
      } else if (lip) landed = car.progress;
    }
    return { car, drive, lip, seconds, landed, furthest, sunk, hit, damage };
  } finally {
    drive.dispose();
  }
}

test('a car that is fast enough clears the open deck, lands soon and stays whole', async () => {
  for (const [speed, lateral, boost] of [[JUMP.clears - 2.4, 0, false], [54, 3, false], [60, -3, false], [70, 2, true]] as const) {
    const { car, lip, seconds, landed } = await leap(speed, lateral, boost), told = `${lip.toFixed(1)} m/s lands at ${landed.toFixed(0)} after ${seconds.toFixed(2)} s`;
    assert.ok(lip >= JUMP.clears && landed >= STATION.spanFrom - 2 && landed < STATION.rampTo + JUMP.metres + 2, told);
    assert.ok(seconds > 0.9 && seconds < 1.4, told);
    assert.equal(car.damage, 0);
  }
});

test('a car that is too slow meets the edge of the deck, falls into the sea and starts again whole, fast enough and on the same lap', async () => {
  for (const speed of [20, 34, 42]) {
    const { car, lip, landed, furthest, sunk, hit, damage } = await leap(speed), told = `${lip.toFixed(1)} m/s`;
    assert.ok(lip < JUMP.clears && landed === 0 && furthest < STATION.spanFrom, told);
    assert.ok(sunk > 0.4, told);
    if (lip > 38) assert.ok(hit > 30 && damage > 0.3, told);
    assert.equal(car.damage, 0);
    assert.ok(car.progress < STATION.rampFrom && car.speed > 40 && Math.abs(car.distance - (car.progress - track.length)) < 1e-6, told);
  }
});

test('a car that stops short is put back before the ramp and stays on the same lap', async () => {
  const car = createCar(track), drive = await createCircuitDrive(track);
  try {
    moveAlongTrack(car, track, STATION.rampTo - 12);
    drive.reset(car);
    let rescued = false;
    for (let i = 0; i < 120 * 12 && !rescued; i++) {
      drive.step(car, { ...IDLE_INPUT, throttle: 0.35 }, track, DT, 0);
      rescued = drive.ride.rescued;
    }
    assert.ok(rescued);
    assert.ok(car.progress < STATION.rampFrom && car.speed > 40);
    assert.ok(Math.abs(car.distance - (car.progress - track.length)) < 1e-6);
  } finally {
    drive.dispose();
  }
});
