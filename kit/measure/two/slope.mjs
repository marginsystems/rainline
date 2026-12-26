const root = process.env.ROOT;
const { fullyHumped, HUMP } = await import(`${root}/sim/mirage/hump.ts`);
const { buildTrack } = await import(`${root}/sim/track.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const flat = buildTrack(MIRAGE_COAST), hill = fullyHumped(flat);
const h = (t, s) => t.relief.height(s, 0, 0);
let worst = [0, 0], up = [0, 0];
for (let s = 0; s < 320; s += 1) { const g = (h(hill, s + 1.3) - h(hill, s - 1.3)) / 2.6; if (g < worst[0]) worst = [g, s]; if (g > up[0]) up = [g, s]; }
console.log('steepest down', worst, 'steepest up', up);
let wd = [0, 0], wu = [0, 0];
for (let s = 0; s < flat.length; s += 1) { const g = (h(flat, s + 1.3) - h(flat, s - 1.3)) / 2.6; if (g < wd[0]) wd = [g, s]; if (g > wu[0]) wu = [g, s]; }
console.log('plain course: steepest down', wd, 'up', wu);
for (let s = 90; s <= 200; s += 5) console.log(s, 'flat', h(flat, s).toFixed(2), 'hill', h(hill, s).toFixed(2), 'slope', ((h(hill, s + 1.3) - h(hill, s - 1.3)) / 2.6).toFixed(3), 'road 4.9 m behind above the car', (h(hill, s - 4.9) - h(hill, s)).toFixed(2), '7.4 m behind', (h(hill, s - 7.4) - h(hill, s)).toFixed(2));
process.exit(0);
