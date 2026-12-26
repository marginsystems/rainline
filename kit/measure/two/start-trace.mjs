const root = process.env.ROOT;
const { createCourseDrive } = await import(`${root}/sim/mirage/course-drive.ts`);
const { createCar, moveAlongTrack, IDLE_INPUT } = await import(`${root}/sim/car.ts`);
const { createLapDriver } = await import(`${root}/src/lap-driver.ts`);
const { drivenTrack } = await import(`${root}/sim/mirage/swell.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const hump = await import(`${root}/sim/mirage/hump.ts`);
const track = drivenTrack(MIRAGE_COAST), STEP = 1 / 120;
for (const [name, pace, boost, wait, tank] of [['full throttle', 1.15, false, 0, 1], ['throttle and boost from GO, full tank', 1.15, true, 0, 1], ['boost from GO, half tank', 1.15, true, 0, 0.5], ['boost, waits 3 s', 1.15, true, 3, 1]]) {
  const course = await createCourseDrive(track, true), car = createCar(track);
  moveAlongTrack(car, track, track.length - 13); car.distance = -13; course.reset(car); hump.settleHump(-13); car.boost = tank;
  for (let t = 0; t < 3.35; t += STEP) hump.followHump(car.distance, 'counts', STEP);
  const pilot = createLapDriver(() => course.circuit, pace, () => IDLE_INPUT, () => []);
  let worst = 9, at = 0, air = 0, land = 0, landAt = 0, over = 0, crown = 0, damage = 0;
  const speeds = {};
  for (let time = 0; time < 22 && car.distance < 330; time += STEP) {
    const plan = pilot(car, STEP), input = time < wait ? { ...plan, throttle: 0, brake: 1, boost: false } : { ...plan, throttle: 1, brake: 0, boost };
    course.step(car, input, track, STEP, 0);
    hump.followHump(car.distance, 'races', STEP);
    const ground = course.circuit.relief.height(car.progress, car.lateral, 0), gap = (course.ride.bodyY ?? 0) - ground;
    if (car.distance > 82 && !crown) crown = car.speed;
    for (const mark of [30, 60, 82, 100, 130, 160, 200]) if (car.distance > mark && !speeds[mark]) speeds[mark] = Math.round(car.speed * 2.237);
    if (!course.ride.grounded) { air += STEP; over = Math.max(over, gap); }
    if (course.ride.landingSpeed > land) { land = course.ride.landingSpeed; landAt = car.distance; }
    if (gap < worst) { worst = gap; at = car.distance; }
    damage = Math.max(damage, car.impact);
  }
  console.log(name.padEnd(40), 'mph at metres', JSON.stringify(speeds), 'air', air.toFixed(2), 's highest', over.toFixed(2), 'm landing', land.toFixed(1), 'at', landAt.toFixed(0), 'lowest', worst.toFixed(2), 'at', at.toFixed(0), 'impact', damage.toFixed(1));
}
process.exit(0);
