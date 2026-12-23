const root = process.argv[2] + '/', laps = Number(process.argv[3] ?? 4), at = (file) => import(root + file);
const { createCar } = await at('sim/car.ts'), { createCircuitDrive } = await at('sim/coastline/race.ts'), { mod } = await at('sim/math.ts'), { buildTrack } = await at('sim/track.ts'), { MIRAGE_COAST, COURSE_RELIEF } = await at('sim/mirage/course.ts');
const { createRivals } = await at('sim/mirage/rivals.ts'), { RoadContacts } = await at('sim/mirage/road-contacts.ts'), { createLapDriver } = await at('src/lap-driver.ts');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }, relief = track.relief ?? COURSE_RELIEF;
const seats = (await at('src/world/rival-fleet.ts')).FLEET.map((seat) => seat.id);
const bridge = (s) => s > 1360 && s < 1760;
for (const [name, from, hunts] of [['hunting', 20, true], ['clean', 20, false], ['hunting b', 700, true], ['hunting c', 1800, true]]) {
  const car = createCar(track), drive = await createCircuitDrive(track), field = createRivals(track, undefined, seats);
  drive.reset(car); field.reset(car.distance, car.speed);
  const others = () => field.rivals.map((r) => ({ distance: r.distance, lateral: r.lateral, speed: r.speed, halfWidth: 1.08, halfLength: 2.4 }));
  const read = createLapDriver(track, 1, () => idle, others, hunts), contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: drive.ride.bodyY }));
  let t = 0, mineHigh = 0, mineAt = ''; const start = car.distance, flights = [[], [], []], open = [null, null, null], lifts = [0, 0, 0];
  const lift = field.lift; field.lift = (rival, how) => { lifts[rival.seat]++; if (open[rival.seat]) open[rival.seat].lifted = Math.max(open[rival.seat].lifted, how.climb); lift(rival, how); };
  while (car.distance - start < track.length * laps && t < 500) {
    field.step({ distance: car.distance, lateral: car.lateral, speed: car.speed }, null, STEP);
    drive.step(car, read(car, STEP), track, STEP, 0, contacts); t += STEP; contacts.take();
    const s = mod(car.distance, track.length), up = drive.ride.bodyY - relief.height(s, car.lateral, 0);
    if (!bridge(s) && up > mineHigh) { mineHigh = up; mineAt = `${t.toFixed(1)} s at ${s.toFixed(0)}`; }
    for (const r of field.rivals) {
      const sr = mod(r.distance, track.length), height = r.height - relief.height(sr, r.lateral, 0);
      if (r.airborne && !bridge(sr)) { open[r.seat] ??= { t, s: sr, top: 0, climb: r.climb, speed: r.speed, loose: Boolean(r.loose), lifted: 0 }; const o = open[r.seat]; if (height > o.top) o.top = height; }
      else if (open[r.seat]) { const o = open[r.seat]; o.long = t - o.t; flights[r.seat].push(o); open[r.seat] = null; }
    }
  }
  const all = flights.flatMap((list, seat) => list.map((o) => ({ ...o, seat }))).sort((a, b) => b.top - a.top);
  console.log(`${name}: ${((car.distance - start) / track.length).toFixed(1)} laps in ${t.toFixed(0)} s | player at most ${mineHigh.toFixed(2)} m up (${mineAt}) | rival flights off the bridge ${all.length}, over 0.5 m: ${all.filter((o) => o.top > 0.5).length} | lifts ${lifts.join('/')}`);
  for (const o of all.slice(0, 7)) console.log(`   seat ${o.seat} ${o.t.toFixed(1)} s at ${o.s.toFixed(0)}: top ${o.top.toFixed(2)} m, ${o.long.toFixed(2)} s, climb ${o.climb.toFixed(1)}, speed ${(o.speed * 2.237).toFixed(0)} mph${o.loose ? ', loose' : ''}${o.lifted ? `, lifted at ${o.lifted.toFixed(1)} m/s` : ''}`);
  drive.dispose();
}
process.exit(0);
