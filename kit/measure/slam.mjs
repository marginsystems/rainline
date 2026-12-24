const root = process.argv[2]; process.chdir(root);
const { createCar, followTrack, moveAlongTrack } = await import(`${root}/sim/car.ts`), { buildTrack, sampleAt } = await import(`${root}/sim/track.ts`), { createVehicle } = await import(`${root}/sim/traffic.ts`), { carHull, overlapOf } = await import(`${root}/sim/world/car-hull.ts`), { COURSE_RELIEF, MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`), { RoadContacts } = await import(`${root}/sim/mirage/road-contacts.ts`), { createRoadTraffic, ROAD_TRAFFIC } = await import(`${root}/sim/mirage/road-traffic.ts`), { createTrafficBodies, TRAFFIC_BODIES } = await import(`${root}/sim/mirage/traffic-bodies.ts`);
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120;
function meet({ kind = 'car', direction = 1, ahead = 9, speed = 55, side = 0, aside = 0, palette }) {
  const car = createCar(track), road = createRoadTraffic(track, () => 0.4), traffic = road.fill(-2000), lane = -ROAD_TRAFFIC.lane * direction, bodies = createTrafficBodies(track, COURSE_RELIEF), hull = carHull('player');
  moveAlongTrack(car, track, 300);
  const vehicle = createVehicle(kind, car.distance + ahead, lane, 20, direction), { nx, nz, tx, tz } = sampleAt(track, car.trackIndex);
  if (palette !== undefined) vehicle.palette = palette;
  traffic.vehicles.splice(0, traffic.vehicles.length, vehicle);
  Object.assign(car, { x: car.x + nx * (lane + side), z: car.z + nz * (lane + side), vx: tx * speed + nx * aside, vz: tz * speed + nz * aside, speed });
  followTrack(car, track, car.trackIndex);
  const contacts = new RoadContacts(() => ({ track, traffic, rivals: null, bodyY: null, advance: ({ distance, lateral }, dt) => road.step(traffic, distance, lateral, dt) }));
  let deepest = 0, hardest = 0, first = null;
  for (let i = 0; i < 3 / STEP; i++) {
    car.x += car.vx * STEP; car.z += car.vz * STEP; car.yaw += car.yawRate * STEP; car.yawRate *= 0.98;
    contacts.step(car, STEP); followTrack(car, track, car.trackIndex); car.speed = Math.hypot(car.vx, car.vz);
    const { ram } = contacts.take(), body = vehicle.hidden ? null : bodies.bodyOf(vehicle, STEP);
    if (ram && !first) first = { at: +(i * STEP).toFixed(3), impact: +ram.impact.toFixed(2), wreck: vehicle.flying };
    hardest = Math.max(hardest, ram?.impact ?? 0);
    if (body) deepest = Math.max(deepest, overlapOf(hull, car, body.hull, body)?.depth ?? 0);
  }
  return { deepestMm: +(deepest * 1000).toFixed(3), hardest: +hardest.toFixed(2), wrecked: vehicle.flying, first, pace: +vehicle.pace.toFixed(1) };
}
console.log('default palette of a car', createVehicle('car', 0, 0, 20, 1).palette);
for (const [palette, name] of TRAFFIC_BODIES.models.car.entries()) console.log(name.padEnd(13), 'behind', JSON.stringify(meet({ palette })), '| side 11', JSON.stringify(meet({ palette, ahead: 0, side: 3.2, aside: -11, speed: 20 })), '| head-on', JSON.stringify(meet({ palette, direction: -1, ahead: 14 })));
for (const aside of [-9, -10, -11, -12, -13, -14]) console.log('side', aside, TRAFFIC_BODIES.models.car.map((name, palette) => { const { hardest, wrecked } = meet({ palette, ahead: 0, side: 3.2, aside, speed: 20 }); return `${name} ${hardest}${wrecked ? ' wreck' : ''}`; }).join(' | '));
console.log('light and hard for every car');
for (const [palette, name] of TRAFFIC_BODIES.models.car.entries()) {
  const lights = [{ speed: 24, ahead: 7.5 }, { ahead: 0, side: 2.6, aside: -2, speed: 20 }, { ahead: 0, side: 3.2, aside: -9, speed: 20 }].map((hit) => meet({ ...hit, palette })), hards = [{}, { ahead: 0, side: 3.2, aside: -13, speed: 20 }, { direction: -1, ahead: 14 }].map((hit) => meet({ ...hit, palette }));
  console.log(name.padEnd(13), 'light', lights.map((r) => `${r.hardest}${r.wrecked ? ' WRECK' : ''} ${r.deepestMm} mm pace ${r.pace}`).join(', '), '| hard', hards.map((r) => `${r.hardest}${r.wrecked ? ' wreck' : ' NOT'} ${r.deepestMm} mm`).join(', '));
}
