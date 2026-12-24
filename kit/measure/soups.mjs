import { writeFileSync } from 'node:fs';
const root = process.argv[2], out = process.argv[3]; process.chdir(root);
const { BAKE_PLAN } = await import(`${root}/tools/mirage-plan.ts`);
for (const [name, soup] of [['day', BAKE_PLAN.day], ['night', BAKE_PLAN.night]]) for (const kind of ['corners', 'paint', 'glow']) writeFileSync(`${out}-${name}-${kind}.bin`, Buffer.from(Float64Array.from(soup[kind]).buffer));
writeFileSync(`${out}-rest.json`, JSON.stringify({ spots: BAKE_PLAN.spots.length, counts: BAKE_PLAN.counts, modes: BAKE_PLAN.modes, links: BAKE_PLAN.links, meshes: BAKE_PLAN.plan.meshes, lamps: BAKE_PLAN.plan.lamps }));
writeFileSync(`${out}-spots.bin`, Buffer.from(Float64Array.from(BAKE_PLAN.spots).buffer));
