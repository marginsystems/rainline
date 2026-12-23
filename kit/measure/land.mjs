const root = process.argv[2] + '/', at = (file) => import(root + file);
const { createCar, moveAlongTrack } = await at('sim/car.ts'), { createCircuitDrive } = await at('sim/coastline/race.ts'), { mod } = await at('sim/math.ts'), { buildTrack } = await at('sim/track.ts'), { MIRAGE_COAST } = await at('sim/mirage/course.ts');
const { createRivals } = await at('sim/mirage/rivals.ts'), { RoadContacts } = await at('sim/mirage/road-contacts.ts'), { overlapOf, carHull } = await at('sim/world/car-hull.ts'), { heightGap } = await at('sim/world/car-landing.ts');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, seats = (await at('src/world/rival-fleet.ts')).FLEET.map(({ id }) => id), mine = carHull('player');
const drive = await createCircuitDrive(track), all = [];
const runs = Number(process.argv[3] ?? 300); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let step1 = '', tales = []; let landed = 0, worst = 0, worstRun = null, longest = 0, loose = 0, forces = [], highest = 0, jumps = 0, still = 0;
for (let n = 0; n < runs; n++) {
  const car = createCar(track), field = createRivals(track, undefined, seats), rival = field.rivals[n % 3];
  moveAlongTrack(car, track, 300 + rnd() * 40); const speed = 38 + rnd() * 24; car.vx = Math.sin(car.yaw) * speed; car.vz = Math.cos(car.yaw) * speed; car.speed = speed; drive.reset(car); field.reset(car.distance, speed);
  const ahead = -1 + rnd() * 7, side = (rnd() - 0.5) * 3, slower = (rnd() - 0.2) * 14, high = 1.05 + rnd() * 1.8;
  for (const other of field.rivals) if (other !== rival) other.distance = car.distance + 500 + other.seat * 70;
  Object.assign(rival, { distance: car.distance + ahead, lateral: car.lateral + side, aim: car.lateral + side, speed: speed - slower });
  let first = true; const start = track.relief.height(mod(car.distance, track.length), car.lateral, 0) + high;
  const contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: drive.ride.bodyY }));
  const step = contacts.step.bind(contacts); contacts.step = (c, dt) => { const moved = step(c, dt); if (first) { first = false; contacts.lift = { y: start, climb: 0 }; return true; } return moved; };
  let on = 0, deep = 0, was = null, force = 0, spun = false, tale = '';
  for (let i = 0; i < 150; i++) {
    if (!first) field.step({ distance: car.distance, lateral: car.lateral, speed: car.speed }, null, STEP);
    const before = { x: car.x, z: car.z };
    drive.step(car, { throttle: 0.4, brake: 0, steer: 0, handbrake: false, boost: false }, track, STEP, 0, contacts);
    if (i === 0) { contacts.take(); continue; }
    if (contacts.lift) on++;
    for (const hit of contacts.take().hits) if (hit.force > force) { force = hit.force; tale = `run ${n} tick ${i} force ${hit.force.toFixed(1)} rail ${hit.rail} rival ${hit.rival?.seat} other ${hit.other?.seat} | me v ${Math.hypot(car.vx, car.vz).toFixed(1)} low ${drive.ride.bodyY.toFixed(2)} yaw ${car.yaw.toFixed(2)} | it v ${Math.hypot(rival.body.vx, rival.body.vz).toFixed(1)} yaw ${rival.body.yaw.toFixed(2)} low ${rival.body.low.toFixed(2)} lifted ${on} ahead ${ahead.toFixed(1)} side ${side.toFixed(1)} slower ${slower.toFixed(1)}`; }
    if (rival.loose) spun = true;
    const gap = heightGap({ low: drive.ride.bodyY, hull: mine }, rival.body), over = gap < 0 ? overlapOf(mine, car, rival.body.hull, rival.body)?.depth ?? 0 : 0, inside = Math.min(over, -gap);
    if (inside > deep) deep = inside;
    const moved = Math.hypot(car.x - before.x - car.vx * STEP, car.z - before.z - car.vz * STEP); if (moved > jumps) { jumps = moved; step1 = `run ${n} tick ${i} gap ${gap.toFixed(3)} lift ${JSON.stringify(contacts.lift)}`; }
  }
  if (force > 14) tales.push(tale); if (on) { landed++; longest = Math.max(longest, on); forces.push(force); if (spun) loose++; }
  if (deep > worst) { worst = deep; worstRun = { n, ahead: ahead.toFixed(2), side: side.toFixed(2), slower: slower.toFixed(1), high: high.toFixed(2), on, model: seats[rival.seat] }; }
}
forces.sort((a, b) => a - b); for (const line of tales.slice(0, 12)) console.log(line); console.log(step1);
console.log(`${runs} drops | landed on a rival ${landed} | deepest at one height ${(worst * 1000).toFixed(1)} mm`, worstRun, `| longest on top ${(longest * STEP).toFixed(2)} s | rival lost control ${loose} | knock usual ${forces[forces.length >> 1]?.toFixed(1)} most ${forces.at(-1)?.toFixed(1)} m/s | largest step sideways ${(jumps * 100).toFixed(1)} cm`);
drive.dispose(); process.exit(0);
