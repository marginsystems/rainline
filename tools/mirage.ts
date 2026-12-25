import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAKE_PLAN, type Soup } from './mirage-plan.ts';

const out = process.argv[2];
if (!out) throw new Error('Pass an output folder');
mkdirSync(out, { recursive: true });

const save = (name: string, values: ArrayBufferView): void => writeFileSync(join(out, name), new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
const store = (name: string, { corners, paint, glow }: Soup): void => {
  save(`${name}-corners.f32`, new Float32Array(corners));
  save(`${name}-paint.f32`, new Float32Array(paint));
  save(`${name}-glow.f32`, new Float32Array(glow));
};

const { day, night, spots, links, counts, modes, slots, plan } = BAKE_PLAN;
store('day', day);
store('night', night);
save('spots.f32', new Float32Array(spots));
save('links.u32', new Uint32Array(links));
save('counts.u8', new Uint8Array(counts));
save('modes.u8', new Uint8Array(modes));
save('slots.u32', new Uint32Array(slots));
writeFileSync(join(out, 'plan.json'), JSON.stringify(plan));
console.log(JSON.stringify({ slots: slots.length, points: counts.length, spots: spots.length / 6, dayTriangles: day.paint.length / 3, nightTriangles: night.paint.length / 3, lamps: plan.lamps.length, meshes: plan.meshes.map(([key, , size]) => `${key}:${size}`) }));
