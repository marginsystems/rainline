import { readFileSync } from 'node:fs';
const root = process.argv[2];
process.chdir(root);
const { BAKED, readSignature } = await import(`${root}/src/world/mirage/baked.ts`), { BAKE_PLAN } = await import(`${root}/tools/mirage-plan.ts`);
const file = readFileSync(`public/${BAKED.file}`), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), baked = readSignature(buffer);
console.log('bytes', buffer.byteLength, 'wanted', BAKED.header + BAKE_PLAN.counts.length * BAKED.channels);
BAKE_PLAN.plan.signature.forEach((v, i) => console.log(i, v, baked[i], Math.abs(v - baked[i]) <= Math.max(1, Math.abs(v)) * 1e-9 ? 'same' : 'CHANGED'));
