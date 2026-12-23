const root = process.argv[2], load = (f) => import(`${root}/${f}`);
const { createCar, followTrack, moveAlongTrack } = await load('sim/car.ts'), { buildTrack } = await load('sim/track.ts'), { MIRAGE_COAST } = await load('sim/mirage/course.ts'), { createRivals } = await load('sim/mirage/rivals.ts'), { RoadContacts } = await load('sim/mirage/road-contacts.ts'), { carHull, overlapOf } = await load('sim/world/car-hull.ts');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120;
for (const [ahead, side, faster] of [[3.6, 0, 11], [3.6, 0.6, 20], [2.2, 0.3, 5], [0.5, 1.2, 0], [-3.4, 0, -8], [1.2, 1.0, 15]]) {
  const car = createCar(track), field = createRivals(track);
  moveAlongTrack(car, track, 300); field.reset(car.distance, 45);
  for (const rival of field.rivals) if (rival.seat > 0) rival.distance = car.distance + 400 + rival.seat * 60;
  const [rival] = field.rivals, contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: null, advance: ({ distance, lateral, speed }, dt) => field.step({ distance, lateral, speed }, null, dt) }));
  Object.assign(rival, { distance: car.distance + ahead, lateral: car.lateral + side, aim: car.lateral + side, speed: 45 });
  Object.assign(car, { vx: Math.sin(car.yaw) * (45 + faster), vz: Math.cos(car.yaw) * (45 + faster) });
  const log = []; let force = 0, rise = 0, before = Infinity, out = -1, hits = 0;
  for (let i = 0; i < 90; i++) {
    car.x += car.vx * STEP; car.z += car.vz * STEP; car.yaw += car.yawRate * STEP; contacts.step(car, STEP); followTrack(car, track, car.trackIndex); car.speed = Math.hypot(car.vx, car.vz);
    const deep = overlapOf(carHull('player'), car, rival.body.hull, rival.body)?.depth ?? 0; if (i > 0) rise = Math.max(rise, deep - before); before = deep; if (deep < 0.0005 && out < 0) out = i;
    for (const hit of contacts.take().hits) { force = Math.max(force, hit.force); hits++; }
    if (i < 3 || i % 15 === 0) log.push(deep.toFixed(3));
  }
  console.log({ ahead, side, faster }, 'depth', log.join(' '), '| largest rise', rise.toFixed(4), '| out at step', out, '| force', force.toFixed(2), 'hits', hits, '| speeds', car.speed.toFixed(1), rival.speed.toFixed(1), 'loose', rival.loose?.phase ?? '-');
}
