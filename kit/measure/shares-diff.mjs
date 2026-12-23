import { readFileSync } from 'node:fs';
const [, , dir, scene, top = '28'] = process.argv, read = (side) => JSON.parse(readFileSync(`${dir}/${side}/${scene}.json`, 'utf8')), live = read('live'), now = read('new');
const w = (d) => JSON.stringify(d.whole);
console.log(scene, '\n live whole', w(live).slice(0, 500), '\n new whole', w(now).slice(0, 500));
const map = new Map(); for (const r of live.rows) map.set(r.key, { live: r }); for (const r of now.rows) map.set(r.key, { ...(map.get(r.key) ?? {}), now: r });
const rows = [...map].map(([key, { live: a, now: b }]) => ({ key, a, b, d: (b?.ms ?? 0) - (a?.ms ?? 0) })).sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, Number(top));
for (const { key, a, b, d } of rows) console.log(d.toFixed(2).padStart(8), key.slice(0, 66).padEnd(66), a ? `live ${a.ms.toFixed(2)} ms ${a.draws}d ${(a.triangles / 1000).toFixed(0)}k` : 'live -', '|', b ? `new ${b.ms.toFixed(2)} ms ${b.draws}d ${(b.triangles / 1000).toFixed(0)}k` : 'new -');
const sum = (d) => [d.rows.reduce((s, r) => s + r.ms, 0), d.rows.reduce((s, r) => s + r.draws, 0), d.rows.reduce((s, r) => s + r.triangles, 0)].map((n) => n.toFixed(0)).join(' ms / draws / triangles ');
console.log('sum live', sum(live), '\nsum new ', sum(now));
