const root = process.env.ROOT + '/';
const { createCar, IDLE_INPUT, moveAlongTrack } = await import(`${root}sim/car.ts`);
const { createCourseDrive } = await import(`${root}sim/mirage/course-drive.ts`);
const { drivenTrack } = await import(`${root}sim/mirage/swell.ts`);
const { MIRAGE_COAST } = await import(`${root}sim/mirage/course.ts`);
const { createLapDriver } = await import(`${root}src/lap-driver.ts`);
const { createRoadTraffic, ROAD_TRAFFIC } = await import(`${root}sim/mirage/road-traffic.ts`);
const { firstTraffic } = await import(`${root}src/world/road-race.ts`);
const { seededRandom } = await import(`${root}src/world/random.ts`);
const { settleHump } = await import(`${root}sim/mirage/hump.ts`);
const STEP = 1 / 120, track = drivenTrack(MIRAGE_COAST), course = await createCourseDrive(track, true), car = createCar(track);
moveAlongTrack(car, track, 2130);
const v = 70 / 3.6; Object.assign(car, { vx: Math.sin(car.yaw) * v, vz: Math.cos(car.yaw) * v, speed: v, forwardSpeed: v });
course.reset(car); settleHump(-465);
const road = createRoadTraffic(track, seededRandom(7));
const START = Number(process.env.FIRST ?? firstTraffic(car.distance, true)), traffic = road.fill(car.distance, START);
const driver = createLapDriver(() => course.circuit, 0.45, () => IDLE_INPUT, () => []);
const near = new Map();
for (let time = 0, i = 0; time < 24; time += STEP, i++) {
  course.step(car, driver(car, STEP), track, STEP, 0);
  road.step(traffic, car.distance, car.lateral, STEP);
  for (const [k, x] of traffic.vehicles.entries()) {
    if (x.hidden) continue;
    const ahead = x.distance - (car.distance - 5), side = x.lateral - car.lateral;
    if (Math.abs(ahead) < 9 && i % 2 === 0) { const row = near.get(k) ?? []; row.push([Math.round(time * 60), +ahead.toFixed(1), +side.toFixed(2)]); near.set(k, row); }
  }
}
for (const [k, rows] of near) { const x = traffic.vehicles[k]; console.log(x.kind, 'way', x.direction, 'near camera frames', rows[0][0], '-', rows.at(-1)[0], 'side', rows[Math.floor(rows.length / 2)][2]); }
process.exit(0);
