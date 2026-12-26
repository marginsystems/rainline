const root = process.env.ROOT;
const { createCourseDrive } = await import(`${root}/sim/mirage/course-drive.ts`);
const { createCar, moveAlongTrack } = await import(`${root}/sim/car.ts`);
const { createKeyboardDriver } = await import(`${root}/sim/circuit-driver.ts`);
const { drivenTrack } = await import(`${root}/sim/mirage/swell.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const { followHump, settleHump } = await import(`${root}/sim/mirage/hump.ts`);
const STEP = 1 / 120, GRID = -14;
async function over(from, speed, hands, tank) {
  const track = drivenTrack(MIRAGE_COAST), course = await createCourseDrive(track, true), car = createCar(track), pilot = createKeyboardDriver(course.circuit, { reactionSeconds: 0.1, pace: 1.15, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: () => 0.5 });
  if (from > 0) { moveAlongTrack(car, track, from); car.distance = from; }
  Object.assign(car, { vx: Math.sin(car.yaw) * speed, vz: Math.cos(car.yaw) * speed, speed, forwardSpeed: speed, boost: tank });
  course.reset(car);
  let aloft = 0, longest = 0, hardest = 0, high = 0, under = 0, struck = false;
  for (let time = 0; time < 14 && car.distance < 260; time += STEP) {
    followHump(car.distance, 'races', STEP);
    course.step(car, { ...pilot(car, STEP), ...hands(time) }, course.circuit, STEP, 0);
    const { ride } = course, above = ride.bodyY - track.relief.height(car.progress, car.lateral, 0);
    high = Math.max(high, above); under = Math.max(under, -above);
    if (ride.grounded) { if (aloft > 0) hardest = Math.max(hardest, ride.landingSpeed); aloft = 0; } else aloft += STEP;
    longest = Math.max(longest, aloft); struck ||= car.wallContact;
  }
  settleHump(GRID);
  return `distance ${car.distance.toFixed(0)} damage ${car.damage} longest ${longest.toFixed(2)} hardest ${hardest.toFixed(1)} over ${high.toFixed(2)} under ${under.toFixed(2)} struck ${struck}`;
}
for (const [boost, waits, tank] of [[false, 0, 0.5], [true, 0, 0.5], [true, 0, 1], [true, 3, 1]]) console.log('boost', boost, 'waits', waits, 'tank', tank, await over(GRID, 0, (time) => (time < waits ? { throttle: 0, brake: 1, boost: false } : { throttle: 1, brake: 0, boost }), tank));
for (const speed of [48, 56, 64, 72, 78]) console.log('flying', speed, await over(5, speed, () => ({ throttle: 1, brake: 0, boost: true }), 1));
process.exit(0);
