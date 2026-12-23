const root = process.argv[2] + '/', at = (file) => import(root + file);
const { buildTrack } = await at('sim/track.ts'), { MIRAGE_COAST } = await at('sim/mirage/course.ts'), { createRivals } = await at('sim/mirage/rivals.ts');
const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, field = createRivals(track), [rival] = field.rivals;
for (const side of [-1, 1]) for (const pace of [3, 6, 9]) {
  field.reset(300, 50); let most = 0, rubs = 0, line = [];
  Object.assign(rival, { lateral: side * 10.9, latVel: side * pace, aim: side * 10.9 });
  for (let i = 0; i < 90; i++) {
    field.step({ distance: rival.distance - 60, lateral: 0, speed: 50 }, null, STEP);
    if (field.grazes.length) rubs++;
    if (i > 1 && !rival.loose) most = Math.max(most, Math.abs(rival.body.turn));
    if (side === 1 && pace === 9 && i < 40 && i % 2 === 0) line.push((rival.yaw * 57.3).toFixed(1));
  }
  console.log(`side ${side} pace ${pace}: rubs ${rubs}, fastest turn ${most.toFixed(1)} rad/s ${line.length ? 'heading ' + line.join(' ') : ''}`);
}
process.exit(0);
