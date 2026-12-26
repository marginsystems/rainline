const root = process.env.ROOT;
const { fullyHumped } = await import(`${root}/sim/mirage/hump.ts`);
const { drivenTrack } = await import(`${root}/sim/mirage/swell.ts`);
const { buildTrack } = await import(`${root}/sim/track.ts`);
const { MIRAGE_COAST } = await import(`${root}/sim/mirage/course.ts`);
const { createWays } = await import(`${root}/sim/mirage/sky-way.ts`);
const flat = buildTrack(MIRAGE_COAST), hill = fullyHumped(flat), ways = createWays(flat);
const steep = (name, track, from, to) => {
  const found = [];
  for (let s = from; s < to; s += 1) { const g = (track.relief.height(s + 0.6, 0, 0) - track.relief.height(s - 0.6, 0, 0)) / 1.2; found.push([g, s]); }
  found.sort((a, b) => b[0] - a[0]);
  const calm = found.filter(([g]) => Math.abs(g) < 0.6);
  console.log(name, 'up', calm.slice(0, 1).map(([g, s]) => `${g.toFixed(3)} at ${s}`).join(), 'down', calm.slice(-1).map(([g, s]) => `${g.toFixed(3)} at ${s}`).join(), 'ledges', found.filter(([g]) => Math.abs(g) >= 0.6).map(([g, s]) => `${s}:${g.toFixed(1)}`).slice(0, 8).join(' '));
};
steep('hill up', hill, 2, 320); steep('main road', flat, 0, flat.length);
for (const [name, way] of Object.entries(ways)) if (way?.track?.relief) steep(name, way.track, 0, way.track.length); else console.log(name, typeof way, Object.keys(way ?? {}).slice(0, 8).join());
process.exit(0);
