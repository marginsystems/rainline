const root = process.argv[2];
const { planFlight, createFlight, FLIGHT } = await import(`${root}/src/world/mirage/helicopter-flight.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`); const { buildTrack } = await import(`${root}/sim/track.ts`);
const track = buildTrack(MIRAGE_COAST);
const plan = planFlight(track);
const deg = (r) => r * 180 / Math.PI;
function lap(pace, from = 0, seconds = 70) {
  const flight = createFlight(plan); flight.place(from, pace);
  const rows = []; let s = from; const dt = 1 / 60;
  for (let i = 0; i < seconds * 60; i++) { s += pace * dt; flight.update(dt, s, pace); rows.push({ t: i / 60, s, pitch: deg(flight.state.pitch), roll: deg(flight.state.roll), rate: deg(Math.abs(flight.state.rollRate)) }); }
  return rows;
}
for (const pace of [35, 45, 55, 62]) {
  const rows = lap(pace, 0, 2595 / pace), rolls = rows.map((r) => Math.abs(r.roll)).sort((a, b) => a - b), at = (q) => rolls[Math.floor(q * (rolls.length - 1))].toFixed(0);
  const pitch = rows.map((r) => Math.abs(r.pitch)).sort((a, b) => a - b);
  console.log(`${(pace * 2.237).toFixed(0)} mph roll median ${at(0.5)} p90 ${at(0.9)} p99 ${at(0.99)} most ${at(1)} | over 40 deg ${(rows.filter((r) => Math.abs(r.roll) > 40).length / 60).toFixed(1)} s | pitch p90 ${pitch[Math.floor(pitch.length * 0.9)].toFixed(0)} most ${pitch.at(-1).toFixed(0)} | roll rate most ${Math.max(...rows.map((r) => r.rate)).toFixed(0)} deg/s`);
}
const rows = lap(48.7, 60, 4);
for (const r of rows.filter((_, i) => i % 15 === 0)) console.log(r.t.toFixed(2), 's', r.s.toFixed(0), 'pitch', r.pitch.toFixed(0), 'roll', r.roll.toFixed(0));
