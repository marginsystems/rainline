const root = process.env.ROOT;
const { createCourseDrive } = await import(`${root}/sim/mirage/course-drive.ts`);
const { createCar, moveAlongTrack, IDLE_INPUT } = await import(`${root}/sim/car.ts`);
const { createLapDriver } = await import(`${root}/src/lap-driver.ts`);
const { drivenTrack } = await import(`${root}/sim/mirage/swell.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const { createRoadTraffic } = await import(`${root}/sim/mirage/road-traffic.ts`);
const { RoadContacts } = await import(`${root}/sim/mirage/road-contacts.ts`);
const { seededRandom } = await import(`${root}/src/world/random.ts`);
const hump = await import(`${root}/sim/mirage/hump.ts`);
const track = drivenTrack(MIRAGE_COAST), STEP = 1 / Number(process.env.HZ ?? 120), wet = Number(process.env.WET ?? 0);
const from = Number(process.env.AT ?? 2130), withTraffic = process.env.TRAFFIC !== '0';
for (const seed of (process.env.SEEDS ?? '7').split(',').map(Number)) for (const pace of (process.env.PACES ?? '0.45').split(',').map(Number)) {
  const course = await createCourseDrive(track, true), car = createCar(track), v = 70 / 3.6;
  moveAlongTrack(car, track, from);
  car.distance = from - track.length;
  car.vx = Math.sin(car.yaw) * v; car.vz = Math.cos(car.yaw) * v; course.reset(car);
  const pilot = createLapDriver(() => course.circuit, pace, () => IDLE_INPUT, () => []);
  const road = createRoadTraffic(track, seededRandom(seed)), traffic = withTraffic ? road.fill(car.distance, 26) : null;
  const contacts = new RoadContacts(() => ({ track, circuit: course.circuit, way: course.way.name, craft: course.ride.craft, traffic, rivals: null, bodyY: course.ride.bodyY, advance: (it, dt) => { if (traffic) road.step(traffic, it.distance, it.lateral, dt); } }));
  let sunkAt = 0, worst = 9;
  const lines = [];
  for (let time = 0; time < 40 && car.distance < 330; time += STEP) {
    const input = pilot(car, STEP); course.step(car, input, track, STEP, wet, traffic ? contacts : undefined);
    const lift = contacts.lift, taken = contacts.take();
    hump.followHump(car.distance, 'races', STEP);
    if (car.distance < 20) continue;
    const ground = course.circuit.relief.height(car.progress, car.lateral, 0), gap = (course.ride.bodyY ?? 0) - ground;
    worst = Math.min(worst, gap);
    if (gap < -0.4 && !sunkAt) { sunkAt = car.progress; }
    const near = (traffic?.vehicles ?? []).filter((it) => !it.hidden && Math.abs(it.distance - car.distance) < 14).map((it) => `${it.kind} at ${(it.distance - car.distance).toFixed(1)} lateral ${it.lateral.toFixed(1)}`).join('; ');
    if (car.progress > 84 && car.progress < 190) lines.push(`${time.toFixed(3)} s ${car.progress.toFixed(1)} m lateral ${car.lateral.toFixed(2)} ${(car.speed * 2.237).toFixed(0)} mph road ${ground.toFixed(2)} body ${(course.ride.bodyY ?? 0).toFixed(2)} gap ${gap.toFixed(2)} climb ${course.ride.climb.toFixed(1)} ${course.ride.grounded ? 'on ' : 'AIR'} land ${course.ride.landingSpeed.toFixed(1)}${lift ? ` LIFT to ${lift.y.toFixed(2)} climb ${lift.climb.toFixed(1)}` : ''}${taken.hits.length ? ` hits ${taken.hits.length}` : ''} ${near}`);
  }
  console.log('seed', seed, 'pace', pace, 'lowest', worst.toFixed(2), sunkAt ? `FELL THROUGH at ${sunkAt.toFixed(0)} m` : 'stays on top');
  if (process.env.VERBOSE === '1') console.log(lines.filter((_, i) => i % Number(process.env.EVERY ?? 3) === 0).join('\n'));
}
process.exit(0);
