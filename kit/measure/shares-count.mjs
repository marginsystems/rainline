import { readFileSync } from 'node:fs';
const [, , dir, scene, top = '26'] = process.argv, read = (side) => JSON.parse(readFileSync(`${dir}/${side}/${scene}.json`, 'utf8')).rows, live = read('live'), now = read('new');
const passes = (rows) => rows.filter((r) => r.key.startsWith('PASS')).map((r) => `${r.key.slice(5)}: ${r.draws}d ${(r.triangles / 1e6).toFixed(2)}M`).filter((s) => !/: [1-3]d 0.00M/.test(s)).join(' | ');
console.log(`== ${scene}\nlive ${passes(live)}\nnew  ${passes(now)}`);
const name = (key) => key.replace(/\[.*$/, '').replace(/Mesh|Material/g, '').trim(), map = new Map();
const add = (rows, side) => { for (const r of rows) { if (r.key.startsWith('PASS')) continue; const k = name(r.key), e = map.get(k) ?? { live: [0, 0], now: [0, 0] }; e[side][0] += r.draws; e[side][1] += r.triangles; map.set(k, e); } };
add(live, 'live'); add(now, 'now');
for (const [k, e] of [...map].sort((a, b) => Math.abs(b[1].now[1] - b[1].live[1]) - Math.abs(a[1].now[1] - a[1].live[1])).slice(0, Number(top))) console.log(`${((e.now[1] - e.live[1]) / 1000).toFixed(0).padStart(7)}k tri ${String(e.now[0] - e.live[0]).padStart(5)} draws  ${k.slice(0, 50).padEnd(50)} live ${e.live[0]}d ${(e.live[1] / 1000).toFixed(0)}k  new ${e.now[0]}d ${(e.now[1] / 1000).toFixed(0)}k`);
