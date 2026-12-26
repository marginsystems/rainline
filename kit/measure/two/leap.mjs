const root = process.env.ROOT;
const { createCar, moveAlongTrack, IDLE_INPUT } = await import(`${root}/sim/car.ts`);
const { createCircuitDrive } = await import(`${root}/sim/coastline/race.ts`);
const { createCourseDrive } = await import(`${root}/sim/mirage/course-drive.ts`);
const { MIRAGE_COAST, STATION } = await import(`${root}/sim/mirage/course.ts`);
const { buildTrack } = await import(`${root}/sim/track.ts`);
const { SKY } = await import(`${root}/sim/mirage/sky-way.ts`);
const track = buildTrack(MIRAGE_COAST), DT = 1 / 120;
for (const [speed, boost] of [[42, false], [47, false], [50, false], [54, false], [60, false], [66, true], [72, true]]) {
  const car = createCar(track), drive = await createCircuitDrive(track);
  moveAlongTrack(car, track, STATION.rampFrom - 4);
  car.vx = Math.sin(car.yaw) * speed; car.vz = Math.cos(car.yaw) * speed; car.speed = car.forwardSpeed = speed; drive.reset(car);
  let seconds = 0, lip = 0, climb = 0, landed = 0, high = 0, under = 0;
  for (let i = 0; i < 1440 && !landed && !drive.ride.rescued; i++) {
    drive.step(car, { ...IDLE_INPUT, throttle: 1, boost }, track, DT, 0);
    if (drive.ride.flight) { if (!lip) { lip = car.speed; climb = drive.ride.climb; } seconds += DT; high = Math.max(high, drive.ride.bodyY); } else if (lip) landed = car.progress;
  }
  for (let i = 0; i < 60 && landed; i++) { drive.step(car, { ...IDLE_INPUT, throttle: 1, boost }, track, DT, 0); under = Math.max(under, track.relief.height(car.progress, car.lateral, 0) - drive.ride.bodyY); }
  console.log(`lip ${lip.toFixed(1)} m/s climb ${climb.toFixed(2)} air ${seconds.toFixed(2)} s top ${high.toFixed(2)} m lands ${landed.toFixed(0)} deepest after ${under.toFixed(2)} damage ${car.damage.toFixed(2)}`);
}
{
  const course = await createCourseDrive(track, true), car = createCar(track);
  course.enter(car, 'sky');
  moveAlongTrack(car, course.circuit, SKY.nose - 40); car.vx = Math.sin(car.yaw) * 50; car.vz = Math.cos(car.yaw) * 50; course.reset(car);
  let was = 'car', deepest = 0;
  for (let i = 0; i < 120 * 24 && car.progress < SKY.closes; i++) {
    course.step(car, { ...IDLE_INPUT, throttle: 1 }, track, DT, 0);
    const kind = course.ride.craft?.kind ?? 'car';
    if (kind === 'car') deepest = Math.max(deepest, course.circuit.relief.height(car.progress, car.lateral, 0) - course.ride.bodyY);
    if (kind !== was) { console.log(`sky way: ${was} to ${kind} at ${car.progress.toFixed(0)} m, height ${course.ride.bodyY.toFixed(2)}, climb ${course.ride.climb.toFixed(2)}, ${car.speed.toFixed(1)} m/s`); was = kind; }
  }
  console.log('sky way: deepest on wheels', deepest.toFixed(2), 'end', car.progress.toFixed(0));
}
process.exit(0);
