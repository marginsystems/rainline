const root = process.env.ROOT;
const { createCourseDrive } = await import(`${root}/sim/mirage/course-drive.ts`);
const { createCar, moveAlongTrack, IDLE_INPUT } = await import(`${root}/sim/car.ts`);
const { createLapDriver } = await import(`${root}/src/lap-driver.ts`);
const { drivenTrack } = await import(`${root}/sim/mirage/swell.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const hump = await import(`${root}/sim/mirage/hump.ts`);
const track = drivenTrack(MIRAGE_COAST), STEP = 1 / 120, boost = process.env.BOOST === '1';
const course = await createCourseDrive(track, true), car = createCar(track);
moveAlongTrack(car, track, track.length - 13); car.distance = -13; course.reset(car); hump.settleHump(-13);
for (let t = 0; t < 3.35; t += STEP) hump.followHump(car.distance, 'counts', STEP);
const pilot = createLapDriver(() => course.circuit, 1.15, () => IDLE_INPUT, () => []);
let n = 0;
for (let time = 0; time < 22 && car.distance < 200; time += STEP) {
  const plan = pilot(car, STEP);
  course.step(car, { ...plan, throttle: 1, brake: 0, boost }, track, STEP, 0);
  hump.followHump(car.distance, 'races', STEP);
  const h = (s) => course.circuit.relief.height(s, car.lateral, 0), ground = h(car.progress), y = course.ride.bodyY ?? 0;
  const slope = (h(car.progress + 1) - h(car.progress - 1)) / 2, bend = (h(car.progress + 3) - 2 * ground + h(car.progress - 3)) / 9;
  n += 1;
  if (car.distance > Number(process.env.FROM ?? 108) && n % 4 === 0) console.log(`${car.distance.toFixed(1)} m ${(car.speed * 2.237).toFixed(0)} mph road ${ground.toFixed(2)} gap ${(y - ground).toFixed(2)} slope ${slope.toFixed(3)} pushes ${(bend * car.speed * car.speed).toFixed(1)} m/s2  sinking ${(course.ride.climb - slope * car.speed).toFixed(1)} m/s  ${course.ride.grounded ? 'on ' : 'AIR'} lateral ${car.lateral.toFixed(2)} wheels ${Array.from(course.ride.offsets ?? []).map((o) => o.toFixed(2)).join(' ')}`);
}
process.exit(0);
