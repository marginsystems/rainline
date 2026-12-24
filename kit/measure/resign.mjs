import { readFileSync, writeFileSync } from 'node:fs';
const root = process.argv[2]; process.chdir(root);
const { BAKED } = await import(`${root}/src/world/mirage/baked.ts`), { BAKE_PLAN } = await import(`${root}/tools/mirage-plan.ts`);
const file = readFileSync(`public/${BAKED.file}`), before = Buffer.from(file), view = new DataView(file.buffer, file.byteOffset, file.byteLength);
BAKE_PLAN.plan.signature.forEach((value, i) => view.setFloat64(BAKED.signature.at + i * 8, value));
let changed = []; for (let i = 0; i < file.length; i++) if (file[i] !== before[i]) changed.push(i);
console.log('bytes changed', changed.length, 'from', changed[0], 'to', changed.at(-1), 'header ends at', BAKED.header);
writeFileSync(`public/${BAKED.file}`, file);
