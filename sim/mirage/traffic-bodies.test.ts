import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBody, vec } from '../body.ts';
import { createCar, followTrack, moveAlongTrack } from '../car.ts';
import { buildTrack, sampleAt } from '../track.ts';
import { createVehicle, VEHICLE_MODELS, type VehicleKind } from '../traffic.ts';
import { carHull, overlapOf } from '../world/car-hull.ts';
import { HULL_SIDES } from '../world/hulls.ts';
import { COURSE_RELIEF, MIRAGE_COAST } from './course.ts';
import { RoadContacts } from './road-contacts.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from './road-traffic.ts';
import { createTrafficBodies, outerCorners, sliceOf, trafficHull, TRAFFIC_BODIES } from './traffic-bodies.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, DEEPEST = 0.0005;

interface Meeting {
  readonly kind?: VehicleKind;
  readonly direction?: 1 | -1;
  readonly ahead?: number;
  readonly speed?: number;
  readonly side?: number;
  readonly aside?: number;
  readonly palette?: number;
}

function meet({ kind = 'car', direction = 1, ahead = 9, speed = 55, side = 0, aside = 0, palette = 0 }: Meeting) {
  const car = createCar(track), road = createRoadTraffic(track, () => 0.4), traffic = road.fill(-2000), lane = -ROAD_TRAFFIC.lane * direction, bodies = createTrafficBodies(track, COURSE_RELIEF), hull = carHull('player');
  moveAlongTrack(car, track, 300);
  const vehicle = createVehicle(kind, car.distance + ahead, lane, 20, direction), { nx, nz, tx, tz } = sampleAt(track, car.trackIndex);
  vehicle.palette = palette;
  traffic.vehicles.splice(0, traffic.vehicles.length, vehicle);
  Object.assign(car, { x: car.x + nx * (lane + side), z: car.z + nz * (lane + side), vx: tx * speed + nx * aside, vz: tz * speed + nz * aside, speed });
  followTrack(car, track, car.trackIndex);
  const contacts = new RoadContacts(() => ({ track, traffic, rivals: null, bodyY: null, advance: ({ distance, lateral }, dt) => road.step(traffic, distance, lateral, dt) }));
  let deepest = 0, hardest = 0, left = 0;
  for (let i = 0; i < 3 / STEP; i++) {
    car.x += car.vx * STEP;
    car.z += car.vz * STEP;
    car.yaw += car.yawRate * STEP;
    car.yawRate *= 0.98;
    contacts.step(car, STEP);
    followTrack(car, track, car.trackIndex);
    car.speed = Math.hypot(car.vx, car.vz);
    const { ram } = contacts.take(), body = vehicle.hidden ? null : bodies.bodyOf(vehicle, STEP);
    if (ram && hardest === 0) left = car.speed;
    hardest = Math.max(hardest, ram?.impact ?? 0);
    if (body) deepest = Math.max(deepest, overlapOf(hull, car, body.hull, body)?.depth ?? 0);
  }
  return { deepest, hardest, left, wrecked: vehicle.flying, pace: vehicle.pace, lateral: vehicle.lateral };
}

test('every traffic model has its own outline, as long as the model and never wider than its mirrors', () => {
  for (const kind of ['car', 'van', 'truck', 'bus'] as const) {
    assert.equal(TRAFFIC_BODIES.models[kind].length, VEHICLE_MODELS[kind].length, kind);
    VEHICLE_MODELS[kind].forEach(({ width, length }, palette) => {
      const { front, rear, halfWidth } = trafficHull({ kind, palette });
      assert.ok(String(TRAFFIC_BODIES.models[kind][palette]) in HULL_SIDES, `${kind} ${palette}`);
      assert.ok(Math.abs(front - rear - length) < 0.05, `${kind} ${palette} is ${front - rear} long, not ${length}`);
      assert.ok(halfWidth * 2 < width && halfWidth * 2 > width - 0.45, `${kind} ${palette} is ${halfWidth * 2} wide, not ${width}`);
    });
  }
});

test('a wreck that lies on its side is met at the slice that is on the ground', () => {
  assert.deepEqual(outerCorners([[0, 0], [2, 0], [2, 1], [1, 0.5], [0, 1], [1, 0]]), [[0, 0], [2, 0], [2, 1], [0, 1]]);
  const hull = carHull('sedan'), upright = createBody(vec(0.9, 0.7, 2.5), 1.4).rotation, lying = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };
  assert.ok(Math.abs((sliceOf(hull, upright, 0.7, 0.7, 1)?.halfWidth ?? 0) - hull.halfWidth) < 1e-9);
  assert.ok(Math.abs((sliceOf(hull, lying, 0.7, 0.93, 1)?.halfWidth ?? 0) - 0.7) < 1e-9);
  assert.equal(sliceOf(hull, upright, 0.7, 4, 1), null);
});

test('a light touch leaves traffic driving, a hard one turns it into a wreck, and nothing sinks in', () => {
  const lights: readonly Meeting[] = [{ speed: 24, ahead: 7.5 }, { ahead: 0, side: 2.6, aside: -2, speed: 20 }, { ahead: 0, side: 3.2, aside: -9, speed: 20 }], hards: readonly Meeting[] = [{}, { ahead: 0, side: 3.2, aside: -13, speed: 20 }, { direction: -1, ahead: 14 }];
  TRAFFIC_BODIES.models.car.forEach((name, palette) => {
    for (const light of lights) {
      const { deepest, hardest, wrecked, pace } = meet({ ...light, palette });
      assert.ok(hardest > 0.5 && !wrecked && pace > 18, `${name} ${hardest} ${pace}`);
      assert.ok(deepest < DEEPEST, `${name} ${deepest}`);
    }
    for (const hard of hards) {
      const { deepest, hardest, wrecked } = meet({ ...hard, palette });
      assert.ok(hardest > TRAFFIC_BODIES.wreckFrom.side && wrecked, `${name} ${hardest}`);
      assert.ok(deepest < DEEPEST, `${name} ${deepest}`);
    }
  });
});

test('the heavier the vehicle, the more speed a hit costs', () => {
  const left = [meet({}), meet({ kind: 'van' }), meet({ kind: 'truck', ahead: 12 }), meet({ kind: 'bus', ahead: 13 })].map((hit) => hit.left);
  for (let i = 1; i < left.length; i++) assert.ok((left[i] ?? 0) < (left[i - 1] ?? 0) - 2, left.join(' '));
  assert.ok((left[0] ?? 0) > 40 && (left[3] ?? 0) > 20, left.join(' '));
});
