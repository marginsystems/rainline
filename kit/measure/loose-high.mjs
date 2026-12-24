const root = process.argv[2]; process.chdir(root);
const load = (f) => import(`${root}/${f}`);
const { createCar } = await load('sim/car.ts'), { createKeyboardDriver } = await load('sim/circuit-driver.ts'), { createCircuitDrive } = await load('sim/coastline/race.ts'), { mod } = await load('sim/math.ts'), { buildTrack, sampleAt } = await load('sim/track.ts'), { COURSE_RELIEF, MIRAGE_COAST } = await load('sim/mirage/course.ts'), { createRivals } = await load('sim/mirage/rivals.ts'), { RoadContacts } = await load('sim/mirage/road-contacts.ts'), { createRoadTraffic } = await load('sim/mirage/road-traffic.ts');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120;
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
let lowRoad = 9, low = 9, sunk = 0, under = [], looseSteps = 0;
for (let s = 1; s <= 8; s++) {
  const car = createCar(track), drive = await createCircuitDrive(track), road = createRoadTraffic(track, seeded(s)), field = createRivals(track);
  const read = createKeyboardDriver(track, { reactionSeconds: 0.2, pace: 0.78, drifts: false, tapSeconds: 0.25, tapPastMetres: 0, random: seeded(s + 50) });
  drive.reset(car);
  const traffic = road.fill(car.distance), contacts = new RoadContacts(() => ({ track, traffic, rivals: field, bodyY: drive.ride.bodyY, advance: ({ distance, lateral, speed }, dt) => { field.step({ distance, lateral, speed }, traffic, dt); road.step(traffic, distance, lateral, dt); } }));
  field.reset(car.distance, car.speed);
  let seconds = 0, due = 3;
  while (car.distance < track.length && seconds < 110) {
    drive.step(car, read(car, STEP), track, STEP, 0, contacts); contacts.take(); seconds += STEP; due -= STEP;
    if (s > 1 && due <= 0) { due = 3; for (const r of field.rivals) if (!r.airborne && !r.sunk && Math.random() < 0.5) field.letLoose(r, 1.4, true); }
    for (const r of field.rivals) {
      const station = mod(r.distance, track.length), ground = COURSE_RELIEF.height(station, r.lateral, 0);
      if (r.loose) looseSteps++;
      if (r.sunk) sunk++;
      low = Math.min(low, r.height);
      if (!r.sunk) { const over = r.height - Math.max(ground, -99); lowRoad = Math.min(lowRoad, ground > -1 ? over : 9); if (r.height < -1) under.push([s, r.seat, Math.round(station), +r.height.toFixed(2), +ground.toFixed(2), !!r.loose]); }
    }
  }
  console.log('run', s, 'lap', car.distance >= track.length, seconds.toFixed(1));
}
console.log({ low, lowRoad, sunk, looseSteps, under: under.length, few: under.filter((_, i) => i % 25 === 0).slice(0, 12) });
