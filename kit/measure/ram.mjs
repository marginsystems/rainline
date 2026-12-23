const root = process.argv[2] + '/', at = (file) => import(root + file);
const { createCar } = await at('sim/car.ts'), { createCircuitDrive } = await at('sim/coastline/race.ts'), { mod } = await at('sim/math.ts'), { buildTrack } = await at('sim/track.ts'), { MIRAGE_COAST } = await at('sim/mirage/course.ts');
const { createRivals } = await at('sim/mirage/rivals.ts'), { RoadContacts } = await at('sim/mirage/road-contacts.ts'), { createLapDriver } = await at('src/lap-driver.ts'), { HULL_SIDES } = await at('sim/world/hulls.ts');
const { heightGap } = await at('sim/world/car-landing.ts'), { carHull } = await at('sim/world/car-hull.ts'), mineHull = carHull('player');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
const seats = (await at('src/world/rival-fleet.ts')).FLEET.map((seat) => seat.id);
const outline = (id) => HULL_SIDES[id].sides.map((side) => { const right = side.map(([x, z]) => [x / 1000, z / 1000]); return [...right, ...right.map(([x, z]) => [-x, z]).reverse()]; });
const placed = (pieces, { x, z, yaw }) => pieces.map((piece) => piece.map(([px, pz]) => [x + px * Math.cos(yaw) + pz * Math.sin(yaw), z - px * Math.sin(yaw) + pz * Math.cos(yaw)]));
const area = (poly) => { let sum = 0; for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length]; sum += ax * bz - bx * az; } return sum / 2; };
const clip = (subject, by) => { let out = subject; const sign = Math.sign(area(by)); for (let i = 0; i < by.length && out.length; i++) { const [ax, az] = by[i], [bx, bz] = by[(i + 1) % by.length], side = ([x, z]) => sign * ((bx - ax) * (z - az) - (bz - az) * (x - ax)), next = []; for (let k = 0; k < out.length; k++) { const p = out[k], q = out[(k + 1) % out.length], sp = side(p), sq = side(q); if (sp >= 0) next.push(p); if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } out = next; } return out; };
const shared = (a, b) => { let sum = 0; for (const p of a) for (const q of b) { const both = clip(p, q); if (both.length > 2) sum += Math.abs(area(both)); } return sum; };
const gapOf = (a, b) => { let least = Infinity; const flat = (ps) => ps.flatMap((p) => p.map((v, i) => [v, p[(i + 1) % p.length]])); const far = ([px, pz], [[ax, az], [bx, bz]]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }; const ea = flat(a), eb = flat(b); for (const [p] of ea) for (const e of eb) least = Math.min(least, far(p, e)); for (const [p] of eb) for (const e of ea) least = Math.min(least, far(p, e)); return least; };
const mine = outline('player'), theirs = seats.map((id) => outline(HULL_SIDES[id] ? id : 'strada'));
for (const [name, from, hunts] of [['hunting', 20, true], ['clean', 20, false]]) {
  const car = createCar(track), drive = await createCircuitDrive(track), field = createRivals(track, undefined, seats);
  drive.reset(car); field.reset(car.distance, car.speed);
  const others = () => field.rivals.map((r) => ({ distance: r.distance, lateral: r.lateral, speed: r.speed, halfWidth: 1.08, halfLength: 2.4 }));
  const read = createLapDriver(track, 1, () => idle, others, hunts), contacts = new RoadContacts(() => ({ track, traffic: null, rivals: field, bodyY: drive.ride.bodyY }));
  let lifts = 0, t = 0, most = 0, touching = 0, closest = Infinity, hits = 0, hard = 0, spins = 0, looseTime = 0, worst = 0, worstAt = 0, times = [], harm = [], where = '', cross = 0, slowest = 99, stopped = 0; const was = [false, false, false], start = car.distance;
  while (car.distance - start < track.length * 3 && t < 400) {
    field.step({ distance: car.distance, lateral: car.lateral, speed: car.speed }, null, STEP);
    const began = performance.now(); drive.step(car, read(car, STEP), track, STEP, 0, contacts); const took = performance.now() - began; if (t > 2) { times.push(took); if (took > worst) { worst = took; worstAt = t; } } t += STEP;
    if (contacts.lift) lifts++; const taken = contacts.take(); hits += taken.hits.length; hard = Math.max(hard, ...taken.hits.map((h) => h.force), 0); spins += taken.spun.length;
    const me = placed(mine, car);
    for (const r of field.rivals) {
      if (r.loose && !was[r.seat]) looseTime++; was[r.seat] = Boolean(r.loose);
      const dx = r.body.x - car.x, dz = r.body.z - car.z; if (dx * dx + dz * dz > 30) continue;
      if (heightGap({ low: drive.ride.bodyY, hull: mineHull }, r.body) >= 0) { if (shared(me, placed(theirs[r.seat], r.body)) > 0.0005) cross++; continue; }
      const them = placed(theirs[r.seat], r.body), over = shared(me, them), gap = over > 0 ? 0 : gapOf(me, them);
      if (over > most) { most = over; where = `${t.toFixed(2)} s at ${mod(car.distance, track.length).toFixed(0)}`; } if (gap < 0.02) touching += STEP; closest = Math.min(closest, gap);
    }
    if (t > 8 && car.speed < 3) stopped += STEP;
  }
  console.log(`${name}: on another car ${lifts} ticks, above one ${cross} ticks | ${((car.distance - start) / track.length).toFixed(2)} laps in ${t.toFixed(0)} s | contacts ${hits}, hardest ${hard.toFixed(1)} m/s | touching (gap under 2 cm) ${touching.toFixed(1)} s, closest ${(closest * 1000).toFixed(2)} mm | largest shared area ${(most * 1e4).toFixed(2)} cm2 ${where} | rivals out of control ${looseTime}, spun by the player ${spins} | damage ${field.rivals.map((r) => (r.harm?.total ?? 0).toFixed(2)).join(' ')} | player stopped ${stopped.toFixed(1)} s | step: usual ${times.sort((a, b) => a - b)[times.length >> 1].toFixed(3)} ms, 99 in 100 under ${times[Math.floor(times.length * 0.99)].toFixed(3)} ms, 999 in 1000 under ${times[Math.floor(times.length * 0.999)].toFixed(3)} ms, slowest ${worst.toFixed(1)} ms at ${worstAt.toFixed(1)} s`);
  drive.dispose();
}
process.exit(0);
