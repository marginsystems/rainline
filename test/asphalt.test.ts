import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../sim/car.ts';
import { clamp, wrapAngle } from '../sim/math.ts';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { createCourseDrive } from '../sim/mirage/course-drive.ts';
import { ASPHALT, SKY, type Way } from '../sim/mirage/sky-way.ts';
import { drivenTrack, SWELL } from '../sim/mirage/swell.ts';
import { onTarmac, railOffset } from '../sim/relief.ts';
import { surfaceHeight } from '../sim/track-surface.ts';
import { sampleAt } from '../sim/track.ts';
import { GROUND } from '../src/world/mirage/ground.ts';
import { VERGE } from '../src/world/mirage/ground-plan.ts';
import { besideMain, rampRow, slipRow, slipTo, waysOf } from '../src/world/mirage/way-deck.ts';

const STEP = 1 / 120, HALF_CAR = 0.95, main = drivenTrack(MIRAGE_COAST), ways = waysOf(main), { bridge, sky, aside } = ways;

interface Stretch {
  readonly name: string;
  readonly way: Way;
  readonly from: number;
  readonly to: number;
  readonly wider: boolean;
  drawn(along: number): readonly [right: number, left: number];
}

const joinedTo = (along: number): readonly [number, number] => [along < slipTo(main) ? slipRow(main, along).right : -GROUND.edge - aside(along), VERGE.from - aside(along)];

const STRETCHES: readonly Stretch[] = [
  { name: 'the fork on the first way', way: bridge, from: ASPHALT.from, to: sky.toMain(SKY.nose) - 1, wider: true, drawn: () => [-GROUND.edge, GROUND.edge] },
  { name: 'the fork on the second way', way: sky, from: SKY.parts, to: SKY.nose, wider: false, drawn: (along) => [-GROUND.edge - aside(along), rampRow(main, along).left] },
  { name: 'the ramp into the air', way: sky, from: SKY.nose, to: SKY.leaps - 1, wider: false, drawn: (along) => { const { right, left } = rampRow(main, along); return [right, left]; } },
  { name: 'the ramp out of the sea', way: sky, from: SKY.wheels, to: SKY.closes - 1, wider: false, drawn: (along) => { const { right, left } = slipRow(main, along); return [right, left]; } },
  { name: 'the join on the second way', way: sky, from: SKY.closes, to: SKY.merges + 24, wider: true, drawn: joinedTo },
  { name: 'the join on the first way', way: bridge, from: sky.toMain(SKY.closes) + 1, to: SWELL.from, wider: true, drawn: (station) => { const along = sky.fromMain(station), [right, left] = joinedTo(along); return [right + aside(along), left + aside(along)]; } },
  { name: 'the raised bend on the first way', way: bridge, from: SWELL.from, to: SWELL.to - 1, wider: true, drawn: () => [-GROUND.edge, SWELL.outer] },
  { name: 'the raised bend on the second way', way: sky, from: sky.fromMain(SWELL.from), to: sky.fromMain(SWELL.to) - 1, wider: true, drawn: () => [-GROUND.edge, SWELL.outer] },
];

test('wherever asphalt is drawn between the rails of the fork, the sea ramp and the raised bend, a car is on the road', () => {
  for (const { name, way: { track }, from, to, wider, drawn } of STRETCHES) {
    const { relief } = track, plain = track.halfWidth + track.kerbWidth;
    let places = 0, beyond = 0;
    assert.ok(relief);
    for (let along = from; along <= to; along += 4) {
      const [right, left] = drawn(along), last = Math.min(left, railOffset(track, relief, along, 1) - HALF_CAR);
      for (let lateral = Math.max(right, HALF_CAR - railOffset(track, relief, along, -1)); lateral <= last; lateral += 0.2, places++) {
        assert.ok(onTarmac(track, along, lateral), `${name}: gravel at ${along}, ${lateral.toFixed(1)} beside the middle`);
        if (Math.abs(lateral) > plain) beyond++;
      }
    }
    assert.ok(places > 500 && beyond > 0 === wider, `${name}: ${beyond} of ${places}`);
  }
});

test('the verge stays gravel, and so does the edge of the road everywhere else', () => {
  for (const station of [2150, 2200, 2250]) {
    const along = sky.fromMain(station);
    assert.ok(!onTarmac(bridge.track, station, 11.2) && !onTarmac(sky.track, along, 11.2 - aside(along)), `${station}`);
  }
  for (const [station, lateral] of [[100, 11], [900, -11], [ASPHALT.from - 1, 11], [2100, -11], [SWELL.to + 1, -11]] as const) assert.ok(!onTarmac(bridge.track, station, lateral), `${station}`);
  for (const station of [ASPHALT.from + 20, 2200, 2440]) assert.ok(!onTarmac(main, station, 11) && !onTarmac(main, station, -11), `the road without a fork at ${station}`);
});

test('no kerb is left where the ways part and meet, and the road beside them keeps its own', () => {
  const wheel = ({ track }: Way, along: number, lateral: number): number => track.relief?.height(along, lateral, surfaceHeight(track, lateral)) ?? Number.NaN;
  const paint = (station: number, lateral: number): number => main.relief?.height(station, lateral, 0) ?? Number.NaN;
  for (let across = 0; across <= 12.4; across += 0.2) {
    for (let station = ASPHALT.from; station < SKY.nose - 4; station += 6) assert.ok(Math.abs(wheel(bridge, station, across) - paint(station, across)) < 1e-9, `fork ${station} ${across}`);
    for (let along = SKY.closes; along < SKY.merges + 20; along += 6) {
      const station = sky.toMain(along), side = -across - aside(along), spot = besideMain(main, along, side);
      assert.ok(Math.abs(wheel(bridge, station, -across) - paint(station, -across)) < 1e-9, `join on the first way ${along} ${across}`);
      if (spot.lateral <= 0) assert.ok(Math.abs(wheel(sky, along, side) - paint(spot.station, spot.lateral)) < 0.02, `join on the second way ${along} ${across}`);
    }
  }
  for (const [station, lateral] of [[1250, -10.6], [2200, 10.6], [900, 10.6], [900, -10.6]] as const) assert.ok(wheel(bridge, station, lateral) - paint(station, lateral) > 0.06, `${station}`);
});

test('a car that has left the ramp for the middle of the main road keeps its grip, its speed and the sound of asphalt', async () => {
  const course = await createCourseDrive(main, true), car = createCar(main), start = SKY.closes + 10, speed = 50;
  moveAlongTrack(car, main, sky.toMain(start));
  const { x, z, yaw } = car;
  course.enter(car, 'sky');
  Object.assign(car, { x, z, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
  course.reset(car);
  let widest = 0;
  for (let time = 0; time < 4 && course.stationOf(car) < SWELL.from; time += STEP) {
    const { tx, tz } = sampleAt(main, Math.round(course.stationOf(car) / main.spacing)), away = wrapAngle(car.yaw - Math.atan2(tx, tz));
    course.step(car, { ...IDLE_INPUT, throttle: 1, steer: clamp(-away * 6 - car.yawRate * 0.3, -1, 1) }, main, STEP, 0);
    assert.ok(car.onRoad, `gravel at ${course.stationOf(car).toFixed(0)}, ${car.lateral.toFixed(1)} on ${course.way.name}`);
    if (course.way.name === 'sky') widest = Math.max(widest, car.lateral);
  }
  course.dispose();
  assert.ok(widest > main.halfWidth + main.kerbWidth && course.way.name === 'bridge' && car.speed > speed, `${widest} ${course.way.name} ${car.speed}`);
});
