import { writeFileSync } from 'node:fs';
const root = process.argv[2], out = process.argv[3]; process.chdir(root);
const { BAKE_PLAN } = await import(`${root}/tools/mirage-plan.ts`);
console.log(BAKE_PLAN.plan.signature.slice(0, 4).join(' '), BAKE_PLAN.day.corners.length / 9);
writeFileSync(out, Buffer.from(Float64Array.from(BAKE_PLAN.day.corners).buffer));
writeFileSync(out + '.paint', Buffer.from(Float64Array.from(BAKE_PLAN.day.paint).buffer));
